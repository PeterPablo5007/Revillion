import { rankedQuestion, RANKING_VERSION, score, TIERS } from './game.js';
import { offsetDate, previousDive } from './schedule.js';

const namespace = 'revillion:';
export const activeKey = 'active';
export const progressKey = id => 'progress:' + id;

export function read(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(namespace + key)) ?? fallback; }
  catch { return fallback; }
}

export function write(key, value) {
  try { localStorage.setItem(namespace + key, JSON.stringify(value)); }
  catch {}
}

export function restore(dive) {
  if (!dive) return null;
  const data = read(progressKey(dive.id));
  if (dive.priorQuestions && Array.isArray(data?.questions) &&
      data.questions.join('|') === dive.priorQuestions.map(q => q.id).join('|')) {
    dive = { ...dive, questions: dive.priorQuestions };
  }
  if (!data || data.version !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 1 ||
      !Array.isArray(data.questions) || data.questions.join('|') !== dive.questions.map(q => q.id).join('|') ||
      !Number.isInteger(data.round) || data.round < 0 || data.round >= dive.questions.length ||
      !Number.isFinite(data.previewEnd) || !Number.isFinite(data.deadline)) return null;
  const early = ['preview', 'guess'].includes(data.phase);
  if (!early && !['descent', 'reveal', 'done'].includes(data.phase)) return null;
  if (!Array.isArray(data.results) || data.results.length !== data.round + (early ? 0 : 1) ||
      (data.phase === 'done' && data.results.length !== dive.questions.length)) return null;
  const rankingVersion = data.rankingVersion ?? 1;
  if (rankingVersion !== 1 && rankingVersion !== RANKING_VERSION) return null;
  const valid = data.results.every((result, i) => {
    if (!result || !Number.isInteger(result.tier) || !TIERS[result.tier]) return false;
    if (result.tier === 0) return result.answer === null;
    const { answers, legacyAnswers = [] } = rankedQuestion({ dive, rankingVersion }, i);
    return answers.some(answer => answer.name === result.answer &&
      (answer.tier === result.tier || (rankingVersion === RANKING_VERSION && answer.priorPublishedTiers?.includes(result.tier)))) ||
      legacyAnswers.some(answer => answer.name === result.answer &&
        (rankingVersion === 1 ? answer.previousTier ?? answer.tier : answer.tier) === result.tier);
  });
  if (!valid) return null;
  const input = typeof data.input === 'string' ? data.input.slice(0, 100) : '';
  const suggestion = data.phase === 'guess' && input &&
    dive.questions[data.round].answers.some(answer => answer.name === data.suggestion) ? data.suggestion : null;
  const statsAttempt = typeof data.statsAttempt === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.statsAttempt) ? data.statsAttempt : null;
  return {
    dive, rankingVersion, phase: data.phase, round: data.round, results: data.results,
    previewEnd: data.previewEnd, deadline: data.deadline, input, suggestion, statsAttempt,
    revision: data.revision, generationReceipt: data.generationReceipt
  };
}

export function bestCompletedDive(dive) {
  const current = restore(dive);
  const previous = restore(previousDive(dive));
  if (current?.phase !== 'done') return previous?.phase === 'done' ? previous : null;
  if (previous?.phase === 'done' && score(previous.results) > score(current.results)) return previous;
  return current;
}

export function save(state) {
  const { dive, rankingVersion, phase, round, results, previewEnd, deadline, input, suggestion, statsAttempt, generationReceipt } = state;
  const key = progressKey(dive.id);
  const previous = restore(dive);
  if ((previous?.revision ?? 0) > (state.revision ?? 0)) return false;
  state.revision = (state.revision ?? 0) + 1;
  const generated = dive.infinite && phase !== 'done' ? dive.questions.filter(q => q.id.startsWith('generated-')) : [];
  write(key, { version: 1, rankingVersion, revision: state.revision, phase, round, results, previewEnd, deadline, input, suggestion, statsAttempt,
    questions: dive.questions.map(q => q.id), generationReceipt, generated: generated.length ? generated : undefined });
  if (phase !== 'done') write(activeKey, dive.id);
  else if (read(activeKey) === dive.id) write(activeKey, null);
  return true;
}

export function discardProgress(dive) {
  const key = progressKey(dive.id);
  if (read(key)?.phase === 'done') return;
  try { localStorage.removeItem(namespace + key); }
  catch {}
  if (read(activeKey) === dive.id) write(activeKey, null);
}

export function getPreferences() {
  const data = read('preferences', {});
  return { sound: typeof data.sound === 'boolean' ? data.sound : true,
    motion: typeof data.motion === 'boolean' ? data.motion : undefined };
}

export function personalStats(resultsByDate, referenceDay) {
  let previous;
  let currentRun = 0;
  let longest = 0;
  let best = 0;
  let sum = 0;
  let legendary = 0;
  const all = [...resultsByDate].sort((a, b) => a.date.localeCompare(b.date, 'en'));
  for (const { date, results } of all) {
    const points = score(results);
    sum += points;
    best = Math.max(best, points);
    legendary += results.filter(r => r.tier === 5).length;
    currentRun = previous && offsetDate(previous, 1) === date ? currentRun + 1 : 1;
    longest = Math.max(longest, currentRun);
    previous = date;
  }
  const streak = previous && (previous === referenceDay || offsetDate(previous, 1) === referenceDay) ? currentRun : 0;
  return { count: all.length, best, average: all.length ? Math.round(sum / all.length) : 0, streak, longest, legendary };
}
