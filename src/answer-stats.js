import { seasonConfig } from '../season.config.js';
import { previousDive } from './schedule.js';
import { restore } from './storage.js';

export function answerStatsEnabled(dive) {
  return !dive.preview && !dive.infinite && !!seasonConfig.answerStatsUrl &&
    typeof globalThis.crypto?.randomUUID === 'function' &&
    ['http:', 'https:'].includes(globalThis.location?.protocol) &&
    !restore(previousDive(dive));
}

export async function reportAnswerStats(state, endpoint = seasonConfig.answerStatsUrl) {
  if (!endpoint || state.dive.preview || state.dive.infinite || state.phase !== 'done' || !state.statsAttempt ||
      restore(previousDive(state.dive))) return null;

  const answers = state.results.map(result => result.answer);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: state.dive.date, attempt: state.statsAttempt, answers,
        questionIds: state.dive.questions.map(question => question.id) }),
      credentials: 'omit',
      keepalive: true
    });
    if (!response.ok) return null;

    const { otherDives, chosenByOthers } = await response.json();
    if (!Number.isSafeInteger(otherDives) || otherDives < 0 ||
        !Array.isArray(chosenByOthers) || chosenByOthers.length !== answers.length) return null;
    const valid = chosenByOthers.every((count, i) => answers[i] === null
      ? count === null
      : Number.isSafeInteger(count) && count >= 0 && count <= otherDives);
    return valid ? { otherDives, chosenByOthers } : null;
  } catch {
    return null;
  }
}

export function answerCountText(count, otherDives) {
  if (!otherDives) return '0 other picks so far';
  return `Picked in ${count.toLocaleString('en-US')} of ${otherDives.toLocaleString('en-US')} other ${otherDives === 1 ? 'Dive' : 'Dives'}`;
}
