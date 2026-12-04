import { diveBank, originalReplayBank, previewBank, priorPreviewBank, priorScopeDives } from '../data/bank.js';
import { seasonConfig } from '../season.config.js';

const DAY_MS = 86400000;
const formatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: seasonConfig.timeZone
});
const midnightCache = new Map();

export function easternDate(now = Date.now()) {
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({type, value}) => [type, value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

function epoch(date) {
  return Date.parse(date + 'T00:00:00Z');
}

export function offsetDate(date, days) {
  return new Date(epoch(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function midnight(date) {
  if (midnightCache.has(date)) return midnightCache.get(date);
  let before = epoch(date) - DAY_MS;
  let after = before + DAY_MS * 2;
  while (after - before > 1000) {
    const middle = Math.floor((before + after) / 2000) * 1000;
    if (easternDate(middle) < date) before = middle;
    else after = middle;
  }
  midnightCache.set(date, after);
  return after;
}

export function nextMidnight(now = Date.now()) {
  return midnight(offsetDate(easternDate(now), 1));
}

export const preview = { id: 'verified-preview-1', number: 1, preview: true, questions: previewBank, priorQuestions: priorPreviewBank };

export function dailyDive(date, config = seasonConfig, bank = diveBank) {
  if (!config.launchDate || bank.length !== config.days) return null;
  const index = (epoch(date) - epoch(config.launchDate)) / DAY_MS;
  if (!Number.isInteger(index) || index < 0 || index >= config.days) return null;
  const replay = date === config.replayDate;
  return { id: 's1-' + date + (replay ? '-replay' : ''), number: index + 1, date, questions: bank[index], replay,
    priorQuestions: bank === diveBank ? priorScopeDives[date] : undefined };
}

export function previousDive(dive) {
  return dive?.replay ? { ...dive, id: 's1-' + dive.date, questions: originalReplayBank, priorQuestions: undefined, replay: false } : null;
}

export function seasonStatus(now = Date.now(), config = seasonConfig, bank = diveBank) {
  const today = easternDate(now);
  const dive = dailyDive(today, config, bank);
  if (dive) return { kind: 'active', today, dive, next: nextMidnight(now) };
  if (config.launchDate && bank.length === config.days && today >= offsetDate(config.launchDate, config.days)) {
    return { kind: 'ended', today };
  }
  return {
    kind: 'preview', today, dive: preview,
    next: config.launchDate && bank.length === config.days ? midnight(config.launchDate) : null
  };
}

export function activeWindow(now = Date.now(), config = seasonConfig, bank = diveBank) {
  const status = seasonStatus(now, config, bank);
  if (status.kind !== 'active') return [];
  return Array.from({ length: 7 }, (_, i) => dailyDive(offsetDate(status.today, i), config, bank)).filter(Boolean);
}
