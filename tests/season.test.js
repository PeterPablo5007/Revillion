import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { diveBank, previewBank } from '../data/bank.js';
import { seasonConfig } from '../season.config.js';
import { activeWindow, easternDate, midnight, nextMidnight, offsetDate, dailyDive, previousDive, seasonStatus } from '../src/schedule.js';
import { bestCompletedDive, personalStats, save, restore, read, progressKey, activeKey } from '../src/storage.js';
import { newDive, rankAnswers, rankedQuestion, score, submit, tick } from '../src/game.js';
import { matchAnswer, normalize } from '../src/match.js';
import { questionsFrom } from '../scripts/questions.mjs';
import { courseFamiliarity, courseTrack, highSchoolFamiliarity, isCoreCourse, legendaryAnswerKey } from '../scripts/rankings.mjs';
import { asksAboutElementarySchool } from '../src/question-scope.js';

const fullBank = Array.from({ length: 30 }, (_, i) => diveBank[i] ?? diveBank[i % diveBank.length]);
const config = { ...seasonConfig, launchDate: '2026-03-07' };
const time = value => Date.parse(value);

test('the public game loads the current answer bank instead of a cached version', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const file = './data/bank.js';
  const bank = readFileSync(new URL('../data/bank.js', import.meta.url));
  const version = createHash('sha256').update(bank).digest('hex').slice(0, 16);
  assert.equal(imports[file], file + '?v=' + version);
});

test('Eastern dates and countdowns roll over at midnight across DST changes', () => {
  assert.equal(easternDate(time('2026-03-08T04:59:59.999Z')), '2026-03-07');
  assert.equal(easternDate(time('2026-03-08T05:00:00.000Z')), '2026-03-08');
  assert.equal(midnight('2026-03-08'), time('2026-03-08T05:00:00Z'));
  assert.equal(nextMidnight(time('2026-03-08T09:30:00Z')), time('2026-03-09T04:00:00Z'));
  assert.equal(midnight('2026-11-01'), time('2026-11-01T04:00:00Z'));
  assert.equal(nextMidnight(time('2026-11-01T09:30:00Z')), time('2026-11-02T05:00:00Z'));
});

test('rolling bank retires the previous Dive, shrinks at season end and preserves pinned dates', () => {
  const before = time('2026-03-08T04:59:59.999Z');
  const after = before + 1;
  assert.equal(seasonStatus(before, config, fullBank).dive.number, 1);
  assert.equal(seasonStatus(after, config, fullBank).dive.number, 2);
  const one = activeWindow(before, config, fullBank);
  const two = activeWindow(after, config, fullBank);
  assert.equal(one.flatMap(d => d.questions).length, 49);
  assert.equal(two.flatMap(d => d.questions).length, 49);
  assert.deepEqual(one.slice(1), two.slice(0, -1));
  assert.equal(dailyDive('2026-03-07', config, fullBank).id, one[0].id);
  assert.equal(activeWindow(midnight('2026-04-05'), config, fullBank).length, 1);
  assert.equal(seasonStatus(midnight('2026-04-06'), config, fullBank).kind, 'ended');
  assert.equal(activeWindow(midnight('2026-04-06'), config, fullBank).length, 0);
  assert.equal(seasonStatus(after, { ...config, launchDate: null }, fullBank).kind, 'preview');
  assert.equal(seasonStatus(after, config, fullBank.slice(0, 7)).kind, 'preview');
});

