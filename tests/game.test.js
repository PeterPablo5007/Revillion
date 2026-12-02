import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from '../data/fixtures.js';
import { previewBank } from '../data/bank.js';
import { matchAnswer } from '../src/match.js';
import { advance, newDive, reveal, score, submit, tick, rankAnswers } from '../src/game.js';

test('generous autocorrect stays inside the current answer bank', () => {
  for (const [round, input, correct] of [
    [0, 'gymanstics', 'Gymnastics'], [0, 'gym', 'Gymnastics'],
    [0, 'wres', 'Wrestling'], [0, 'bask', 'Basketball'], [0, 'bsk', 'Basketball'],
    [1, 'AP chem', 'AP Chemistry'], [2, 'NHS', 'National Honor Society'],
    [2, 'nat hon', 'National Honor Society'], [2, 'mu al', 'Mu Alpha Theta'],
    [2, 'bakin', 'Baking Club'], [3, 'Dr. Rivrea', 'Alex Rivera'],
    [3, 'Mrs. Rivera', 'Lena Rivera'], [4, 'richfeild', 'Richfield']
  ]) assert.equal(matchAnswer(input, fixture.questions[round].answers)?.name, correct, input);
  for (const input of ['qzx', '!!!', 'gy', 'volcanology', 'chess club']) {
    assert.equal(matchAnswer(input, fixture.questions[0].answers), null, input);
  }
  assert.equal(matchAnswer('Car', [{ name: 'Carson', aliases: ['Car'] }, { name: 'Car' }]).name, 'Car');
  assert.equal(matchAnswer('Har', [{ name: 'Harold' }, { name: 'Harper' }]).name, 'Harold');
});

test('preview answers tolerate phonetic spelling, reordered words and abbreviated phrases', () => {
  for (const [round, input, correct] of [
    [0, 'swmng', 'Swimming'],
    [0, 'maybe its wrstlg', 'Wrestling'],
    [1, 'honrs algebra 2', 'Honors Algebra II'],
    [2, 'counsil studnt', 'Student Council'],
    [2, 'stud counsl', 'Student Council'],
    [2, 'rsv', 'Revere Student Voices'],
    [5, 'middle revere', 'Revere Middle School'],
    [5, 'R.H.S.', 'Revere High School'],
    [6, 'marshl jon', 'John Marshall']
  ]) assert.equal(matchAnswer(input, previewBank[round].answers)?.name, correct, input);
  assert.equal(matchAnswer('vlybl', [{ name: 'Volleyball' }])?.name, 'Volleyball');
  assert.equal(matchAnswer('Maybe Tomorrow', [{ name: 'Maybe Tomorrow' }, { name: 'Tomorrow' }])?.name, 'Maybe Tomorrow');
  for (const [round, input] of [[0, 'football'], [2, 'club'], [5, 'school'], [6, 'jgffd'], [6, 'aaaaa']]) {
    assert.equal(matchAnswer(input, previewBank[round].answers), null, input);
  }
});

test('seven rounds preserve deadlines and lock the first answer, including timeout input', () => {
  const state = newDive(fixture, 500);
  assert.equal(state.previewEnd, 2500);
  assert.equal(state.deadline, 27500);
  assert.equal(submit(state, 'Basketball', 600), 'locked');
  tick(state, 2499);
  assert.equal(state.phase, 'preview');
  tick(state, 2500);
  for (let i = 0; i < 30; i++) assert.equal(submit(state, 'qxzzz', 2501 + i), 'invalid');
  assert.equal(state.deadline, 27500);
  state.input = 'Gymnastics';
  assert.equal(tick(state, 27500), 'accepted');
  assert.equal(submit(state, 'basketball', 27501), 'locked');
  assert.equal(advance(state), false);
  const results = [5];
  for (let r = 1; r < 7; r++) {
    reveal(state);
    assert.equal(advance(state, 28000 * r), true);
    tick(state, state.previewEnd);
    if (r === 1) {
      tick(state, state.deadline);
      results.push(0);
    } else {
      const answer = state.dive.questions[r].answers.at(-1);
      submit(state, answer.name, state.previewEnd + 1);
      results.push(answer.tier);
    }
  }
  reveal(state);
  advance(state);
  assert.equal(state.phase, 'done');
  assert.equal(state.results.length, 7);
  assert.deepEqual(state.results.map(r => r.tier), results);
  assert.equal(score(state.results), 600);
  assert.equal(score(new Array(7).fill({ tier: 5 })) * 10, 7000);
});

test('only exact names lock on the first press and an unconfirmed suggestion expires', () => {
  const state = newDive(fixture, 0);
  tick(state, state.previewEnd);
  assert.equal(submit(state, 'gym', state.previewEnd + 1), 'confirm');
  assert.equal(state.suggestion, 'Gymnastics');
  assert.equal(state.input, 'gym');
  assert.deepEqual(state.results, []);
  assert.equal(submit(state, 'gymn', state.previewEnd + 2), 'confirm');
  assert.equal(submit(state, 'gymn', state.previewEnd + 3), 'accepted');
  assert.deepEqual(state.results, [{ answer: 'Gymnastics', tier: 5 }]);
  assert.equal(state.suggestion, null);

  const exact = newDive(fixture, 0);
  tick(exact, exact.previewEnd);
  assert.equal(submit(exact, '  BASKETBALL! ', exact.previewEnd + 1), 'accepted');

  const expired = newDive(fixture, 0);
  tick(expired, expired.previewEnd);
  assert.equal(submit(expired, 'bsk', expired.previewEnd + 1), 'confirm');
  assert.equal(tick(expired, expired.deadline), 'accepted');
  assert.deepEqual(expired.results, [{ answer: null, tier: 0 }]);
});

test('rarity distributions use accepted answers, including a legendary answer', () => {
  for (const [size, expected] of [[5, [1, 1, 1, 1, 1]], [100, [3, 7, 15, 74, 1]], [1000, [25, 75, 150, 749, 1]]]) {
    const ranked = rankAnswers(Array.from({ length: size }, (_, i) => ({ name: String(i) })));
    assert.deepEqual([1, 2, 3, 4, 5].map(t => ranked.filter(a => a.tier === t).length), expected);
  }
});
