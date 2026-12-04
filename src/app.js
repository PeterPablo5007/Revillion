import { advance, GUESS_MS, newDive, rankedQuestion, reveal, score, submit, tick, TIERS } from './game.js';
import { icon } from './icons.js';
import { Ocean } from './ocean.js';
import { Sound } from './sound.js';
import { dailyDive, easternDate, nextMidnight, offsetDate, preview, previousDive, seasonStatus } from './schedule.js';
import { activeKey, bestCompletedDive, discardProgress, getPreferences, personalStats, read, restore, save, write } from './storage.js';
import { answerCountText, answerStatsEnabled, reportAnswerStats } from './answer-stats.js';
import { restoreInfiniteDive } from './infinite.js';
import { generateAfterDives, generationReceipt, loadGeneratedQuestions, openReservedInfiniteDive } from './infinite-generation.js';
import { mayhemInviteCode, openMayhem } from './mayhem.js';
import { seasonConfig } from '../season.config.js';

const screen = document.querySelector('#screen');
const options = document.querySelector('#options');
const muteButton = document.querySelector('#mute');
const soundPref = document.querySelector('#sound-pref');
const motionPref = document.querySelector('#motion-pref');
const settingsButton = document.querySelector('#settings');
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let state = null;
let timer = 0;
let prefs = getPreferences();
let homeKey = null;
let closeMayhem;
const brand = document.querySelector('#brand');
const sound = new Sound(() => prefs.sound);
const ocean = new Ocean(document.querySelector('#ocean'), reduced);

function reduced() {
  return prefs.motion ?? motionQuery.matches;
}

function escape(value) {
  const element = document.createElement('span');
  element.textContent = value;
  return element.innerHTML;
}

function displayDive(dive) {
  return (dive.infinite ? 'INFINITE DIVE #' : 'DIVE #') + String(dive.number).padStart(3, '0');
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
  sound.applyPreference();
  document.documentElement.classList.toggle('reduce-motion', reduced());
}

function updatePrefs(patch) {
  prefs = { ...prefs, ...patch };
  write('preferences', prefs);
  preferences();
}