test('verified schedule has no repeat prompts or equivalent answer banks', () => {
  const { sources, facts, answerCorrections } = JSON.parse(readFileSync(new URL('../data/facts.json', import.meta.url), 'utf8'));
  const schedule = JSON.parse(readFileSync(new URL('../data/schedule.json', import.meta.url), 'utf8'));
  const staffDirectory = JSON.parse(readFileSync(new URL('../data/staff-directory.json', import.meta.url), 'utf8'));
  const factMap = new Map([...facts, ...answerCorrections.map(correction => correction.fact), ...staffDirectory].map(f => [f.id, f]));
  const auditedStaffByPrompt = new Map([...questionsFrom(facts, staffDirectory, { broad: true }),
    ...questionsFrom(facts, staffDirectory, { broad: true, secondary: true })]
    .filter(q => q.verifiedStaff).map(q => [q.fingerprint, q.verifiedStaff]));
  const questions = schedule.dives.flatMap(d => d.questions);
  for (const source of Object.values(sources)) {
    const { protocol, hostname, pathname } = new URL(source.url);
    const officialInstagram = hostname === 'www.instagram.com' &&
      /^\/reverelocal(?:\/(?:p|reel)\/[A-Za-z0-9_-]+)?\/?$/.test(pathname);
    assert.equal(protocol, 'https:');
    assert.ok(hostname === 'reverelantern.com' || hostname.endsWith('.revereschools.org') || officialInstagram, source.url);
    assert.match(source.verified, /^20\d{2}-\d{2}-\d{2}$/);
  }
  assert.equal(schedule.dives.length, diveBank.length);
  assert.equal(previewBank.length, 7);
  assert.ok(previewBank.every(q => !questions.some(official => official.id === q.id)));
  assert.equal(questions.length, diveBank.length * 7);
  assert.equal(schedule.registry.length, questions.length);
  for (const dive of schedule.dives) {
    assert.equal(dive.questions.length, 7);
    assert.equal(new Set(dive.questions.map(q => q.category)).size, 7);
    if (seasonConfig.launchDate) assert.equal(dive.date, offsetDate(seasonConfig.launchDate, dive.number - 1));
    const distribution = ['easy', 'medium', 'hard'].map(level => dive.questions.filter(q => q.difficulty === level).length);
    const legendaryKeys = dive.questions.flatMap(question => question.answers.filter(answer => answer.tier === 5)
      .map(answer => legendaryAnswerKey(answer.name)));
    assert.equal(legendaryKeys.length, 7, dive.date);
    assert.equal(new Set(legendaryKeys).size, 7, dive.date);
    for (const [count, min, max] of distribution.map((n, i) => [n, i === 1 ? 2 : 1, i === 1 ? 4 : 3])) {
      assert.ok(count >= min && count <= max, dive.number);
    }
    if (dive.number > 1) {
      const shortQuestions = dive.questions.filter(question => question.answers.length < 25);
      assert.ok(shortQuestions.length <= 1, dive.date);
      for (const question of shortQuestions) assert.ok(question.answers.length >= 6 && question.answers.length <= 10, question.prompt);
    }
  }
  for (const group of [questions.map(q => q.id), questions.map(q => q.signature), questions.map(q => q.fingerprint),
    questions.map(q => q.answers.map(a => normalize(a.name)).sort().join('|'))]) {
    assert.equal(new Set(group).size, questions.length);
  }
  for (const q of questions) {
    assert.equal(q.fingerprint, normalize(q.prompt));
    assert.ok(q.answers.length >= 2, q.prompt);
    assert.ok(q.answers.some(answer => answer.tier === 5), q.prompt);
    assert.equal(new Set(q.answers.map(a => normalize(a.name))).size, q.answers.length);
    if (q.answers.some(answer => !isCoreCourse(factMap.get(answer.fact)))) {
      assert.ok(q.answers.filter(answer => answer.tier === 5).every(answer => !isCoreCourse(factMap.get(answer.fact))), q.prompt);
    }
    if (q.day > 1) {
      assert.equal(q.answers.filter(answer => answer.tier === 5).length, 1, q.prompt);
      if (q.day < 3) {
        assert.deepEqual(q.answers.map(answer => answer.tier).sort(), rankAnswers(q.answers).map(answer => answer.tier).sort(), q.prompt);
      } else {
        const counts = [1, 2, 3, 4].map(tier => q.answers.filter(answer => answer.tier === tier).length);
        const targets = [260, 195, 194, 350].map(weight => (q.answers.length - 1) * weight / 999);
        assert.ok(counts.every((count, i) => count >= 1 && Math.abs(count - targets[i]) < 1), q.prompt);
        if (q.answers.length === 25) assert.deepEqual(counts, [6, 5, 5, 8], q.prompt);
      }
    }
    const auditedStaff = auditedStaffByPrompt.get(q.fingerprint);
    if (q.signature.startsWith('staff|')) {
      assert.ok(auditedStaff, q.prompt);
      assert.deepEqual(q.answers.map(a => a.fact).sort(), auditedStaff.map(person => person.id).sort(), q.prompt);
    }
    for (const a of q.answers) {
      const f = factMap.get(a.fact);
      assert.equal(f?.name, a.name);
      const source = a.source ?? f.source;
      assert.ok(q.sources.includes(source));
      assert.ok(Object.hasOwn(sources, source));
      if (auditedStaff) assert.ok(f.listings.some(listing => listing.source === source), a.name);
    }
    if (auditedStaff && q.day > 1) {
      const atHighSchool = new Set(auditedStaff.filter(person => person.campuses.includes('High School')).map(person => person.id));
      if (atHighSchool.size > 0 && atHighSchool.size < auditedStaff.length) {
        const high = q.answers.filter(answer => atHighSchool.has(answer.fact));
        const other = q.answers.filter(answer => !atHighSchool.has(answer.fact));
        assert.ok(Math.max(...high.map(answer => answer.tier)) <= Math.min(...other.map(answer => answer.tier)), q.prompt);
      }
    }
  }
});

