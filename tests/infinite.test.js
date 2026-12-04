import test from 'node:test';
import assert from 'node:assert/strict';
import { diveBank, previewBank } from '../data/bank.js';
import { infiniteBank } from '../data/infinite-bank.js';
import { infiniteOpeningQuestions } from '../data/infinite-opening.js';
import { canAskInInfinite, nextInfiniteDive, restoreInfiniteDive } from '../src/infinite.js';
import { newDive } from '../src/game.js';
import { normalize } from '../src/match.js';
import { save } from '../src/storage.js';

test('the Infinite queue has sourced questions independent of the daily and preview banks', () => {
  const questions = [...diveBank.flat(), ...previewBank];
  const dailyAndPreviewPrompts = new Set(questions.map(q => normalize(q.prompt)));
  const dailyAndPreviewAnswers = new Set(questions
    .map(q => q.answers.map(a => normalize(a.name)).sort().join('|')));
  for (const question of [...infiniteBank, ...infiniteOpeningQuestions]) {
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
  const dailyAndPreviewIds = new Set([...diveBank.flat(), ...previewBank].map(q => q.id));
  assert.ok(infiniteBank.every(q => !dailyAndPreviewIds.has(q.id)));
});

test('Infinite Mode offers different opening sets and keeps each saved set and the short-question limit', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  try {
    const first = nextInfiniteDive(17).dive;
    const second = nextInfiniteDive(31).dive;
    assert.notDeepEqual(first.questions.map(q => q.id).sort(), second.questions.map(q => q.id).sort());
    assert.ok(first.questions.every(q => infiniteOpeningQuestions.includes(q)));
    const starters = first;
    const started = newDive(starters, 10);
    assert.ok(save(started));
    assert.equal(nextInfiniteDive().deadline, started.deadline);

    const signatures = new Set();
    const seen = new Set();
    const all = [...infiniteOpeningQuestions, ...infiniteBank];
    const dedicated = new Set(all.map(q => q.id));
    for (let i = 1; i <= 30; i++) {
      const { dive } = nextInfiniteDive();
      const ids = dive.questions.map(q => q.id);
      assert.equal(dive.number, i);
      assert.equal(new Set(ids).size, 7);
      assert.ok(ids.every(id => dedicated.has(id)));
      assert.ok(dive.questions.every(canAskInInfinite));
      assert.equal(new Set(dive.questions.map(q => q.answers.find(a => a.tier === 5).name)).size, 7);
      assert.ok(dive.questions.filter(q => q.answers.length < 25).length <= 1);
      if (i <= 7) assert.ok(ids.every(id => !seen.has(id)));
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
    assert.ok(seen.size > 80);
  } finally {
    delete globalThis.localStorage;
  }
});
