import { matchAnswer, normalize } from './match.js';

export const PREVIEW_MS = 2000;
export const GUESS_MS = 25000;
export const ROUNDS = 7;
export const RANKING_VERSION = 2;
const exactWords = { keepHonorifics: true };
export const TIERS = [
  { name: 'Unanswered', points: 0, time: 320, color: '#93a9bd', emoji: '⬛' },
  { name: 'Freshman', points: 10, time: 800, color: '#d4e2e9', emoji: '⬜' },
  { name: 'MMT Regular', points: 30, time: 1300, color: '#65b3ff', emoji: '🟦' },
  { name: 'Lantern Insider', points: 60, time: 2000, color: '#c99aff', emoji: '🟪' },
  { name: 'Elite Minuteman', points: 85, time: 2800, color: '#ff667f', emoji: '🟥' },
  { name: 'One in a Revillion', points: 100, time: 4000, color: '#ffda78', emoji: '🟨' }
];

export function rankAnswers(answers) {
  const count = answers.length;
  if (count < 2) throw new Error('A question needs multiple answers.');
  const legendary = Math.max(1, Math.round(count * .001));
  const freshman = Math.max(1, Math.round(count * .025));
  const regular = count >= 3 ? Math.max(1, Math.floor(count * .075 + .499999)) : 0;
  const insider = count >= 4 ? Math.max(1, Math.round(count * .15)) : 0;
  const eliteEnd = count - legendary;
  return answers.map((answer, i) => ({
    ...answer,
    tier: i >= eliteEnd ? 5 : i < freshman ? 1 : i < freshman + regular ? 2 : i < freshman + regular + insider ? 3 : 4
  }));
}

export function newDive(dive, now = Date.now()) {
  if (dive.questions.length !== ROUNDS) throw new Error('A Dive needs seven questions.');
  return {
    dive, rankingVersion: RANKING_VERSION, phase: 'preview', round: 0, results: [], input: '', suggestion: null,
    previewEnd: now + PREVIEW_MS, deadline: now + PREVIEW_MS + GUESS_MS
  };
}

export function rankedQuestion(state, index = state.round) {
  const question = state.dive.questions[index];
  if (state.rankingVersion !== 1) return question;

  const answers = question.answers.map(answer => answer.previousTier === undefined ? answer : { ...answer, tier: answer.previousTier });
  let example = question.example;
  if (example?.tier === 1 && !answers.some(answer => answer.name === example.guess && answer.tier === 1)) {
    const freshman = answers.find(answer => answer.tier === 1);
    example = freshman ? { guess: freshman.name, text: freshman.name, tier: 1 } : undefined;
  }
  return { ...question, answers, example };
}

export function submit(state, value, now) {
  if (state.phase !== 'guess') return 'locked';
  const timedOut = now >= state.deadline;
  const match = matchAnswer(value, rankedQuestion(state).answers);
  const exact = match && normalize(value, exactWords) === normalize(match.name, exactWords);
  const confirmed = match && !timedOut && state.suggestion === match.name && state.input === value;
  const answer = exact || confirmed ? match : null;
  if (!answer && !timedOut) {
    state.input = match ? value : '';
    state.suggestion = match?.name ?? null;
    return match ? 'confirm' : 'invalid';
  }
  state.results.push({ answer: answer?.name ?? null, tier: answer?.tier ?? 0 });
  state.input = '';
  state.suggestion = null;
  state.phase = 'descent';
  return 'accepted';
}

export function tick(state, now) {
  if (state.phase === 'preview' && now >= state.previewEnd) state.phase = 'guess';
  if (state.phase === 'guess' && now >= state.deadline) return submit(state, state.input, now);
  return null;
}

export function reveal(state) {
  if (state.phase === 'descent') state.phase = 'reveal';
}

export function advance(state, now = Date.now()) {
  if (state.phase !== 'reveal') return false;
  if (state.round === ROUNDS - 1) {
    state.phase = 'done';
  } else {
    state.round++;
    state.phase = 'preview';
    state.previewEnd = now + PREVIEW_MS;
    state.deadline = state.previewEnd + GUESS_MS;
  }
  return true;
}

export function score(results) {
  return results.reduce((total, result) => total + TIERS[result.tier].points, 0);
}
