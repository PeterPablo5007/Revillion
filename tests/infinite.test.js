import test from 'node:test';
import assert from 'node:assert/strict';
import { diveBank, previewBank } from '../data/bank.js';
import { infiniteBank } from '../data/infinite-bank.js';
import { availableInfiniteQuestions, nextInfiniteDive, restoreInfiniteDive } from '../src/infinite.js';
import { newDive } from '../src/game.js';
import { normalize } from '../src/match.js';
import { save } from '../src/storage.js';

test('the Infinite queue has sourced questions independent of the daily and preview banks', () => {
  const questions = [...infiniteBank, ...diveBank.flat(), ...previewBank];
  const dailyAndPreviewPrompts = new Set(questions.slice(infiniteBank.length).map(q => normalize(q.prompt)));
  const dailyAndPreviewAnswers = new Set(questions.slice(infiniteBank.length)
    .map(q => q.answers.map(a => normalize(a.name)).sort().join('|')));
  for (const question of infiniteBank) {
    const prompt = normalize(question.prompt);
    const answers = question.answers.map(a => normalize(a.name)).sort().join('|');
    assert.ok(!dailyAndPreviewPrompts.has(prompt), question.prompt);
    assert.ok(!dailyAndPreviewAnswers.has(answers), question.prompt);
    assert.ok(question.answers.length >= 6);
    assert.equal(question.answers.filter(a => a.tier === 5).length, 1);
    assert.ok(question.references.some(source => source.url.startsWith('https://')));
    dailyAndPreviewPrompts.add(prompt);
    dailyAndPreviewAnswers.add(answers);
  }
  assert.ok(infiniteBank.slice(0, 7).some(q => q.references.some(ref => ref.url.includes('reverelantern.com'))));
  const available = datestr => new Set(availableInfiniteQuestions(datestr).map(q => q.id));
  assert.ok(diveBank[2].every(q => !available('2026-12-04').has(q.id)));
  assert.ok(diveBank[2].every(q => available('2026-12-05').has(q.id)));
  assert.ok(diveBank.slice(3).flat().every(q => !available('2026-12-04').has(q.id)));
});

test('Infinite Mode resumes its active set and queues fresh groups of seven across a bank rollover', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  try {
    const date = '2026-12-04';
    const starters = nextInfiniteDive(date).dive;
    assert.deepEqual(starters.questions, infiniteBank.slice(0, 7));
    const started = newDive(starters, 10);
    assert.ok(save(started));
    assert.equal(nextInfiniteDive(date).deadline, started.deadline);

    const signatures = new Set();
    const seen = new Set();
    const size = availableInfiniteQuestions(date).length;
    for (let i = 1; i <= Math.ceil(size / 7) * 2; i++) {
      const { dive } = nextInfiniteDive(date);
      const ids = dive.questions.map(q => q.id);
      assert.equal(dive.number, i);
      assert.equal(new Set(ids).size, 7);
      assert.equal(new Set(dive.questions.map(q => q.answers.find(a => a.tier === 5).name)).size, 7);
      if (i <= Math.floor(size / 7) - 2) assert.ok(ids.every(id => !seen.has(id)));
      for (const id of ids) seen.add(id);
      const signature = [...ids].sort().join('|');
      assert.ok(!signatures.has(signature));
      signatures.add(signature);
      const completed = newDive(dive, i);
      completed.phase = 'done';
      completed.round = 6;
      completed.results = Array.from({ length: 7 }, () => ({ answer: null, tier: 0 }));
      completed.revision = restoreInfiniteDive(dive.id)?.revision;
      assert.ok(save(completed));
    }
    assert.equal(seen.size, size);
  } finally {
    delete globalThis.localStorage;
  }
});
