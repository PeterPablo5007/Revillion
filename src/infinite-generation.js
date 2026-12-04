import { seasonConfig } from '../season.config.js';
import { canAskInInfinite, infiniteSetKey, nextInfiniteDive, registerGeneratedQuestions, resolveInfiniteDive, restoreInfiniteDive } from './infinite.js';
import { progressKey, read, write } from './storage.js';

const cursorKey = 'infinite-generation-reported';
const playerKey = 'infinite-generation-player';
const latestKey = 'infinite-generation-latest';
const endpoint = seasonConfig.infiniteQuestionsUrl;
let pending;
let fetchedThrough = 0;
let loading;
registerGeneratedQuestions(read(latestKey), true);

function activePlayer() {
  const existing = read(playerKey);
  if (existing) return existing;
  const player = globalThis.crypto?.randomUUID?.();
  if (player) write(playerKey, player);
  return player;
}

export async function openReservedInfiniteDive() {
  const offset = Math.floor(Math.random() * 1000000) + 1;
  const first = nextInfiniteDive(offset);
  if (first?.phase) return first;
  if (!endpoint || !['http:', 'https:'].includes(globalThis.location?.protocol)) return null;
  const player = activePlayer();
  if (!player) return null;

  const collisions = [];
  try {
    for (let retry = 0; retry < 8; retry++) {
      const candidate = retry === 0 ? first : nextInfiniteDive(offset + retry * 101, collisions);
      if (!candidate || candidate.phase) return candidate;
      const { number, questions } = candidate.dive;
      const ids = questions.map(q => q.id);
      const response = await fetch(new URL('./infinite-dive', endpoint), {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000), body: JSON.stringify({ player, number, questions: ids })
      });
      if (response.status === 409) {
        collisions.push(infiniteSetKey(ids));
        continue;
      }
      if (!response.ok) return null;
      const claim = await response.json();
      if (!Array.isArray(claim.questions) || new Set(claim.questions).size !== 7) return null;
      registerGeneratedQuestions(claim.generated);
      const restored = restoreInfiniteDive(candidate.dive.id);
      const dive = resolveInfiniteDive(number, claim.questions);
      return restored ?? (dive?.questions.every(canAskInInfinite) ? { dive } : null);
    }
  } catch {}
  return null;
}

export function generationReceipt() {
  return endpoint && ['http:', 'https:'].includes(globalThis.location?.protocol) ? globalThis.crypto?.randomUUID?.() : undefined;
}

async function fetchBank() {
  try {
    for (;;) {
      const url = new URL(endpoint);
      url.searchParams.set('after', String(fetchedThrough));
      const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(5000) });
      if (!response.ok) return;
      const { batches } = await response.json();
      if (!Array.isArray(batches) || !batches.length) return;
      for (const batch of batches) {
        if (!Number.isSafeInteger(batch?.number) || batch.number <= fetchedThrough || !registerGeneratedQuestions(batch.questions)) return;
        fetchedThrough = batch.number;
      }
      if (batches.length < 6) return;
    }
  } catch {}
}

export function loadGeneratedQuestions() {
  if (!endpoint || !['http:', 'https:'].includes(globalThis.location?.protocol)) return;
  if (!loading) loading = fetchBank().finally(() => { loading = undefined; });
  return loading;
}

async function reportCompletedDives() {
  const cursor = read(cursorKey, 0);
  let number = Number.isSafeInteger(cursor) && cursor >= 0 ? cursor + 1 : 1;
  let status;
  for (; ; number++) {
    const saved = read(progressKey('infinite-' + number));
    if (saved?.phase !== 'done') return status;
    if (saved.generationReceipt) {
      const player = activePlayer();
      if (!player) return 'retry';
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
