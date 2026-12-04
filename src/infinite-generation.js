import { seasonConfig } from '../season.config.js';
import { registerGeneratedQuestions } from './infinite.js';
import { progressKey, read, write } from './storage.js';

const cursorKey = 'infinite-generation-reported';
const playerKey = 'infinite-generation-player';
const latestKey = 'infinite-generation-latest';
const endpoint = seasonConfig.infiniteQuestionsUrl;
let pending;
registerGeneratedQuestions(read(latestKey), true);

export function generationReceipt() {
  return endpoint && ['http:', 'https:'].includes(globalThis.location?.protocol) ? globalThis.crypto?.randomUUID?.() : undefined;
}

export async function loadGeneratedQuestions() {
  if (!endpoint || !['http:', 'https:'].includes(globalThis.location?.protocol)) return;
  try {
    const response = await fetch(endpoint, { credentials: 'omit', signal: AbortSignal.timeout(5000) });
    if (!response.ok) return;
    const { batches } = await response.json();
    if (Array.isArray(batches)) for (const batch of batches) registerGeneratedQuestions(batch?.questions);
  } catch {}
}

async function reportCompletedDives() {
  const cursor = read(cursorKey, 0);
  let number = Number.isSafeInteger(cursor) && cursor >= 0 ? cursor + 1 : 1;
  let status;
  for (; ; number++) {
    const saved = read(progressKey('infinite-' + number));
    if (saved?.phase !== 'done') return status;
    if (saved.generationReceipt) {
      const player = read(playerKey) ?? globalThis.crypto.randomUUID();
      write(playerKey, player);
      try {
        const response = await fetch(endpoint, {
          method: 'POST', credentials: 'omit', keepalive: true, signal: AbortSignal.timeout(6000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ player, attempt: saved.generationReceipt, questions: saved.questions })
        });
        if (!response.ok) return 'retry';
        const { batch, status: result } = await response.json();
        if (result === 'needs-more-sources') return 'needs-more-sources';
        if (batch?.questions?.length !== 7 || !registerGeneratedQuestions(batch.questions, true)) return 'retry';
        write(latestKey, batch.questions);
        status = 'added';
      } catch {
        return 'retry';
      }
    }
    if (read(cursorKey, 0) < number) write(cursorKey, number);
  }
}

export function generateAfterDives() {
  if (!endpoint || !['http:', 'https:'].includes(globalThis.location?.protocol)) return Promise.resolve();
  if (!pending) pending = reportCompletedDives().finally(() => { pending = undefined; });
  return pending;
}