settingsButton.innerHTML = icon('settings');
settingsButton.addEventListener('click', () => options.showModal());
muteButton.addEventListener('click', () => {
  updatePrefs({ sound: !prefs.sound });
  sound.unlock();
});
soundPref.addEventListener('change', () => {
  updatePrefs({ sound: soundPref.checked });
  sound.unlock();
});
motionPref.addEventListener('change', () => updatePrefs({ motion: motionPref.checked }));
motionQuery.addEventListener('change', preferences);
document.addEventListener('pointerdown', () => sound.unlock(), { once: true });
document.addEventListener('keydown', () => sound.unlock(), { once: true });
brand.addEventListener('click', () => {
  if (document.body.dataset.view === 'game' && state) {
    if (isDailyDive(state.dive)) return;
    discardProgress(state.dive);
  }
  home({ leaveMayhem: true });
});
window.visualViewport?.addEventListener('resize', () => {
  if (document.activeElement?.id === 'answer' && visualViewport.height < innerHeight - 90) {
    document.querySelector('#guess-form')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
}, { passive: true });

function countdownText(target, now) {
  const seconds = Math.max(0, Math.ceil((target - now) / 1000));
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return clock.map(unit => String(unit).padStart(2, '0')).join(':');
}

function currentKey(status) {
  return status.kind + ':' + (status.dive?.id ?? status.today);
}

function launchTiming(status) {
  if (status.next) {
    const label = status.kind === 'active' ? (status.dive.number === seasonConfig.days ? 'Season ends in' : 'Next Dive in') : 'Season starts in';
    return '<span class="launch-timing"><span class="pulse"></span> ' + label +
      ' <b data-countdown="' + status.next + '">' + countdownText(status.next, Date.now()) + '</b></span>';
  }
  return '<span class="launch-timing"><span class="pulse"></span> Season launch date pending</span>';
}

function isDailyDive(dive) {
  return !dive.preview && !dive.infinite;
}

function home({ leaveMayhem = false } = {}) {
  closeMayhem?.({ leave: leaveMayhem });
  closeMayhem = undefined;
  state = null;
  const status = seasonStatus();
  homeKey = currentKey(status);
  clearInterval(timer);
  sound.stopSink();
  brand.disabled = false;
  ocean.setDepth(0);
  if (status.kind === 'ended') return seasonComplete();
  document.body.dataset.view = 'home';
  const { dive } = status;
  const stored = restore(dive);
  const earlier = restore(previousDive(dive));
  const progress = status.kind === 'active' ? 'Day ' + dive.number + ' of ' + seasonConfig.days : 'Development preview';
  const playLabel = stored?.phase === 'done' ? 'View results' : stored ? 'Resume Dive' : 'Start Dive';
  screen.innerHTML = `
    <section class="launch" aria-labelledby="title">
      <div class="eyebrow season-label"><i></i> SEASON ONE <i></i></div>
      <h1 id="title">REVILLION<span>.</span></h1>
      <p class="tagline">How deep does your Revere knowledge go?</p>
      <div class="dive-meta"><span>${displayDive(dive)}</span><span class="separator"></span><span>${progress}</span></div>
      <div class="launch-actions">
        <button class="primary play" id="play"><span>${playLabel}</span>${icon('down')}</button>
        <button class="secondary infinite-play" id="infinite">Infinite Mode</button>
        <button class="secondary mayhem-play" id="play-mayhem">Minuteman Mayhem</button>
      </div>
      ${stored?.phase === 'done' && dive.preview ? '<button class="replay-preview" id="replay">Play again</button>' : ''}
      ${earlier?.phase === 'done' ? '<button class="replay-preview" id="earlier">View earlier results</button>' : ''}
      ${launchTiming(status)}
      ${dive.replay ? '<p class="answer-stats-note">Today’s Dive now uses the updated course rarities.</p>' : ''}
      ${answerStatsEnabled(dive) ? '<p class="answer-stats-note">Finished answers are counted anonymously to tune future rarity.</p>' : ''}
    </section>
    <section class="how" aria-label="How to play">
      <div><span class="how-icon">${icon('timer')}</span><p><strong>7 timed rounds</strong><small>25 seconds to find a valid answer.</small></p></div>
      <div><span class="how-icon">${icon('spark')}</span><p><strong>Typos welcome</strong><small>Confirm close guesses before time runs out.</small></p></div>
      <div><span class="how-icon">${icon('depth')}</span><p><strong>Rare goes deeper</strong><small>Less common answers score more.</small></p></div>
    </section>`;
  function openDive(replay = false) {
    const live = seasonStatus();
    if (currentKey(live) !== homeKey) return home();
    sound.unlock();
    const existing = restore(dive);
    if (existing && !(replay && dive.preview && existing.phase === 'done')) return showState(existing);
    state = newDive(dive);
    state.revision = existing?.revision ?? 0;
    if (answerStatsEnabled(dive)) state.statsAttempt = crypto.randomUUID();
    if (persist()) renderRound();
  }
  document.querySelector('#play').addEventListener('click', () => openDive());
  document.querySelector('#infinite').addEventListener('click', openInfinite);
  document.querySelector('#play-mayhem').addEventListener('click', () => showMayhem());
  document.querySelector('#replay')?.addEventListener('click', () => openDive(true));
  document.querySelector('#earlier')?.addEventListener('click', () => {
    if (currentKey(seasonStatus()) !== homeKey) return home();
    showState(earlier);
  });
}

function showMayhem(invite = '') {
  if (closeMayhem) return;
  clearInterval(timer);
  sound.stopSink();
  sound.unlock();
  brand.disabled = false;
  ocean.setDepth(0);
  document.body.dataset.view = 'mayhem';
  closeMayhem = openMayhem({ root: screen, goHome: home, escape, sound, invite });
}

async function openInfinite(event) {
  const button = event.currentTarget;
  if (button.disabled) return;
  button.disabled = true;
  sound.unlock();
  void loadGeneratedQuestions();
  void generateAfterDives();
  const next = await openReservedInfiniteDive();
  if (!button.isConnected) return;
  button.disabled = false;
  if (!next) {
    let status = document.querySelector('#infinite-launch-status');
    if (!status) {
      status = document.createElement('p');
      status.id = 'infinite-launch-status';
      status.className = 'answer-stats-note';
      status.setAttribute('role', 'status');
      (button.closest('.launch-actions, .result-actions') ?? button).after(status);
    }
    status.textContent = 'Couldn’t reserve an Infinite Dive. Check your connection and try again.';
    return;
  }
  if (next.phase) return showState(next);
  state = newDive(next.dive);
  if (persist()) showState(state);
}

function seasonComplete() {
  document.body.dataset.view = 'ended';
  const stats = officialStats();
  screen.innerHTML = `
    <section class="launch season-complete" aria-labelledby="title">
      <div class="eyebrow season-label"><i></i> SEASON ONE COMPLETE <i></i></div>
      <h1 id="title">REVILLION<span>.</span></h1>
      <p class="tagline">30 Days. 210 Questions.</p>
      <h2>The Dive is over.</h2>
      <p class="season-two">Season Two — To be announced.</p>
      <button class="secondary infinite-play" id="infinite">Infinite Mode</button>
      <button class="secondary mayhem-play" id="play-mayhem">Minuteman Mayhem</button>
      ${stats.count ? statsMarkup(stats) : ''}
    </section>`;
  document.querySelector('#infinite').addEventListener('click', openInfinite);
  document.querySelector('#play-mayhem').addEventListener('click', () => showMayhem());
}

function showState(next) {
  state = next;
  clearInterval(timer);
  sound.stopSink();
  const revealed = next.phase !== 'descent' ? next.results : next.results.slice(0, -1);
  ocean.setDepth(score(revealed) * 10, revealed.at(-1)?.tier);
  if (state.phase === 'done') return results();
  document.body.dataset.view = 'game';
  brand.disabled = isDailyDive(state.dive);
  if (state.phase === 'descent') return descent();
  if (state.phase === 'reveal') return renderReveal();
  renderRound();
}

function persist() {
  if (save(state)) return true;
  const updated = restore(state.dive);
  if (updated) showState(updated);
  return false;
}

function officialStats() {
  const all = [];
  const today = easternDate();
  if (seasonConfig.launchDate) {
    for (let i = 0; i < seasonConfig.days; i++) {
      const date = offsetDate(seasonConfig.launchDate, i);
      if (date > today) break;
      const completed = bestCompletedDive(dailyDive(date));
      if (completed) all.push({ date, results: completed.results });
    }
  }
  return personalStats(all, today);
}

function statsMarkup(stats) {
  return `<div class="personal-stats">
    <span>Best <b>${stats.best} / 700</b></span>
    <span>Average <b>${stats.average}</b></span>
    <span>Streak <b>${stats.streak}</b></span>
    <span>Longest <b>${stats.longest}</b></span>
  </div>`;
}

function wallClock() {
  const status = seasonStatus();
  const now = Date.now();
  if (['home', 'ended'].includes(document.body.dataset.view) && currentKey(status) !== homeKey) return home();
  for (const label of document.querySelectorAll('[data-countdown]')) {
    label.textContent = countdownText(Number(label.dataset.countdown), now);
  }
  const coming = document.querySelector('#results-timing');
  if (coming && !state.dive.preview && !state.dive.infinite) {
    coming.textContent = status.kind === 'ended' ? 'Season One complete'
      : status.today !== state.dive.date ? 'A new Dive is available'
      : (state.dive.number === seasonConfig.days ? 'Season ends in ' : 'Next Dive in ') + countdownText(nextMidnight(now), now);
  }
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

function questionExample(example) {
  if (!example) return '';
  const label = example.tier === 1 ? 'Freshman example' : 'Rule example';
  return `<p class="question-example"><strong>${label}</strong> ${escape(example.text)}</p>`;
}

function renderRound() {
  clearInterval(timer);
  document.body.dataset.view = 'game';
  brand.disabled = isDailyDive(state.dive);
  let shownSeconds = null;
  const question = rankedQuestion(state);
  screen.innerHTML = `
    <section class="game-shell">
      ${gameHeader(score(state.results))}
      <div class="round-panel">
        <div class="eyebrow question-category"><i></i> ${escape(question.context ?? question.category)}</div>
        <h1>${escape(question.prompt)}</h1>
        ${questionExample(question.example)}
        <div class="timer" id="timer" role="timer"><span id="timer-label"></span><b id="seconds"></b><div class="timer-track"><i id="timer-bar"></i></div></div>
        <p class="guess-suggestion" id="guess-suggestion" hidden>Did you mean <strong id="guess-choice"></strong>?</p>
        <form id="guess-form" class="guess-form" autocomplete="off">
          <label class="sr" for="answer">Your answer</label>
          <input id="answer" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" placeholder="Type your answer" value="" disabled>
          <button type="submit" class="primary" id="dive" disabled><span>DIVE</span> ${icon('down')}</button>
        </form>
        <p class="round-hint" id="round-hint" aria-live="polite">Read the question. The timer starts shortly.</p>
      </div>
    </section>`;
  const input = document.querySelector('#answer');
  const form = document.querySelector('#guess-form');
  const diveButton = document.querySelector('#dive');
  const hint = document.querySelector('#round-hint');
  input.value = state.input;
  input.addEventListener('input', () => {
    if (Date.now() >= state.deadline) return updateTimer();
    if (state.suggestion && input.value !== state.input) {
      state.suggestion = null;
      showSuggestion();
    }
    state.input = input.value;
    persist();
  });
  form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.repeat || event.isComposing)) event.preventDefault();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const now = Date.now();
    if (now >= state.deadline) return updateTimer();
    const result = submit(state, input.value, now);
    if (result === 'locked' || !persist()) return;
    if (result === 'accepted') return descent();
    showSuggestion();
    if (result === 'confirm') sound.play('suggest');
    if (result === 'invalid') {
      sound.play('wrong');
      input.value = '';
      input.classList.remove('invalid');
      void input.offsetWidth;
      input.classList.add('invalid');
      clearTimeout(input.invalidFlash);
      input.invalidFlash = setTimeout(() => input.classList.remove('invalid'), 310);
      hint.textContent = 'Answer not recognized. Try again.';
      input.focus({ preventScroll: true });
    }
  });
  updateTimer();
  if (state.phase === 'preview' || state.phase === 'guess') timer = setInterval(updateTimer, 50);

  function showSuggestion() {
    const name = state.suggestion;
    document.querySelector('#guess-choice').textContent = name ?? '';
    document.querySelector('#guess-suggestion').hidden = !name;
    if (name) input.setAttribute('aria-describedby', 'guess-suggestion');
    else input.removeAttribute('aria-describedby');
    hint.textContent = name ? 'Press Dive again or hit Enter to use ' + name + '.' : 'Unlimited guesses. The first accepted answer counts.';
    const viewport = window.visualViewport;
    if (name && viewport && viewport.height < innerHeight - 90) form.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  function updateTimer() {
    const now = Date.now();
    const previous = state.phase;
    const result = tick(state, now);
    if (previous !== state.phase && !persist()) return;
    if (result === 'accepted') return descent();
    const guessing = state.phase === 'guess';
    const remaining = Math.max(0, (guessing ? state.deadline : state.previewEnd) - now);
    if (guessing && input.disabled) {
      input.disabled = false;
      diveButton.disabled = false;
      showSuggestion();
      if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
    }
    const seconds = Math.ceil(remaining / 1000);
    if (shownSeconds !== seconds) {
      document.querySelector('#timer-label').textContent = guessing ? 'TIME LEFT' : 'GET READY';
      document.querySelector('#seconds').textContent = String(seconds).padStart(2, '0');
      if (!guessing || seconds === 25 || seconds <= 5) sound.play(!guessing ? 'ready' : seconds === 25 ? 'start' : 'hurry');
      shownSeconds = seconds;
    }
    document.querySelector('#timer-bar').style.transform = 'scaleX(' + remaining / (guessing ? GUESS_MS : 2000) + ')';
    document.querySelector('#timer').classList.toggle('urgent', guessing && remaining < 6000);
  }
}

