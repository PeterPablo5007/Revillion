import { infiniteBank } from '../data/infinite-bank.js';
import { infiniteOpeningQuestions } from '../data/infinite-opening.js';
import { diveBank, previewBank } from '../data/bank.js';
import { ROUNDS } from './game.js';
import { normalize } from './match.js';
import { asksAboutElementarySchool } from './question-scope.js';
import { progressKey, read, restore } from './storage.js';

const openingIds = new Set(infiniteOpeningQuestions.map(question => question.id));
const catalog = new Map([...infiniteOpeningQuestions, ...infiniteBank].map(question => [question.id, question]));
const dailyIds = new Set([...diveBank.flat(), ...previewBank].map(question => question.id));
export const canAskInInfinite = question => !dailyIds.has(question.id) && !asksAboutElementarySchool(question.prompt);
const legendaryById = new Map([...catalog].map(([id, question]) =>
  [id, normalize(question.answers.find(answer => answer.tier === 5)?.name.replaceAll('&', ' and '))]));
export const infiniteSetKey = ids => [...ids].sort().join('|');
const generated = new Map();
let latest = [];

export function registerGeneratedQuestions(questions, prefer = false) {
  if (!Array.isArray(questions)) return false;
  if (questions.some(q => !q || !/^generated-[a-f0-9]{16}$/.test(q.id) || typeof q.prompt !== 'string' ||
      !Array.isArray(q.answers) || q.answers.length < 6 || q.answers.some(a => !a || typeof a.name !== 'string') ||
      q.answers.filter(a => a.tier === 5).length !== 1)) return false;
  for (const question of questions) {
    generated.set(question.id, question);
    legendaryById.set(question.id, normalize(question.answers.find(a => a.tier === 5).name.replaceAll('&', ' and ')));
  }
  if (prefer) latest = questions;
  return true;
}

function infiniteDive(number, questions) {
  return { id: 'infinite-' + number, number, infinite: true, questions };
}

export function resolveInfiniteDive(number, ids) {
  const questions = ids.map(id => catalog.get(id) ?? generated.get(id));
  return questions.length === ROUNDS && questions.every(Boolean) ? infiniteDive(number, questions) : null;
}

function savedQuestionIds(saved) {
  const ids = saved?.questions;
  return Array.isArray(ids) && ids.length === ROUNDS && new Set(ids).size === ROUNDS &&
    ids.every(id => typeof id === 'string') ? ids : null;
}

export function restoreInfiniteDive(id) {
  if (typeof id !== 'string' || !/^infinite-[1-9]\d*$/.test(id)) return null;
  const number = Number(id.slice('infinite-'.length));
  const saved = read(progressKey(id));
  const ids = savedQuestionIds(saved);
  if (!Number.isSafeInteger(number) || !ids) return null;
  registerGeneratedQuestions(saved.generated);
  return restore(resolveInfiniteDive(number, ids));
}

function orderQuestions(lastSeen, offsetBy, preferLatest) {
  const pool = [...catalog.values(), ...[...generated.values()].filter(q => !catalog.has(q.id))];
  let seed = offsetBy;
  for (let i = pool.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const priority = preferLatest ? latest : [];
  const preferred = new Set(priority.map(q => q.id));
  const rank = q => preferred.has(q.id) ? 0 : openingIds.has(q.id) ? 1 : 2;
  return [...new Map([...priority, ...pool].map(q => [q.id, q])).values()].filter(canAskInInfinite)
    .sort((a, b) => (lastSeen.get(a.id) ?? 0) - (lastSeen.get(b.id) ?? 0) || rank(a) - rank(b));
}

function questionSubject(question) {
  const context = question.context ?? '';
  if (/staff directory/i.test(context)) return 'staff';
  return /course catalog|classes/i.test(context) ? 'course' : 'other';
}

function unplayedSet(ordered, played) {
  const broad = { course: 0, staff: 0, other: 0 };
  for (const question of ordered) {
    if (question.answers.length >= 25) broad[questionSubject(question)]++;
  }
  if (Math.min(broad.course, 3) + Math.min(broad.staff, 3) + broad.other < ROUNDS - 1) return null;
  const chosen = [];
  const legends = new Set();
  const subjectCounts = { course: 0, staff: 0, other: 0 };
  function search(start, hasShort) {
    if (chosen.length === ROUNDS) return !played.has(infiniteSetKey(chosen.map(q => q.id)));
    for (let i = start; i <= ordered.length - (ROUNDS - chosen.length); i++) {
      const question = ordered[i];
      const short = question.answers.length < 25;
      const legendary = legendaryById.get(question.id);
      const subject = questionSubject(question);
      if ((short && hasShort) || legends.has(legendary) || (subject !== 'other' && subjectCounts[subject] === 3)) continue;
      chosen.push(question);
      legends.add(legendary);
      subjectCounts[subject]++;
      if (search(i + 1, hasShort || short)) return true;
      subjectCounts[subject]--;
      chosen.pop();
      legends.delete(legendary);
    }
    return false;
  }
  return search(0, false) ? chosen : null;
}

export function nextInfiniteDive(offsetBy = 0, collisions = []) {
  const played = new Set(collisions);
  const lastSeen = new Map();
  let number = 1;
  for (; ; number++) {
    const id = 'infinite-' + number;
    const saved = read(progressKey(id));
    const ids = savedQuestionIds(saved);
    if (!ids) break;
    if (saved.phase !== 'done') {
      const current = restoreInfiniteDive(id);
      if (current) return current;
      break;
    }
    // Retain the history even if a later bank update removes an old question.
    played.add(infiniteSetKey(ids));
    for (const id of ids) lastSeen.set(id, number);
  }
  const ordered = orderQuestions(lastSeen, offsetBy || number * 97, !collisions.length);
  const unseen = ordered.filter(q => !lastSeen.has(q.id));
  const freshSet = unplayedSet(unseen, played);
  const questions = freshSet ?? unplayedSet(ordered, played);
  return questions ? { dive: infiniteDive(number, questions) } : null;
}