test('Don Seeker counts on every cross-school staff question', () => {
  const schedule = JSON.parse(readFileSync(new URL('../data/schedule.json', import.meta.url), 'utf8'));
  const questions = schedule.dives.flatMap(dive => dive.questions).filter(q => q.signature.includes('|staff-cross-campus|'));
  assert.equal(questions.length, 2);
  for (const question of questions) assert.equal(matchAnswer('Seeker', question.answers)?.name, 'Don Seeker', question.prompt);
});

test('new Daily and preview prompts avoid elementary school while district teachers still qualify', () => {
  const updated = [...diveBank.slice(2).flat(), ...previewBank];
  assert.ok(updated.every(question => !asksAboutElementarySchool(question.prompt)));
  const teachers = updated.find(question => question.prompt === 'Name a Revere teacher.');
  assert.equal(matchAnswer('Denise Sheffield', teachers.answers)?.name, 'Denise Sheffield');
});

test('regular Revere courses rank as more familiar than specialized alternatives', () => {
  const { facts } = JSON.parse(readFileSync(new URL('../data/facts.json', import.meta.url), 'utf8'));
  const familiarity = name => highSchoolFamiliarity(facts.find(fact => fact.kind === 'course' && fact.name === name));
  assert.ok(familiarity('English 10') > familiarity('English Composition I (CCP)'));
  assert.ok(familiarity('Comprehensive Geometry') > familiarity('Honors Geometry'));
  assert.ok(familiarity('Biology') > familiarity('Environmental Science'));
});

test('course rarity accounts for prerequisites and regular steps on the honors math pathway', () => {
  const { facts } = JSON.parse(readFileSync(new URL('../data/facts.json', import.meta.url), 'utf8'));
  const familiarity = id => courseFamiliarity(facts.find(fact => fact.id === 'course:' + id));
  for (const sequence of [
    ['graphic-design', 'art-connections'],
    ['introduction-to-engineering-design-ied', 'principles-of-engineering-poe',
      'civil-engineering-architecture-cea', 'engineering-design-development-edd'],
    ['spanish-i', 'spanish-ii', 'honors-spanish-iii', 'honors-spanish-iv'],
    ['honors-algebra-ii', 'honors-trigonometry', 'honors-pre-calculus', 'ap-calculus'],
    ['english-composition-i-ccp', 'english-composition-ii-ccp']
  ]) {
    assert.ok(sequence.slice(1).every((id, i) => familiarity(sequence[i]) > familiarity(id)), sequence.join(', '));
  }
  assert.ok(familiarity('honors-trigonometry') > familiarity('civil-engineering-architecture-cea'));

  const artQuestion = dailyDive('2026-12-05').questions.find(q =>
    q.answers.some(answer => answer.name === 'Graphic Design') && q.answers.some(answer => answer.name === 'Art Connections'));
  assert.ok(matchAnswer('Graphic Design', artQuestion.answers).tier < matchAnswer('Art Connections', artQuestion.answers).tier);
});

test('Day 2 legendary courses vary by subject and track', () => {
  const { facts } = JSON.parse(readFileSync(new URL('../data/facts.json', import.meta.url), 'utf8'));
  const factMap = new Map(facts.map(fact => [fact.id, fact]));
  const { dives } = JSON.parse(readFileSync(new URL('../data/schedule.json', import.meta.url), 'utf8'));
  const courses = dives[1].questions.map(q => factMap.get(q.answers.find(answer => answer.tier === 5).fact))
    .filter(fact => fact?.kind === 'course');
  assert.equal(courses.length, 3);
  assert.equal(new Set(courses.map(fact => fact.department)).size, 3);
  assert.equal(new Set(courses.map(courseTrack)).size, 3);
});