function descent() {
  clearInterval(timer);
  const result = state.results.at(-1);
  const total = score(state.results.slice(0, -1));
  if (result.answer) sound.play('correct');
  screen.innerHTML = `<section class="game-shell">${gameHeader(total)}
    <div class="descent-panel">
      <div class="eyebrow"><i></i> ${result.answer ? 'ANSWER LOCKED' : 'TIME EXPIRED'}</div>
      <h1>${result.answer ? escape(result.answer) : 'No answer accepted'}</h1>
      <div class="depth-readout" id="drop-depth" aria-hidden="true">0 m</div>
      <div class="descent-meter" aria-hidden="true"><i id="drop-bar"></i>${TIERS.slice(1).map(tier => `<b style="left:${tier.points}%"></b>`).join('')}</div>
      <p class="round-hint" id="drop-hint">${result.answer ? 'Descending…' : 'Returning to the Dive'}</p>
    </div></section>`;
  const depthReadout = document.querySelector('#drop-depth');
  const bar = document.querySelector('#drop-bar');
  const hint = document.querySelector('#drop-hint');
  let previous = 0;
  ocean.descend({
    base: total * 10,
    tier: result.tier,
    update(distance, passed, progress) {
      if (result.answer) sound.sink(progress);
      depthReadout.textContent = Math.floor(distance).toLocaleString('en-US') + ' m';
      bar.style.transform = 'scaleX(' + distance / 1000 + ')';
      if (passed > previous) {
        hint.textContent = 'Passing ' + TIERS[passed].name;
        hint.style.color = TIERS[passed].color;
        sound.play('threshold', passed);
        previous = passed;
      }
    },
    complete() {
      reveal(state);
      if (!persist()) return;
      renderReveal();
      sound.play(result.tier);
    }
  });
}

