import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diveBank, previewBank } from '../data/bank.js';
import { seasonConfig } from '../season.config.js';
import { activeWindow, easternDate, midnight, nextMidnight, offsetDate, dailyDive, seasonStatus } from '../src/schedule.js';
import { personalStats, save, restore, read, progressKey, activeKey } from '../src/storage.js';
import { newDive, submit, tick } from '../src/game.js';
import { normalize } from '../src/match.js';

const fullBank = Array.from({ length: 30 }, (_, i) => diveBank[i] ?? diveBank[i % diveBank.length]);
const config = { ...seasonConfig, launchDate: '2026-03-07' };
const time = value => Date.parse(value);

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
  const { sources, facts } = JSON.parse(readFileSync(new URL('../data/facts.json', import.meta.url), 'utf8'));
  const schedule = JSON.parse(readFileSync(new URL('../data/schedule.json', import.meta.url), 'utf8'));
  const factMap = new Map(facts.map(f => [f.id, f]));
  const questions = schedule.dives.flatMap(d => d.questions);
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
    for (const [count, min, max] of distribution.map((n, i) => [n, i === 1 ? 2 : 1, i === 1 ? 4 : 3])) {
      assert.ok(count >= min && count <= max, dive.number);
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
    for (const a of q.answers) {
      const f = factMap.get(a.fact);
      assert.equal(f?.name, a.name);
      assert.ok(q.sources.includes(f.source));
      const host = new URL(sources[f.source].url).hostname;
      assert.ok(host === 'reverelantern.com' || host.endsWith('.revereschools.org'));
      assert.match(sources[f.source].verified, /^20\d{2}-\d{2}-\d{2}$/);
    }
  }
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
  delete globalThis.localStorage;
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