test('same-day rarity changes preserve earned points and score new answers with the latest tiers', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  try {
    for (const [date, oldTier, points] of [['2026-12-03', 5, 100], ['2026-12-04', 4, 85]]) {
      const current = dailyDive(date);
      const dive = previousDive(current) ?? current;
      const changed = answer => answer.priorPublishedTiers?.includes(oldTier) && answer.tier !== oldTier;
      const round = dive.questions.findIndex(q => q.answers.some(changed));
      const answer = dive.questions[round].answers.find(changed);
      const state = newDive(dive, 0);
      state.round = round;
      state.phase = 'reveal';
      state.results = Array.from({ length: round }, () => ({ answer: null, tier: 0 }));
      state.results.push({ answer: answer.name, tier: oldTier });
      assert.ok(save(state));
      assert.equal(score(restore(dive).results), points);
      const fresh = newDive(dive, 0);
      fresh.round = round;
      tick(fresh, fresh.previewEnd);
      assert.equal(submit(fresh, answer.name, fresh.previewEnd), 'accepted');
      assert.deepEqual(fresh.results, [{ answer: answer.name, tier: answer.tier }]);
    }
  } finally {
    delete globalThis.localStorage;
  }
});

test('the December 4 replay starts fresh and retains the earlier completed score', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  try {
    const replay = dailyDive('2026-12-04');
    const original = previousDive(replay);
    const firstRun = newDive(original, 0);
    const newRun = newDive(replay, 0);
    assert.equal(original.id, 's1-2026-12-04');
    assert.notEqual(replay.id, original.id);
    assert.equal(previousDive(dailyDive('2026-12-05')), null);
    assert.deepEqual(replay.priorQuestions.map(q => q.id), original.questions.map(q => q.id));
    assert.ok(replay.priorQuestions.some((q, i) => q.answers.some(answer =>
      original.questions[i].answers.find(old => old.name === answer.name)?.tier !== answer.tier)));

    for (const [run, tier] of [[firstRun, 5], [newRun, 1]]) {
      run.phase = 'done';
      run.round = run.dive.questions.length - 1;
      run.results = run.dive.questions.map(q => ({ answer: q.answers.find(a => a.tier === tier).name, tier }));
    }
    assert.ok(save(firstRun));
    assert.equal(restore(replay), null);
    assert.equal(bestCompletedDive(replay).dive.id, original.id);
    const archivedReplay = { ...newRun, dive: { ...replay, questions: replay.priorQuestions },
      results: replay.priorQuestions.map(q => ({ answer: q.answers[0].name, tier: q.answers[0].tier })) };
    assert.ok(save(archivedReplay));
    assert.deepEqual(restore(replay).results, archivedReplay.results);
    newRun.revision = archivedReplay.revision;
    assert.ok(save(newRun));
    assert.deepEqual(restore(replay).results, newRun.results);
    assert.deepEqual(restore(original).results, firstRun.results);
    assert.equal(score(bestCompletedDive(replay).results), 700);
  } finally {
    delete globalThis.localStorage;
  }
});

test('saved staff answers keep credit after the directory is corrected', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  try {
    const question = { ...diveBank[0][0], legacyAnswers: [{ name: 'John Jacobs', tier: 5 }] };
    const dive = { id: 'before-staff-review', questions: [question, ...diveBank[0].slice(0, 6)] };
    const state = newDive(dive, 0);
    state.phase = 'reveal';
    state.results = [{ answer: 'John Jacobs', tier: 5 }];
    assert.ok(!question.answers.some(answer => answer.name === 'John Jacobs'));
    assert.ok(save(state));
    assert.deepEqual(restore(dive).results, state.results);
  } finally {
    delete globalThis.localStorage;
  }
});

test('cross-campus staff with an unlisted title are accepted', () => {
  const dive = dailyDive('2026-12-02');
  const state = newDive(dive, 0);
  state.round = 1;
  assert.equal(rankedQuestion(state).id, 'fa2b1313f294e023');
  assert.equal(tick(state, state.previewEnd), null);
  assert.equal(submit(state, 'petkovsek', state.previewEnd), 'confirm');
  assert.equal(state.suggestion, 'Larry Petkovsek');
  assert.equal(submit(state, 'petkovsek', state.previewEnd), 'accepted');
  assert.deepEqual(state.results, [{ answer: 'Larry Petkovsek', tier: 4 }]);
});