function renderReveal() {
  const result = state.results.at(-1);
  const tier = TIERS[result.tier];
  screen.innerHTML = `<section class="game-shell">${gameHeader(score(state.results))}
    <div class="reveal-panel" data-tier="${result.tier}" style="--tier:${tier.color}">
      <div class="eyebrow"><i></i> ${result.answer ? escape(result.answer) : 'TIME EXPIRED'}</div>
      <div class="rarity-emblem">${icon(result.tier ? 'spark' : 'depth')}</div>
      <h1>${tier.name}</h1>
      <p class="award">+${tier.points} points <span>·</span> +${meters(tier.points)}</p>
      <button class="primary" id="next">${state.round < 6 ? 'Continue' : 'View results'} ${icon('down')}</button>
    </div></section>`;
  document.querySelector('#next').addEventListener('click', () => {
    if (!advance(state)) return;
    if (state.phase === 'done' && state.dive.infinite) state.generationReceipt = generationReceipt();
    if (!persist()) return;
    if (state.phase === 'done') {
      sound.play('finish');
      if (state.dive.preview || state.dive.infinite) {
        const bestKey = state.dive.infinite ? 'infinite-best' : 'preview-best';
        write(bestKey, Math.max(Number(read(bestKey, 0)) || 0, score(state.results)));
      }
      results();
    }
    else renderRound();
  });
  if (matchMedia('(pointer: fine)').matches) document.querySelector('#next').focus({ preventScroll: true });
}

