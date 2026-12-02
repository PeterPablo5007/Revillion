import { fixture } from '../data/fixtures.js';
import { advance, GUESS_MS, newDive, reveal, score, submit, tick, TIERS } from './game.js';
import { icon } from './icons.js';

const screen = document.querySelector('#screen');
const options = document.querySelector('#options');
const muteButton = document.querySelector('#mute');
const soundPref = document.querySelector('#sound-pref');
const motionPref = document.querySelector('#motion-pref');
const settingsButton = document.querySelector('#settings');
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let state = null;
let timer = 0;
let prefs = read('preferences', { sound: true });
let returning = false;

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('revillion:' + key)) ?? fallback; }
  catch { return fallback; }
}

function write(key, value) {
  try { localStorage.setItem('revillion:' + key, JSON.stringify(value)); }
  catch {}
}

function reduced() {
  return prefs.motion ?? motionQuery.matches;
}

function escape(value) {
  const element = document.createElement('span');
  element.textContent = value;
  return element.innerHTML;
}

function displayDive(dive) {
  return 'DIVE #' + String(dive.number).padStart(3, '0');
}

function meters(points) {
  return (points * 10).toLocaleString('en-US') + ' m';
}

function preferences() {
  const label = prefs.sound ? 'Mute sound' : 'Unmute sound';
  muteButton.innerHTML = icon(prefs.sound ? 'sound' : 'muted');
  muteButton.setAttribute('aria-label', label);
  muteButton.title = label;
  soundPref.checked = prefs.sound;
  motionPref.checked = reduced();
  document.documentElement.classList.toggle('reduce-motion', reduced());
}

function updatePrefs(patch) {
  prefs = { ...prefs, ...patch };
  write('preferences', prefs);
  preferences();
}

settingsButton.innerHTML = icon('settings');
settingsButton.addEventListener('click', () => options.showModal());
muteButton.addEventListener('click', () => updatePrefs({ sound: !prefs.sound }));
soundPref.addEventListener('change', () => updatePrefs({ sound: soundPref.checked }));
motionPref.addEventListener('change', () => updatePrefs({ motion: motionPref.checked }));
motionQuery.addEventListener('change', preferences);
document.querySelector('#brand').addEventListener('click', () => {
  returning = !!state && state.phase !== 'done';
  if (returning) return;
  home();
});

function home() {
  document.body.dataset.view = 'home';
  screen.innerHTML = `
    <section class="launch" aria-labelledby="title">
      <div class="eyebrow season-label"><i></i> SEASON ONE <i></i></div>
      <h1 id="title">REVILLION<span>.</span></h1>
      <p class="tagline">How deep does your Revere knowledge go?</p>
      <div class="dive-meta"><span>${displayDive(fixture)}</span><span class="separator"></span><span>Development preview</span></div>
      <button class="primary play" id="play"><span>Start Dive</span>${icon('down')}</button>
      <span class="launch-timing"><span class="pulse"></span> Season launch pending</span>
    </section>
    <section class="how" aria-label="How to play">
      <div><span class="how-icon">${icon('timer')}</span><p><strong>7 timed rounds</strong><small>25 seconds to find a valid answer.</small></p></div>
      <div><span class="how-icon">${icon('spark')}</span><p><strong>Typos welcome</strong><small>Try another guess while time remains.</small></p></div>
      <div><span class="how-icon">${icon('depth')}</span><p><strong>Rare goes deeper</strong><small>Less common answers score more.</small></p></div>
    </section>`;
  document.querySelector('#play').addEventListener('click', () => {
    state = newDive(fixture);
    renderRound();
  });
}

function roundsMarkup() {
  return state.dive.questions.map((_, i) => {
    const result = state.results[i];
    const known = i < state.round || i === state.round && state.phase === 'reveal';
    const className = i === state.round ? 'current' : i < state.round ? 'filled' : '';
    return '<i class="' + className + '"' + (known && result ? ' style="--round:' + TIERS[result.tier].color + '"' : '') + '></i>';
  }).join('');
}

function totals(points) {
  return `<div class="totals" aria-label="Total score and depth"><div><span>Score</span><strong>${points}<small> / 700</small></strong></div><div><span>Depth</span><strong>${meters(points)}</strong></div></div>`;
}

function gameHeader(points) {
  return `<div class="game-head"><div><p class="eyebrow">${displayDive(state.dive)} <span>·</span> ROUND ${state.round + 1} / 7</p><div class="rounds" aria-label="Round ${state.round + 1} of 7">${roundsMarkup()}</div></div>${totals(points)}</div>`;
}

function renderRound() {
  clearInterval(timer);
  document.body.dataset.view = 'game';
  const question = state.dive.questions[state.round];
  screen.innerHTML = `
    <section class="game-shell">
      ${gameHeader(score(state.results))}
      <div class="round-panel">
        <div class="eyebrow question-category"><i></i> ${escape(question.category)}</div>
        <h1>${escape(question.prompt)}</h1>
        <div class="timer" id="timer" role="timer"><span id="timer-label"></span><b id="seconds"></b><div class="timer-track"><i id="timer-bar"></i></div></div>
        <form id="guess-form" class="guess-form" autocomplete="off">
          <label class="sr" for="answer">Your answer</label>
          <input id="answer" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" placeholder="Type your answer" value="" disabled>
          <button type="submit" class="primary" id="dive" disabled>DIVE ${icon('down')}</button>
        </form>
        <p class="round-hint" id="round-hint" aria-live="polite">Read the question. The timer starts shortly.</p>
      </div>
    </section>`;
  const input = document.querySelector('#answer');
  input.value = state.input;
  input.addEventListener('input', () => { state.input = input.value; });
  document.querySelector('#guess-form').addEventListener('submit', event => {
    event.preventDefault();
    const result = submit(state, input.value, Date.now());
    if (result === 'accepted') return descent();
    if (result === 'invalid') {
      input.value = '';
      input.classList.remove('invalid');
      void input.offsetWidth;
      input.classList.add('invalid');
      document.querySelector('#round-hint').textContent = 'Answer not recognized. Try again.';
      input.focus({ preventScroll: true });
    }
  });
  updateTimer();
  if (state.phase === 'preview' || state.phase === 'guess') timer = setInterval(updateTimer, 50);
}

