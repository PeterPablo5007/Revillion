import { infiniteBank } from '../data/infinite-bank.js';
import { ROUNDS } from './game.js';
import { normalize } from './match.js';
import { progressKey, read, restore } from './storage.js';

const starter = infiniteBank.slice(0, ROUNDS);
const catalog = new Map(infiniteBank.map(question => [question.id, question]));
const legendaryById = new Map([...catalog].map(([id, question]) =>
  [id, normalize(question.answers.find(answer => answer.tier === 5)?.name.replaceAll('&', ' and '))]));
const setKey = ids => [...ids].sort().join('|');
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
  const questions = ids.map(key => catalog.get(key) ?? generated.get(key));
  if (questions.some(question => !question)) return null;
  return restore(infiniteDive(number, questions));
}

// Rotate equal-priority questions consistently across tabs.
function orderQuestions(lastSeen, number) {
  const pool = [...infiniteBank, ...generated.values()];
  const offset = (number * 97) % pool.length;
  return [...new Set([...latest, ...pool.slice(offset), ...pool.slice(0, offset)])]
    .sort((a, b) => (lastSeen.get(a.id) ?? 0) - (lastSeen.get(b.id) ?? 0));
}

function unplayedSet(ordered, played) {
  const chosen = [];
  const legends = new Set();
  function search(start) {
    if (chosen.length === ROUNDS) return !played.has(setKey(chosen.map(q => q.id)));
    for (let i = start; i <= ordered.length - (ROUNDS - chosen.length); i++) {
      const question = ordered[i];
      const legendary = legendaryById.get(question.id);
      if (legends.has(legendary)) continue;
      chosen.push(question);
      legends.add(legendary);
      if (search(i + 1)) return true;
      chosen.pop();
      legends.delete(legendary);
    }
    return false;
  }
  return search(0) ? chosen : null;
}

export function nextInfiniteDive() {
  const played = new Set();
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
    played.add(setKey(ids));
    for (const id of ids) lastSeen.set(id, number);
  }
  const questions = number === 1 ? starter : unplayedSet(orderQuestions(lastSeen, number), played);
  return questions ? { dive: infiniteDive(number, questions) } : null;
}