function roundReview(question, result, number, showStats) {
  const tier = TIERS[result.tier];
  const scoredBeforeCorrection = question.answers.some(answer => answer.name === result.answer &&
    answer.priorPublishedTiers?.includes(result.tier) && answer.tier !== result.tier);
  const groups = TIERS.slice(1).map((answerTier, i) => {
    const answers = question.answers.filter(answer => answer.tier === i + 1)
      .sort((a, b) => a.name.localeCompare(b.name, 'en'));
    if (!answers.length) return '';

    return `<div class="answer-tier" style="--answer-tier:${answerTier.color}">
      <h3>${answerTier.name} <span>${answerTier.points} pts</span></h3>
      <ul role="list">${answers.map(({ name }) => name === result.answer
        ? `<li class="your-answer">${icon('check')}<span>${escape(name)}<span class="sr"> (your answer)</span></span></li>`
        : `<li>${escape(name)}</li>`).join('')}</ul>
    </div>`;
  }).join('');

  return `<li>
    <details name="round-review">
      <summary style="--tier:${tier.color}">
        <span class="result-label"><strong>Question ${number}</strong>
          <small>${escape(result.answer ?? 'Unanswered')}${result.answer ? ' · ' + tier.name : ''}</small>
          ${showStats && result.answer ? `<small class="answer-count" data-round="${number - 1}" hidden></small>` : ''}
        </span>
        <b>+${tier.points}</b>
        ${icon('down')}
      </summary>
      <section class="answer-review" aria-labelledby="review-question-${number}">
        ${question.context ? `<p class="review-context">${escape(question.context)}</p>` : ''}
        <h2 id="review-question-${number}">${escape(question.prompt)}</h2>
        ${scoredBeforeCorrection ? '<p class="review-context">You earned this score before the rarity update.</p>' : ''}
        ${questionExample(question.example)}
        ${groups}
        ${question.references?.length ? `<p class="review-context review-sources">${question.references.filter(({ url }) => url.startsWith('https://')).map(({ url, label }) =>
          `<a href="${escape(url)}" target="_blank" rel="noopener">${escape(label)}</a>`).join(' · ')}</p>` : ''}
      </section>
    </details>
  </li>`;
}