function updateTimer() {
  const now = Date.now();
  const previous = state.phase;
  if (tick(state, now) === 'accepted') return descent();
  const guessing = state.phase === 'guess';
  const remaining = Math.max(0, (guessing ? state.deadline : state.previewEnd) - now);
  const input = document.querySelector('#answer');
  if (guessing && input.disabled) {
    input.disabled = false;
    document.querySelector('#dive').disabled = false;
    document.querySelector('#round-hint').textContent = 'Unlimited guesses. The first accepted answer counts.';
    if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  }
  if (previous !== state.phase) document.querySelector('#timer').classList.add('live');
  document.querySelector('#timer-label').textContent = guessing ? 'TIME LEFT' : 'GET READY';
  document.querySelector('#seconds').textContent = String(Math.ceil(remaining / 1000)).padStart(2, '0');
  document.querySelector('#timer-bar').style.transform = 'scaleX(' + remaining / (guessing ? GUESS_MS : 2000) + ')';
  document.querySelector('#timer').classList.toggle('urgent', guessing && remaining < 6000);
}

function descent() {
  clearInterval(timer);
  const result = state.results.at(-1);
  const total = score(state.results.slice(0, -1));
  const tier = TIERS[result.tier];
  screen.innerHTML = `<section class="game-shell">${gameHeader(total)}
    <div class="descent-panel">
      <div class="eyebrow"><i></i> ${result.answer ? 'ANSWER LOCKED' : 'TIME EXPIRED'}</div>
      <h1>${result.answer ? escape(result.answer) : 'No answer accepted'}</h1>
      <div class="descent-meter" aria-hidden="true"><i></i></div>
      <p class="round-hint">Measuring depth…</p>
    </div></section>`;
  setTimeout(() => {
    reveal(state);
    renderReveal();
  }, reduced() ? 200 : tier.time);
}

function renderReveal() {
  const result = state.results.at(-1);
  const tier = TIERS[result.tier];
  screen.innerHTML = `<section class="game-shell">${gameHeader(score(state.results))}
    <div class="reveal-panel" style="--tier:${tier.color}">
      <div class="eyebrow"><i></i> ${result.answer ? escape(result.answer) : 'TIME EXPIRED'}</div>
      <div class="rarity-emblem">${icon(result.tier ? 'spark' : 'depth')}</div>
      <h1>${tier.name}</h1>
      <p class="award">+${tier.points} points <span>·</span> +${meters(tier.points)}</p>
      <button class="primary" id="next">${state.round < 6 ? 'Continue' : 'View results'} ${icon('down')}</button>
    </div></section>`;
  document.querySelector('#next').addEventListener('click', () => {
    if (!advance(state)) return;
    if (state.phase === 'done') results();
    else renderRound();
  });
  if (matchMedia('(pointer: fine)').matches) document.querySelector('#next').focus({ preventScroll: true });
}

function results() {
  document.body.dataset.view = 'results';
  const points = score(state.results);
  screen.innerHTML = `<section class="results" aria-labelledby="result-title">
    <div class="eyebrow">${displayDive(state.dive)} <span>·</span> DEVELOPMENT PREVIEW</div>
    <h1 id="result-title">Dive complete</h1>
    <div class="final-totals">${totals(points)}</div>
    <ol class="round-results">${state.results.map((r, i) => `<li style="--tier:${TIERS[r.tier].color}"><span class="result-number">${String(i + 1).padStart(2, '0')}</span><i></i><div><strong>${escape(r.answer ?? 'Unanswered')}</strong><small>${TIERS[r.tier].name}</small></div><b>+${TIERS[r.tier].points}</b></li>`).join('')}</ol>
    <div class="result-actions"><button id="copy" class="primary">${icon('copy')} Copy results</button><button id="again" class="secondary">Back to surface</button></div>
    <p id="copy-status" class="round-hint" aria-live="polite"></p>
  </section>`;
  document.querySelector('#again').addEventListener('click', home);
  document.querySelector('#copy').addEventListener('click', async () => {
    const message = `REVILLION — ${displayDive(state.dive)} (PREVIEW)\n${state.results.map(r => TIERS[r.tier].emoji).join(' ')}\nScore: ${points}/700\nDepth: ${meters(points)}`;
    try {
      await navigator.clipboard.writeText(message);
      document.querySelector('#copy-status').textContent = 'Results copied.';
    } catch {
      const field = document.createElement('textarea');
      field.value = message;
      document.querySelector('.results').append(field);
      field.select();
      if (document.execCommand('copy')) {
        field.remove();
        document.querySelector('#copy-status').textContent = 'Results copied.';
      } else document.querySelector('#copy-status').textContent = 'Select and copy the results below.';
    }
  });
}

preferences();
home();
