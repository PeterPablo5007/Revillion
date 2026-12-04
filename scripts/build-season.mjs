import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { questionsFrom } from './questions.mjs';
import { infiniteSources, signingColleges } from './infinite-questions.mjs';
import { courseFamiliarity, courseTrack, familiarityFor, highSchoolFamiliarity, isCoreCourse, legendaryAnswerKey } from './rankings.mjs';
import { rankAnswers } from '../src/game.js';
import { matchAnswer, normalize } from '../src/match.js';
import { asksAboutElementarySchool } from '../src/question-scope.js';
import { infiniteOpeningQuestions } from '../data/infinite-opening.js';
import { seasonConfig } from '../season.config.js';

const count = process.argv.includes('--first-week') ? 7 : seasonConfig.days;
const { facts, sources: dailySources, answerCorrections } = JSON.parse(readFileSync(new URL('../data/facts.json', import.meta.url), 'utf8'));
const sources = { ...dailySources, ...infiniteSources };
const infiniteFacts = [...facts, ...signingColleges];
const factsById = new Map(infiniteFacts.map(fact => [fact.id, fact]));
const staffDirectory = JSON.parse(readFileSync(new URL('../data/staff-directory.json', import.meta.url), 'utf8'));
const difficulties = ['easy', 'medium', 'hard'];
const all = questionsFrom(facts, staffDirectory);
const shortId = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
const random = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
const shuffle = (items, rand) => items.map(item => [rand(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
const family = q => q.group.startsWith('staff') ? 'staff' : q.group.startsWith('course') ? 'course' : 'other';
const minimumRegularAnswers = 25;
const minimumShortAnswers = 6;
const maximumShortAnswers = 10;
const firstBalancedDive = 4; // December 5
const firstWeightedDive = 3; // December 4
const firstPrerequisiteDive = 4; // December 5
const date = i => seasonConfig.launchDate ? new Date(Date.parse(seasonConfig.launchDate + 'T00:00:00Z') + i * 86400000).toISOString().slice(0,10) : null;

const previewIds = [
  '0cba271c81af2549', // Non-ball sports
  '3d039b1d033ac7c1', // Math classes
  '4bb98c1c804184ec', // Student leadership groups
  '7fd1d8d70a766e8e', // Fifth-grade teachers
  '30aae20d36ba31c5', // AP outside science
  'fcd4d2f0a5380b69', // Revere schools
  '396afb1d9171de59'  // December basketball opponents
];
const seasonQuestions = all.filter(q => !previewIds.includes(shortId(q.signature)));

function makeSchedule() {
  const essential = seasonQuestions.filter(q => q.category !== 'Name challenge');
  const nameChoices = seasonQuestions.filter(q => q.category === 'Name challenge' && !['staff-surname-range', 'staff-surname-length'].includes(q.group));
  const leftover = seasonQuestions.filter(q => q.category === 'Name challenge' && !nameChoices.includes(q));
  const choose = random(8721843);
  const priority = [...essential, ...shuffle(nameChoices, choose), ...shuffle(leftover, choose)];
  const chosen = priority.slice(0, seasonConfig.days * 7);
  if (chosen.length !== seasonConfig.days * 7) throw new Error('Not enough distinct verified questions for the season.');
  const totals = Object.fromEntries(difficulties.map(level => [level, chosen.filter(q => q.difficulty === level).length]));

  for (let attempt = 0; attempt < 350; attempt++) {
    const rand = random(19487 + attempt * 9151);
    const slots = Array.from({ length: seasonConfig.days }, () => ({ easy: 1, medium: 2, hard: 1 }));
    let left = Object.fromEntries(difficulties.map(level => [level, totals[level] - slots.reduce((sum, slot) => sum + slot[level], 0)]));
    if (Object.values(left).some(n => n < 0)) throw new Error('Difficulty allocation cannot fill thirty balanced Dives.');
    let quotasWork = true;
    for (const slot of shuffle(slots, rand)) {
      for (let open = 0; open < 3; open++) {
        const eligible = shuffle(difficulties, rand).filter(level => left[level] > 0 && slot[level] < (level === 'medium' ? 4 : 3));
        if (!eligible.length) { quotasWork = false; break; }
        const [level] = eligible.sort((a, b) => left[b] - left[a]);
        slot[level]++;
        left[level]--;
      }
      if (!quotasWork) break;
    }
    if (!quotasWork || Object.values(left).some(n => n)) continue;
    const days = slots.map(quota => ({ quota, list: [] }));
    let success = true;
    const popularity = Object.fromEntries([...new Set(chosen.map(q => q.category))].map(category => [category, chosen.filter(q => q.category === category).length]));
    const queue = shuffle(chosen, rand).sort((a, b) => popularity[b.category] - popularity[a.category]);
    for (const question of queue) {
      const related = family(question);
      const candidates = days.filter(({quota, list}) => quota[question.difficulty] > 0 &&
        !list.some(q => q.category === question.category || q.group === question.group) &&
        list.filter(q => family(q) === related).length < (related === 'other' ? 4 : 3));
      if (!candidates.length) { success = false; break; }
      const [target] = shuffle(candidates, rand).sort((a, b) =>
        a.list.filter(q => family(q) === related).length - b.list.filter(q => family(q) === related).length ||
        a.list.length - b.list.length);
      target.list.push(question);
      target.quota[question.difficulty]--;
    }
    if (success) return days.map(({list}) => shuffle(list, rand));
  }
  throw new Error('Could not allocate thirty balanced, diverse Dives.');
}

function makeBroaderSchedule(original) {
  const answerKey = q => (q.verifiedStaff ?? q.answers).map(answer => normalize(answer.name)).sort().join('|');
  const answerCount = q => (q.verifiedStaff ?? q.answers).length;
  const regular = q => answerCount(q) >= minimumRegularAnswers;
  const reserved = new Set([...original[0], ...all.filter(q => previewIds.includes(shortId(q.signature)))].map(answerKey));
  const pinned = original.slice(1).map(day => day.filter(question => {
    const key = answerKey(question);
    if (!regular(question) || reserved.has(key)) return false;
    reserved.add(key);
    return true;
  }));
  const candidates = questionsFrom(facts, staffDirectory, { broad: true }).flatMap(question => {
    const key = answerKey(question);
    const theme = family(question);
    const short = theme === 'other' && answerCount(question) >= minimumShortAnswers && answerCount(question) <= maximumShortAnswers;
    if ((!regular(question) && !short) || reserved.has(key)) return [];
    reserved.add(key);
    return [{ question, theme, short }];
  });
  const neededOthers = pinned.map(day => Number(!day.some(q => family(q) === 'other')));
  const minFamily = { staff: 2, course: 2, other: 1 };
  const maxFamily = { staff: 3, course: 3, other: 2 };
  const minDifficulty = { easy: 1, medium: 2, hard: 1 };
  const maxDifficulty = { easy: 3, medium: 4, hard: 3 };
  const countBy = (list, key, categories) =>
    Object.fromEntries(categories.map(value => [value, list.filter(q => key(q) === value).length]));
  const unmet = (counts, minimum, applied) => Object.entries(minimum)
    .reduce((sum, [key, floor]) => sum + Math.max(0, floor - counts[key] - Number(key === applied)), 0);

  for (let attempt = 0; attempt < 250; attempt++) {
    const rand = random(68753 + attempt * 613);
    const remaining = new Set(candidates);
    const days = [original[0]];
    for (const [index, keep] of pinned.entries()) {
      const day = [...keep];
      const themes = countBy(day, family, Object.keys(minFamily));
      const levels = countBy(day, q => q.difficulty, difficulties);
      const laterNeed = neededOthers.slice(index + 1).reduce((total, needed) => total + needed, 0);
      let availableOthers = [...remaining].filter(item => item.theme === 'other').length;
      let hasShortQuestion = false;
      while (day.length < 7) {
        const unusedSlots = 6 - day.length;
        const eligible = [...remaining].filter(({ question, theme, short }) => {
          const level = question.difficulty;
          return themes[theme] < maxFamily[theme] && levels[level] < maxDifficulty[level] &&
            !(short && hasShortQuestion) &&
            !(theme === 'other' && availableOthers <= laterNeed) &&
            unmet(themes, minFamily, theme) <= unusedSlots &&
            unmet(levels, minDifficulty, level) <= unusedSlots &&
            !day.some(q => q.category === question.category || q.group === question.group);
        });
        if (!eligible.length) break;
        const recent = days.slice(-2).flat();
        const score = ({ question, theme, short }) =>
          rand() + .6 * Number(themes[theme] < minFamily[theme]) +
          .5 * Number(levels[question.difficulty] < minDifficulty[question.difficulty]) -
          .35 * recent.filter(q => q.group === question.group).length + .15 * Number(short);
        const [choice] = eligible.map(item => [item, score(item)]).sort((a, b) => b[1] - a[1])[0];
        day.push(choice.question);
        remaining.delete(choice);
        themes[choice.theme]++;
        levels[choice.question.difficulty]++;
        availableOthers -= Number(choice.theme === 'other');
        hasShortQuestion ||= choice.short;
      }
      if (day.length < 7) break;
      days.push(shuffle(day, rand));
    }
    if (days.length === original.length) return days;
  }
  throw new Error('Could not schedule seven questions per Dive with the requested answer counts.');
}

// Recover the tiers earned before the December 3 correction.
function rankDayTwoAnswers(ranked, commonCount) {
  const minimumPerTier = 3;
  function divide(count, weights) {
    const extra = count - minimumPerTier * weights.length;
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    let before = 0;
    return weights.map(weight => {
      const after = before + weight;
      const size = minimumPerTier + Math.floor(extra * after / totalWeight) - Math.floor(extra * before / totalWeight);
      before = after;
      return size;
    });
  }
  let counts;
  if (ranked.length <= maximumShortAnswers) {
    counts = [1, 1, 1, 1, 1];
    for (const tier of [2, 1, 3, 0, 2].slice(0, ranked.length - counts.length)) counts[tier]++;
  } else if (commonCount === undefined) {
    counts = divide(ranked.length, [2, 4, 6, 5, 1]);
  } else {
    const low = Math.max(3 * minimumPerTier, Math.min(ranked.length - 2 * minimumPerTier, commonCount));
    counts = [...divide(low, [2, 4, 6]), ...divide(ranked.length - low, [5, 1])];
  }
  let offset = 0;
  return counts.flatMap((size, i) => {
    const group = ranked.slice(offset, offset + size);
    offset += size;
    return group.map(answer => ({ ...answer, tier: i + 1 }));
  });
}

function rankForDive(ranked, slot, commonCount) {
  if (slot >= firstBalancedDive) {
    const ordinaryAnswers = ranked.length - 1;
    return ranked.map((answer, index) => ({ ...answer, tier: 1 + Math.floor(4 * index / ordinaryAnswers) }));
  }
  const corrected = rankAnswers(ranked);
  if (slot !== 2) return corrected;
  const published = rankDayTwoAnswers(ranked, commonCount);
  return corrected.map((answer, i) => answer.tier === published[i].tier ? answer :
    { ...answer, priorPublishedTiers: [published[i].tier] });
}

function chooseExample(question, answers) {
  const sample = question.example;
  if (!sample) return undefined;
  if (sample !== 'freshman' && !matchAnswer(sample.guess, answers) && !matchAnswer(sample.text, answers)) {
    return { ...sample, tier: 0 };
  }
  // A rule example that autocorrects to a real answer is replaced by a known Freshman answer.
  const freshman = answers.find(answer => answer.tier === 1 && matchAnswer(answer.name, answers)?.tier === 1);
  if (!freshman) throw new Error('No safe example for: ' + question.prompt);
  return { guess: freshman.name, text: freshman.name, tier: 1 };
}

function reviewStaffAnswers(published, verified, prefer, slot) {
  const verifiedById = new Map(verified.map(answer => [answer.id, answer]));
  const active = [];
  const legacy = [];
  for (const answer of published) {
    const listing = verifiedById.get(answer.id);
    if (listing) {
      active.push({ ...answer, ...listing, also: listing.also, aliases: answer.aliases, kind: 'staff' });
      verifiedById.delete(answer.id);
    } else {
      legacy.push(answer);
    }
  }
  const claimedAliases = new Set(active.flatMap(answer => [answer.name, ...answer.aliases].map(value => normalize(value))));
  for (const answer of active) {
    const listing = verified.find(person => person.id === answer.id);
    for (const alias of listing.aliases) {
      const key = normalize(alias);
      if (claimedAliases.has(key)) continue;
      answer.aliases = [...answer.aliases, alias];
      claimedAliases.add(key);
    }
  }
  const additions = [...verifiedById.values()].map(answer => ({
    ...answer, kind: 'staff', tier: 4,
    aliases: answer.aliases.filter(alias => !claimedAliases.has(normalize(alias)))
  }));
  if (slot > 1) {
    const familiarity = answer => prefer.get(answer.name) ?? highSchoolFamiliarity(answer);
    const ranked = [...active, ...additions].sort((a, b) =>
      familiarity(b) - familiarity(a) || a.name.localeCompare(b.name, 'en'));
    const highSchool = ranked.filter(answer => answer.campuses.includes('High School')).length;
    const commonCount = highSchool > 0 && highSchool < ranked.length ? highSchool : undefined;
    return { accepted: rankForDive(ranked, slot, commonCount), legacy };
  }
  const accepted = [...active, ...additions];
  for (const tier of [1, 5]) {
    if (accepted.some(answer => answer.tier === tier)) continue;
    const replacement = additions.find(answer => answer.tier === 4);
    if (!replacement) throw new Error('Staff update needs a replacement for rarity tier ' + tier);
    replacement.tier = tier;
  }
  return { accepted, legacy };
}

function serialize(question, slot, replay = false) {
  const id = shortId(question.signature);
  const preference = new Map(question.prefer.map((name, i) => [name, 100 - i]));
  const originalFamiliarity = item => preference.get(item.name) ?? item.familiarity;
  const original = rankAnswers([...question.answers].sort((a, b) => originalFamiliarity(b) - originalFamiliarity(a) ||
    shortId(id + a.id).localeCompare(shortId(id + b.id), 'en')));
  const originalTiers = new Map(original.map(answer => [answer.id, answer.tier]));
  const apQuestion = question.category === 'Advanced Placement' || question.answers.every(answer => answer.ap);
  // Apply the audience model from Day 2, since Day 1 had already opened when it was introduced.
  const updateRarity = slot > 1;
  const familiarity = item => {
    if (preference.has(item.name)) return 1000 + preference.get(item.name);
    if (item.kind === 'course' && (replay || slot >= firstPrerequisiteDive)) return courseFamiliarity(item);
    return updateRarity && item.kind === 'course' ? highSchoolFamiliarity(item) : familiarityFor(item, question);
  };
  const sorted = apQuestion ? original : [...question.answers].sort((a, b) =>
    familiarity(b) - familiarity(a) || a.name.localeCompare(b.name, 'en'));
  const answers = question.verifiedStaff ? rankAnswers(sorted) : rankForDive(sorted, slot);
  // Apply verified additions after scheduling and ranking so existing results and receipts still match.
  const existingAliases = new Set(answers.flatMap(answer => [answer.name, ...answer.aliases].map(normalize)));
  const additions = answerCorrections.filter(correction => correction.questions.includes(id))
    .map(({ fact, tier }) => ({
      ...fact, tier, aliases: fact.aliases.filter(alias => !existingAliases.has(normalize(alias)))
    }));
  const published = [...answers, ...additions];
  const { accepted, legacy } = question.verifiedStaff
    ? reviewStaffAnswers(published, question.verifiedStaff, preference, slot)
    : { accepted: published, legacy: [] };
  if (accepted.length < 2) throw new Error('Too few verified answers for: ' + question.prompt);
  return {
    id, day: slot, prompt: question.prompt, context: question.context, example: chooseExample(question, accepted),
    category: question.category, difficulty: question.difficulty,
    signature: question.signature, fingerprint: question.fingerprint,
    verified: [...new Set(accepted.map(a => sources[a.source].verified))].sort().at(-1),
    sources: [...new Set(accepted.flatMap(a => [a.source, ...(a.also ?? [])]))].sort(),
    answers: accepted.map(({ name, aliases, tier, id, source, priorPublishedTiers }) => {
      const previousTier = originalTiers.get(id);
      return { name, aliases, tier, previousTier: previousTier === tier ? undefined : previousTier, fact: id,
        source: question.verifiedStaff ? source : undefined, priorPublishedTiers };
    }),
    legacyAnswers: legacy.length ? legacy.map(({ name, tier, id }) => ({ name, tier, previousTier: originalTiers.get(id) })) : undefined
  };
}

function setAnswerTier(answer, tier, keepAwardedTier) {
  if (answer.tier === tier) return;
  const previousTier = answer.previousTier ?? answer.tier;
  if (keepAwardedTier) {
    const prior = [...new Set([...(answer.priorPublishedTiers ?? []), answer.tier])].filter(value => value !== tier);
    answer.priorPublishedTiers = prior.length ? prior : undefined;
  }
  answer.tier = tier;
  answer.previousTier = previousTier === tier ? undefined : previousTier;
}

function updateFreshmanExample(question) {
  if (question.example?.tier === 1 &&
      !question.answers.some(answer => answer.name === question.example.guess && answer.tier === 1)) {
    question.example = chooseExample({ ...question, example: 'freshman' }, question.answers);
  }
}

function setLegendary(question, legendary, replacement) {
  const keepAwardedTiers = question.day === null || question.day <= 2;
  setAnswerTier(legendary, replacement.tier, keepAwardedTiers);
  setAnswerTier(replacement, 5, keepAwardedTiers);
  updateFreshmanExample(question);
}

function setOrdinaryRarityShares(question, weights, keepAwardedTiers = false) {
  const ordinary = question.answers.filter(answer => answer.tier !== 5);
  // Reserve the single legendary, then round the other shares to whole answers.
  const targets = weights.map(weight => ordinary.length * weight / 999);
  const counts = targets.map(target => Math.max(1, Math.floor(target)));
  const left = ordinary.length - counts.reduce((total, count) => total + count, 0);
  const roundingOrder = targets.map((_, index) => index).sort((a, b) =>
    (targets[b] - counts[b]) - (targets[a] - counts[a]));
  for (const tier of roundingOrder.slice(0, left)) counts[tier]++;
  let offset = 0;
  for (const [index, size] of counts.entries()) {
    for (const answer of ordinary.slice(offset, offset + size)) {
      setAnswerTier(answer, index + 1, keepAwardedTiers);
    }
    offset += size;
  }
  updateFreshmanExample(question);
}

function eligibleLegendaries(question) {
  const nonCore = question.answers.filter(answer => !isCoreCourse(factsById.get(answer.fact)));
  return nonCore.length ? nonCore : question.answers;
}

function diversifyCourseLegendaries(questions) {
  const used = new Set();
  const courseQuestions = [];
  for (const question of questions) {
    const legendary = question.answers.find(answer => answer.tier === 5);
    if (factsById.get(legendary.fact)?.kind !== 'course') {
      used.add(legendaryAnswerKey(legendary.name));
      continue;
    }
    const minimumTier = question.day >= firstBalancedDive ? 3 : 4;
    const alternatives = eligibleLegendaries(question).toReversed()
      .filter(answer => answer !== legendary && answer.tier >= minimumTier && factsById.get(answer.fact)?.kind === 'course');
    const options = [legendary, ...alternatives].map((answer, index) => {
      const course = factsById.get(answer.fact);
      // Lantern options can break a repeated subject/track pairing when Elite choices are too narrow.
      const distance = index + (answer.tier === 3 ? 120 : 0);
      return { answer, distance, key: legendaryAnswerKey(answer.name), subject: course.department, track: courseTrack(course) };
    });
    courseQuestions.push({ question, legendary, options });
  }
  if (courseQuestions.length < 2) return;

  // Prefer distinct subject/track pairs, then distinct subjects. A different
  // track on its own only breaks ties between similarly ranked choices.
  let best = [];
  let bestCost = Infinity;
  function select(selected, cost) {
    if (selected.length === courseQuestions.length) {
      best = [...selected];
      bestCost = cost;
      return;
    }
    const { options } = courseQuestions[selected.length];
    for (const option of options) {
      if (used.has(option.key)) continue;
      let nextCost = cost + option.distance;
      for (const other of selected) {
        if (option.subject === other.subject) nextCost += option.track === other.track ? 1000 : 80;
        else if (option.track === other.track) nextCost += 2;
      }
      if (nextCost >= bestCost) continue;
      used.add(option.key);
      selected.push(option);
      select(selected, nextCost);
      selected.pop();
      used.delete(option.key);
    }
  }
  select([], 0);

  for (const [i, { answer }] of best.entries()) {
    const { question, legendary } = courseQuestions[i];
    if (answer !== legendary) setLegendary(question, legendary, answer);
  }
}

function assignDiveLegendaries(questions, replay = false) {
  const used = new Set();
  const replacements = [];
  for (const question of questions) {
    const legendary = question.answers.find(answer => answer.tier === 5);
    const key = legendaryAnswerKey(legendary.name);
    const eligible = eligibleLegendaries(question);
    if (!eligible.includes(legendary) || used.has(key)) {
      replacements.push({ question, legendary, eligible });
    } else {
      used.add(key);
    }
  }

  for (const { question, legendary, eligible } of replacements) {
    const replacement = eligible.toReversed().sort((a, b) => b.tier - a.tier)
      .find(answer => !used.has(legendaryAnswerKey(answer.name)));
    if (!replacement) throw new Error('No distinct legendary answer for: ' + question.prompt);
    setLegendary(question, legendary, replacement);
    used.add(legendaryAnswerKey(replacement.name));
  }
  diversifyCourseLegendaries(questions);
  for (const question of questions) {
    if (question.day === null || question.day < firstWeightedDive) continue;
    const keepAwardedTiers = question.day === firstWeightedDive && !replay;
    if (keepAwardedTiers) {
      // Preserve points awarded under the first December 4 rebalance.
      setOrdinaryRarityShares(question, [200, 150, 149, 500], keepAwardedTiers);
    }
    setOrdinaryRarityShares(question, [260, 195, 194, 350], keepAwardedTiers);
  }
  return questions;
}

const scheduled = makeBroaderSchedule(makeSchedule()).slice(0, count);
const replayIndex = scheduled.findIndex((_, i) => date(i) === seasonConfig.replayDate);
const originalReplay = replayIndex < 0 ? [] :
  assignDiveLegendaries(scheduled[replayIndex].map(question => serialize(question, replayIndex + 1)));
const originalDays = scheduled.map((list, i) => {
  const replay = i === replayIndex;
  return assignDiveLegendaries(list.map(question => serialize(question, i + 1, replay)), replay);
});
const originalPreview = assignDiveLegendaries(previewIds.map(id => {
  const question = all.find(q => shortId(q.signature) === id);
  if (!question) throw new Error('Missing preview question: ' + id);
  return serialize(question, null);
}));
function publicQuestion({ id, prompt, context, example, category, difficulty, answers, legacyAnswers }) {
  return { id, prompt, context, example, category, difficulty,
    answers: answers.map(({ fact, source, ...answer }) => answer), legacyAnswers };
}
const banner = '// Generated by scripts/build-season.mjs. Edit the factual records or question rules instead.\n';

const answerSet = q => q.answers.map(answer => normalize(answer.name)).sort().join('|');
const dailyQuestions = [...originalDays.flat(), ...originalPreview];
const usedPrompts = new Set(dailyQuestions.map(q => q.fingerprint));
const usedAnswerSets = new Set(dailyQuestions.map(answerSet));
const infiniteQuestions = questionsFrom(infiniteFacts, staffDirectory, { broad: true, infinite: true });

// Existing question identities stay available to restore saved games.
const scopeStart = '2026-12-04';
const reservedPrompts = new Set(usedPrompts);
const reservedAnswers = new Set(usedAnswerSets);
const replacementPool = questionsFrom(facts, staffDirectory, { broad: true, secondary: true }).filter(question => !asksAboutElementarySchool(question.prompt) &&
  (question.verifiedStaff ?? question.answers).length >= minimumRegularAnswers);
const legendaryKey = question => legendaryAnswerKey(question.answers.find(answer => answer.tier === 5).name);

function replaceElementaryPrompts(list, slot, replay = false) {
  const kept = list.filter(question => !asksAboutElementarySchool(question.prompt));
  const categories = new Set(kept.map(question => question.category));
  const legends = new Set(kept.map(legendaryKey));
  return list.map(question => {
    if (!asksAboutElementarySchool(question.prompt)) return question;
    const topic = question.signature.split('|')[0];
    const candidates = replacementPool.filter(candidate => candidate.difficulty === question.difficulty &&
      !categories.has(candidate.category) && !reservedPrompts.has(candidate.fingerprint));
    candidates.sort((a, b) => Number(b.signature.startsWith(topic + '|')) - Number(a.signature.startsWith(topic + '|')) ||
      Number(b.category === question.category) - Number(a.category === question.category) ||
      a.prompt.localeCompare(b.prompt, 'en'));
    for (const candidate of candidates) {
      const [replacement] = assignDiveLegendaries([serialize(candidate, slot, replay)], replay);
      const key = answerSet(replacement);
      if (replacement.answers.length < minimumRegularAnswers || reservedAnswers.has(key) ||
          legends.has(legendaryKey(replacement))) continue;
      categories.add(replacement.category);
      legends.add(legendaryKey(replacement));
      reservedPrompts.add(replacement.fingerprint);
      reservedAnswers.add(key);
      return replacement;
    }
    throw new Error('No sourced replacement for ' + question.prompt);
  });
}

const days = originalDays.map((list, i) => date(i) < scopeStart ? list :
  replaceElementaryPrompts(list, i + 1, i === replayIndex));
const preview = replaceElementaryPrompts(originalPreview, null);
const scopeStartIndex = originalDays.findIndex((_, i) => date(i) === scopeStart);
const priorScopeDives = scopeStartIndex < 0 ? {} : { [scopeStart]: originalDays[scopeStartIndex].map(publicQuestion) };

writeFileSync(new URL('../data/bank.js', import.meta.url),
  banner + 'export const diveBank = ' + JSON.stringify(days.map(day => day.map(publicQuestion))) + ';\n' +
  'export const previewBank = ' + JSON.stringify(preview.map(publicQuestion)) + ';\n' +
  'export const originalReplayBank = ' + JSON.stringify(originalReplay.map(publicQuestion)) + ';\n' +
  'export const priorScopeDives = ' + JSON.stringify(priorScopeDives) + ';\n' +
  'export const priorPreviewBank = ' + JSON.stringify(originalPreview.map(publicQuestion)) + ';\n');

const authored = infiniteQuestions.filter(q => q.group.startsWith('infinite-'));
const reserve = shuffle(infiniteQuestions.filter(q => !q.group.startsWith('infinite-')), random(84951));
const infinite = [];
let newInfiniteCount = 0;
function infinitePublicQuestion(question) {
  const references = question.category === 'The Lantern' ? [infiniteSources.lanternSignings] : question.sources.map(id => sources[id]);
  return { ...publicQuestion(question), references: references.map(({ label, url }) => ({ label, url })) };
}
for (const question of [...authored, ...reserve]) {
  if (usedPrompts.has(question.fingerprint) || (question.verifiedStaff ?? question.answers).length < minimumShortAnswers) continue;
  const [ranked] = assignDiveLegendaries([serialize(question, firstPrerequisiteDive)]);
  const key = answerSet(ranked);
  if (ranked.answers.length < minimumShortAnswers || usedAnswerSets.has(key)) continue;
  usedAnswerSets.add(key);
  usedPrompts.add(ranked.fingerprint);
  if (question.group.startsWith('infinite-')) newInfiniteCount++;
  infinite.push(infinitePublicQuestion(ranked));
}
if (newInfiniteCount < 14) throw new Error('Infinite Mode needs a starter Dive and new questions for the queue.');
for (const question of infiniteOpeningQuestions) {
  usedPrompts.add(normalize(question.prompt));
  usedAnswerSets.add(answerSet(question));
}
const previousInfiniteLength = infinite.length;
for (const candidate of replacementPool.filter(question => question.group === 'staff-secondary')) {
  if (reservedPrompts.has(candidate.fingerprint) || usedPrompts.has(candidate.fingerprint)) continue;
  const [question] = assignDiveLegendaries([serialize(candidate, firstPrerequisiteDive)]);
  const key = answerSet(question);
  if (question.answers.length < minimumRegularAnswers || reservedAnswers.has(key) || usedAnswerSets.has(key)) continue;
  usedPrompts.add(question.fingerprint);
  usedAnswerSets.add(key);
  infinite.push(infinitePublicQuestion(question));
  if (infinite.length - previousInfiniteLength === 24) break;
}
writeFileSync(new URL('../data/infinite-bank.js', import.meta.url),
  banner + 'export const infiniteBank = ' + JSON.stringify(infinite) + ';\n');

const schedule = {
  season: 1, timeZone: seasonConfig.timeZone, launchDate: seasonConfig.launchDate,
  dives: days.map((questions, i) => ({ number: i + 1, date: date(i), questions })),
  registry: days.flat().map(({ id, fingerprint, signature, day }) => ({ id, fingerprint, signature, day, date: date(day - 1) }))
};
writeFileSync(new URL('../data/schedule.json', import.meta.url), JSON.stringify(schedule, null, 2) + '\n');
console.log('Prepared ' + days.length + ' Dives and ' + days.flat().length + ' sourced questions.');
console.log('Queued ' + infinite.length + ' Infinite Mode questions, including ' + newInfiniteCount + ' new prompts.');