function results() {
  document.body.dataset.view = 'results';
  brand.disabled = isDailyDive(state.dive);
  const points = score(state.results);
  const legendary = state.results.filter(r => r.tier === 5).length;
  const infinite = state.dive.infinite;
  const previous = Number(read(infinite ? 'infinite-best' : 'preview-best', 0)) || 0;
  const stats = state.dive.preview || infinite ? null : officialStats();
  const best = stats?.best ?? Math.max(previous, points);
  const progress = state.dive.preview ? 'Development preview' : 'Day ' + state.dive.number + ' of ' + seasonConfig.days;
  const showStats = !!state.statsAttempt && answerStatsEnabled(state.dive);
  screen.innerHTML = `<section class="results" aria-labelledby="result-title">
    <div class="eyebrow">${displayDive(state.dive)}${infinite ? '' : ` <span>·</span> ${progress}`}</div>
    <h1 id="result-title">Dive complete</h1>
    <div class="final-totals">${totals(points)}</div>
    <p class="achievement">${points === best ? 'Personal best' : 'Personal best · ' + best + ' / 700'}${legendary ? ' · ' + legendary + ' legendary' : ''}</p>
    <p class="review-guide">Select a question to see all accepted answers by rarity.</p>
    <ol class="round-results" role="list">${state.results.map((result, i) => roundReview(rankedQuestion(state, i), result, i + 1, showStats)).join('')}</ol>
    ${stats ? statsMarkup(stats) : ''}
    <div class="result-actions">${infinite ? `<button id="next-set" class="primary">Next Dive ${icon('down')}</button>` : ''}<button id="copy" class="${infinite ? 'secondary' : 'primary'}">${icon('copy')} Copy results</button><button id="again" class="secondary">Back to surface</button></div>
    ${state.generationReceipt ? '<p class="review-context" id="generation-status" role="status">Adding seven new Revere questions…</p>' : ''}
    ${infinite ? '' : `<p id="results-timing" class="launch-timing">${state.dive.preview ? 'Season launch date pending' : ''}</p>`}
    <p id="copy-status" class="round-hint" aria-live="polite"></p>
  </section>`;
  if (showStats) {
    const slots = screen.querySelectorAll('.answer-count');
    void reportAnswerStats(state).then(report => {
      if (!report) return;
      for (const slot of slots) {
        if (!slot.isConnected) continue;
        slot.textContent = answerCountText(report.chosenByOthers[slot.dataset.round], report.otherDives);
        slot.hidden = false;
      }
    });
  }
  const generationStatus = document.querySelector('#generation-status');
  if (generationStatus) void generateAfterDives().then(status => {
    if (!generationStatus.isConnected) return;
    generationStatus.textContent = status === 'retry' ? 'Question update pending. You can start another Dive.' :
      status === 'needs-more-sources' ? 'The bank needs more source material. You can keep playing.' : 'Seven new Revere questions added.';
  });
  document.querySelector('#again').addEventListener('click', home);
  document.querySelector('#next-set')?.addEventListener('click', openInfinite);
  document.querySelector('#copy').addEventListener('click', async () => {
    const note = state.dive.preview ? ' (PREVIEW)' : '';
    const pagesUrl = location.protocol === 'https:' && location.hostname.endsWith('.github.io') ? location.origin + location.pathname : '';
    const publicUrl = seasonConfig.publicUrl ?? pagesUrl;
    const link = publicUrl ? '\n' + publicUrl : '';
    const message = `REVILLION — ${displayDive(state.dive)}${note}\n${state.results.map(r => TIERS[r.tier].emoji).join(' ')}\nScore: ${points}/700\nDepth: ${(points * 10).toLocaleString('en-US')}m${link}`;
    const feedback = document.querySelector('#copy-status');
    try {
      await navigator.clipboard.writeText(message);
      feedback.textContent = 'Results copied.';
    } catch {
      const field = document.createElement('textarea');
      field.value = message;
      field.setAttribute('aria-label', 'Shareable result');
      document.querySelector('.results').append(field);
      field.select();
      if (document.execCommand('copy')) {
        field.remove();
        feedback.textContent = 'Results copied.';
      } else feedback.textContent = 'Select and copy the results below.';
    }
  });
  wallClock();
}

addEventListener('storage', event => {
  if (event.key === 'revillion:preferences') {
    prefs = getPreferences();
    preferences();
  }
  if (state && event.key === 'revillion:progress:' + state.dive.id && document.body.dataset.view === 'game') {
    const updated = restore(state.dive);
    if (updated && updated.revision > state.revision) showState(updated);
  }
});

preferences();
addEventListener('online', () => void generateAfterDives());
const activeId = read(activeKey);
const activeDive = activeId === preview.id ? preview : typeof activeId === 'string' && /^s1-\d{4}-\d{2}-\d{2}(?:-replay)?$/.test(activeId)
  ? dailyDive(activeId.slice(3, 13)) : null;
const resumed = activeDive?.id === activeId ? restore(activeDive) : restoreInfiniteDive(activeId);
const invite = mayhemInviteCode();
if (invite) showMayhem(invite);
else if (resumed && resumed.phase !== 'done') showState(resumed);
else home();
setInterval(wallClock, 600);