test('Bowers counts on the two-vowel teacher question', () => {
  const dive = dailyDive('2026-12-02');
  const state = newDive(dive, 0);
  state.round = dive.questions.findIndex(question => question.id === 'c4c3c90fe41e83d1');
  assert.ok(state.round >= 0);
  assert.equal(matchAnswer('Bowers', rankedQuestion(state).answers)?.name, 'Maggie Bowers');
  tick(state, state.previewEnd);
  assert.equal(submit(state, 'Bowers', state.previewEnd), 'confirm');
  assert.equal(state.suggestion, 'Maggie Bowers');
  assert.equal(submit(state, 'Bowers', state.previewEnd), 'accepted');
  assert.equal(state.results[0].answer, 'Maggie Bowers');
});

test('saved progress restores the original deadline and rejects stale writers', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const dive = dailyDive(config.launchDate, config, fullBank);
  const state = newDive(dive, 0);
  assert.equal(save(state), true);
  assert.equal(read(activeKey), dive.id);
  const otherTab = restore(dive);
  tick(state, state.previewEnd);
  state.input = dive.questions[0].answers[0].name;
  save(state);
  assert.equal(save(otherTab), false);
  const reloaded = restore(dive);
  assert.equal(reloaded.deadline, 27000);
  assert.equal(tick(reloaded, 27001), 'accepted');
  assert.equal(submit(reloaded, 'anything else', 27002), 'locked');
  storage.set('revillion:' + progressKey(dive.id), '{"revision":999,"version":1}');
  assert.equal(restore(dive), null);
  assert.equal(save(newDive(dive)), true);

  const preview = { id: 'saved-suggestion-test', questions: previewBank };
  const pending = newDive(preview, 0);
  tick(pending, pending.previewEnd);
  assert.equal(submit(pending, 'swmng', pending.previewEnd + 1), 'confirm');
  assert.equal(save(pending), true);
  const restored = restore(preview);
  assert.equal(restored.suggestion, 'Swimming');
  assert.equal(restored.deadline, pending.deadline);
  assert.equal(submit(restored, restored.input, pending.previewEnd + 2), 'accepted');
  delete globalThis.localStorage;
});

test('question examples are Freshman answers or only show how the rule works', () => {
  const questions = [...diveBank.flat(), ...previewBank];
  const examples = questions.filter(question => question.example);
  assert.ok(examples.some(question => question.example.tier === 0));
  assert.deepEqual(previewBank[2].example, { guess: 'Student Council', text: 'Student Council', tier: 1 });
  for (const rankingVersion of [1, 2]) {
    const dive = { questions };
    for (const [index] of questions.entries()) {
      const { example, answers, prompt } = rankedQuestion({ dive, rankingVersion }, index);
      if (!example) continue;
      assert.ok(example.tier === 0 || example.tier === 1, prompt);
      for (const value of [example.guess, example.text]) {
        assert.equal(matchAnswer(value, answers)?.tier ?? 0, example.tier, prompt);
      }
    }
  }
});

test('saved Dives keep their original rarities and new Dives use the reviewed rankings', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  try {
    const dive = { id: 'verified-preview-1', questions: previewBank };
    const original = newDive(dive, 0);
    original.rankingVersion = 1;
    tick(original, original.previewEnd);
    assert.equal(submit(original, 'Swimming', original.previewEnd), 'accepted');
    const current = newDive(dive, 0);
    tick(current, current.previewEnd);
    assert.equal(submit(current, 'Swimming', current.previewEnd), 'accepted');
    assert.equal(score(original.results), 100);
    assert.equal(score(current.results), 30);

    save(original);
    const key = 'revillion:' + progressKey(dive.id);
    const oldRecord = JSON.parse(storage.get(key));
    delete oldRecord.rankingVersion;
    storage.set(key, JSON.stringify(oldRecord));
    const resumed = restore(dive);
    assert.equal(score(resumed.results), 100);
    assert.equal(rankedQuestion(resumed).answers.find(answer => answer.name === 'Swimming')?.tier, 5);
    current.revision = resumed.revision;
    save(current);
    assert.equal(score(restore(dive).results), 30);
  } finally {
    delete globalThis.localStorage;
  }
});

test('statistics measure daily streaks without letting a gap erase records', () => {
  const results = [
    { date: '2026-03-07', results: [{ tier: 5 }, { tier: 1 }] },
    { date: '2026-03-08', results: [{ tier: 3 }] },
    { date: '2026-03-10', results: [{ tier: 2 }] }
  ];
  assert.deepEqual(personalStats(results, '2026-03-11'),
    { count: 3, best: 110, average: 67, streak: 1, longest: 2, legendary: 1 });
  assert.equal(personalStats(results, '2026-03-12').streak, 0);
});
