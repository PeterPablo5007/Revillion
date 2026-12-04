import { seasonConfig } from '../season.config.js';
import { TIERS } from './game.js';
import { read, write } from './storage.js';

const memberKey = 'mayhem-room';
const mayhemConnectionMessage = 'Connection lost. Try again in a moment.';

export function mayhemInviteCode() {
  const code = new URLSearchParams(location.search).get('mayhem')?.toUpperCase();
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code ?? '') ? code : '';
}

function updateMayhemUrl(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('mayhem', code);
  else url.searchParams.delete('mayhem');
  history.replaceState(null, '', url);
}

export function openMayhem({ root, goHome, escape, sound, invite }) {
  const onlineMode = ['http:', 'https:'].includes(location.protocol) && typeof crypto.randomUUID === 'function';
  let member = read(memberKey);
  let room = null;
  let stopped = false;
  let leaveOnExit = false;
  let busy = false;
  let pollTimer;
  let serverOffset = 0;
  let pendingToken = onlineMode ? crypto.randomUUID() : null;
  let suggestion = null;
  let draftTimer;
  let draftSending = false;
  let draftSequence = Date.now();
  let pendingDraft = null;

  function endView({ leave = false } = {}) {
    stopped = true;
    leaveOnExit = leave;
    clearTimeout(pollTimer);
    clearTimeout(draftTimer);
    clearInterval(clock);
    root.removeEventListener('submit', submit);
    root.removeEventListener('click', click);
    root.removeEventListener('input', onInput);
    updateMayhemUrl('');
    if (leave && member?.code && (!invite || invite === member.code || room?.code === member.code)) {
      void request('leave', { code: member.code, token: member.token });
      member = null;
      write(memberKey, null);
    }
  }

  function showNotice(message) {
    const notice = root.querySelector('#mayhem-notice');
    if (notice) notice.textContent = message ?? '';
  }

  function showAnswerFeedback({ error, suggestedAnswer } = {}) {
    const input = root.querySelector('#mayhem-answer');
    if (!input) return;
    const hint = root.querySelector('#mayhem-answer-notice');
    hint.textContent = suggestedAnswer ? `Did you mean ${suggestedAnswer}? Press Dive again to use it.` : error ?? '';
    input.classList.remove('mayhem-invalid');
    if (error && !suggestedAnswer) {
      input.setAttribute('aria-invalid', 'true');
      void input.offsetWidth;
      input.classList.add('mayhem-invalid');
      sound.play('wrong');
    } else {
      input.removeAttribute('aria-invalid');
      if (suggestedAnswer) sound.play('suggest');
    }
  }

  function entry(code = '', message = '') {
    room = null;
    pendingDraft = null;
    suggestion = null;
    root.innerHTML = `
      <section class="mayhem-shell mayhem-entry" aria-labelledby="mayhem-title">
        <div class="mayhem-heading"><h1 id="mayhem-title">Minuteman <em>Mayhem</em></h1>
          <p>Name an unused Revere answer before time runs out. Rarer answers give you more time on your next turn. You have two lives. Last player standing wins.</p>
          <p>Everyone in your room can see what you type on your turn.</p>
        </div>
        <form id="mayhem-entry-form" class="mayhem-form">
          <label for="mayhem-name">Display name</label>
          <input id="mayhem-name" name="name" maxlength="20" value="${escape(member?.name ?? '')}" autocomplete="nickname" placeholder="Your name" required>
          <label for="mayhem-code">Room code</label>
          <input id="mayhem-code" name="code" maxlength="6" value="${escape(code)}" autocomplete="off" autocapitalize="characters" placeholder="Six characters">
          <div class="mayhem-actions">
            <button type="submit" class="primary" value="${code ? 'join' : 'create'}">${code ? 'Join room' : 'Create room'}</button>
            <button type="submit" class="secondary" value="${code ? 'create' : 'join'}">${code ? 'Create room' : 'Join room'}</button>
          </div>
          <p class="mayhem-notice" id="mayhem-notice" role="status"></p>
        </form>
        <button class="replay-preview" data-mayhem="home">Back to surface</button>
      </section>`;
    showNotice(message || (!onlineMode ? 'Open PlayRevillion.github.io to play Mayhem online.' : ''));
  }

  function detail(state) {
    const keepAnswer = room?.code === state.code && room.turn === state.turn && state.current === state.self;
    const previousInput = keepAnswer ? root.querySelector('#mayhem-answer') : null;
    const previousNotice = previousInput && root.querySelector('#mayhem-answer-notice').textContent;
    const focused = previousInput && document.activeElement === previousInput;
    room = state;
    const host = room.host === room.self;
    const players = room.players.map(player => `<li class="${player.alive ? '' : 'mayhem-out'}" ${player.id === room.current ? 'aria-current="true"' : ''}>
      <span>${escape(player.name)}${player.id === room.self ? ' <small>(you)</small>' : ''}
        ${room.phase === 'lobby' && player.id === room.host ? '<small>(host)</small>' : ''}</span>
      <small>${!player.alive ? 'Out' : player.lives === 1 ? '1 life' : '2 lives'}</small>
    </li>`).join('');
    let content;
    let gameEvent = '';
    if (room.phase === 'lobby') {
      content = `<div class="mayhem-lobby"><div><p class="mayhem-room-label">ROOM CODE</p><strong class="mayhem-code">${room.code}</strong></div>
        <button class="secondary" data-mayhem="copy">Copy invite</button></div>
        <ul class="mayhem-players" aria-label="Players">${players}</ul>
        <div class="mayhem-actions">${host ? '<button class="primary" data-mayhem="start"' + (room.players.length < 2 ? ' disabled' : '') + '>Start match</button>' : ''}
        <button class="secondary" data-mayhem="leave">Leave room</button></div>
        <p class="mayhem-info">${host ? (room.players.length < 2 ? 'Invite at least one friend to start.' : 'Start when everyone is ready.') : 'Waiting for the host to start.'}</p>`;
    } else if (room.phase === 'done') {
      const winner = room.winnerName ?? room.players.find(player => player.id === room.winner)?.name;
      if (room.last?.kind === 'timeout') gameEvent = 'timeout';
      content = `<div class="mayhem-finish">
        <div class="mayhem-bell" aria-hidden="true"><i></i></div>
        <h2>${winner ? escape(winner) + ' wins!' : 'Match over'}</h2>
        <p>${room.last?.kind === 'timeout' ? escape(room.last.name) + ' lost their last life.' : ''}</p>
        <div class="mayhem-actions">${host ? '<button class="primary" data-mayhem="rematch">Rematch</button>' : ''}
        <button class="secondary" data-mayhem="leave">Leave room</button></div>
        ${host ? '' : '<p class="mayhem-info">The host can open a rematch.</p>'}
      </div>`;
    } else {
      const current = room.players.find(player => player.id === room.current);
      const mine = room.current === room.self;
      const last = room.last;
      if (last?.kind === 'timeout') gameEvent = 'timeout';
      const lastText = last?.kind === 'answer'
        ? `${escape(last.name)} played <strong>${escape(last.answer)}</strong> <span class="mayhem-tier" data-tier="${last.tier}">${TIERS[last.tier]?.name ?? ''}</span> · ${last.nextSeconds}s on their next turn`
        : last?.kind === 'timeout' ? `${escape(last.name)} ${last.lives ? 'lost a life.' : 'lost their last life.'}`
          : last?.kind === 'left' ? `${escape(last.name)} left the room.` : '';
      content = `<div class="mayhem-arena">
        <div class="mayhem-dial" id="mayhem-dial">
          <div class="mayhem-bell" aria-hidden="true"><i></i></div><b id="mayhem-seconds" role="timer" aria-label="Seconds remaining">–</b>
        </div>
        <div class="mayhem-question">
          <div class="mayhem-turn" role="status">${mine ? 'You’re up!' : escape(current?.name ?? '') + ' is up'}</div>
          <h2>${escape(room.prompt?.text ?? '')}</h2>
          ${mine ? `<p class="mayhem-notice" id="mayhem-answer-notice" role="status"></p>
            <form id="mayhem-answer-form" class="mayhem-guess"><label class="sr" for="mayhem-answer">Your answer</label>
              <input id="mayhem-answer" name="answer" maxlength="100" autocomplete="off" spellcheck="false"
                placeholder="Your Revere answer" aria-describedby="mayhem-answer-notice" required>
              <button class="primary" type="submit">Dive</button></form>`
            : '<p class="mayhem-draft" id="mayhem-draft" hidden>Typing… <span></span></p>'}
          ${lastText ? '<p class="mayhem-last">' + lastText + '</p>' : ''}
        </div></div>
        <ul class="mayhem-players" aria-label="Players">${players}</ul>
        ${room.used.length ? `<details class="mayhem-used"><summary>Used answers (${room.used.length})</summary><p>${room.used.map(escape).join(' · ')}</p></details>` : ''}
        <button class="replay-preview" data-mayhem="leave">Leave room</button>`;
    }
    root.innerHTML = `<section class="mayhem-shell mayhem-panel" data-event="${gameEvent}" aria-labelledby="mayhem-title">
      <div class="mayhem-heading"><h1 id="mayhem-title">Minuteman <em>Mayhem</em></h1>
        <p class="mayhem-info">Room ${room.code}</p></div>
      ${content}
      <p class="mayhem-notice" id="mayhem-notice" role="status"></p>
    </section>`;
    const input = root.querySelector('#mayhem-answer');
    if (input) {
      input.value = previousInput?.value ?? room.draft ?? '';
      if (previousNotice) root.querySelector('#mayhem-answer-notice').textContent = previousNotice;
      if (previousInput?.hasAttribute('aria-invalid')) input.setAttribute('aria-invalid', 'true');
      if (focused) input.focus({ preventScroll: true });
    }
    updateDraft();
    updateClock();
  }

  function updateDraft() {
    const draft = root.querySelector('#mayhem-draft');
    if (!draft) return;
    draft.hidden = !room.draft?.trim();
    draft.querySelector('span').textContent = room.draft ?? '';
  }

  function updateClock() {
    const dial = root.querySelector('#mayhem-dial');
    if (!dial || !room?.deadline) return;
    const remaining = Math.max(0, room.deadline - Date.now() - serverOffset);
    const seconds = Math.ceil(remaining / 1000);
    dial.querySelector('#mayhem-seconds').textContent = String(seconds);
    dial.style.setProperty('--remaining', Math.min(1, remaining / room.turnMs));
    dial.dataset.pace = seconds <= 4 ? 'urgent' : seconds <= 8 ? 'hurry' : 'steady';
    const input = root.querySelector('#mayhem-answer');
    if (!remaining && input) input.form.querySelector('button').disabled = true;
  }

  async function request(action, values = {}) {
    const started = Date.now();
    try {
      const response = await fetch(seasonConfig.mayhemUrl, {
        method: 'POST',
        credentials: 'omit',
        signal: AbortSignal.timeout(4500),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, token: member?.token, code: member?.code, ...values })
      });
      return { ...await response.json(), status: response.status, started };
    } catch {
      return { error: mayhemConnectionMessage, status: 0, started };
    }
  }

  function accept(result) {
    const next = result.room;
    if (!next || (room && room.code === next.code && next.revision < room.revision)) return;
    serverOffset = next.serverNow - (Date.now() + result.started) / 2;
    if (room && next.revision === room.revision && next.code === room.code) return;
    if (room && next.code === room.code &&
        (next.viewRevision ?? next.revision) === (room.viewRevision ?? room.revision)) {
      room = next;
      updateDraft();
      return;
    }
    const ring = next.last?.kind === 'timeout' && room && next.last.turn !== room.last?.turn;
    if (next.turn !== room?.turn || next.code !== room?.code) {
      suggestion = null;
      pendingDraft = null;
    }
    detail(next);
    if (ring) sound.play('mayhem-bell');
  }

  function pollLater(delay = room?.phase === 'playing' ? 700 : 1500) {
    clearTimeout(pollTimer);
    if (!stopped && member?.code) pollTimer = setTimeout(poll, delay);
  }

  async function poll() {
    const connection = member;
    const result = await request('state');
    if (stopped || member !== connection) return;
    if (result.status === 404 || result.status === 403) {
      member = null;
      write(memberKey, null);
      updateMayhemUrl('');
      entry('', result.error);
      return;
    }
    if (!result.room && result.error) showNotice(result.error);
    else {
      if (root.querySelector('#mayhem-notice')?.textContent === mayhemConnectionMessage) showNotice('');
      accept(result);
    }
    pollLater();
  }

  async function send(action, values, { guess, fallbackCode } = {}) {
    if (busy) return;
    busy = true;
    const result = await request(action, values);
    busy = false;
    if (stopped) {
      if (leaveOnExit && result.room && ['create', 'join'].includes(action)) {
        void request('leave', { code: result.room.code, token: values.token });
      }
      return;
    }
    if (result.room && ['create', 'join'].includes(action)) {
      member = { code: result.room.code, token: values.token, name: values.name };
      write(memberKey, member);
      updateMayhemUrl(member.code);
    }
    if (result.left) {
      member = null;
      write(memberKey, null);
      pendingToken = crypto.randomUUID();
      updateMayhemUrl('');
      entry();
      return;
    }
    if (result.room) accept(result);
    if (action === 'answer' && result.status === 422) {
      const input = root.querySelector('#mayhem-answer');
      if (room?.turn === values.turn && input?.value.trim() === guess) {
        suggestion = result.suggestion ? { guess, answer: result.suggestion } : null;
        showAnswerFeedback({ error: result.error, suggestedAnswer: result.suggestion });
      }
    } else if (result.error) showNotice(result.error);
    if (member?.code && (result.room || !fallbackCode)) pollLater();
  }

  function submit(event) {
    if (!['mayhem-entry-form', 'mayhem-answer-form'].includes(event.target.id)) return;
    event.preventDefault();
    if (!onlineMode) return;
    const form = new FormData(event.target);
    if (event.target.id === 'mayhem-answer-form') {
      if (!room || room.current !== room.self) return;
      const guess = String(form.get('answer')).trim();
      if (!guess) return;
      const answer = suggestion?.guess === guess ? suggestion.answer : guess;
      void send('answer', { answer, turn: room.turn }, { guess });
      return;
    }
    const action = event.submitter?.value ?? 'join';
    const code = String(form.get('code')).trim().toUpperCase();
    if (action === 'join' && !/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      showNotice('Enter the six-character room code.');
      return;
    }
    const name = String(form.get('name')).trim();
    const token = action === 'join' && member?.code === code ? member.token : pendingToken;
    void send(action, { name, code, token }, { fallbackCode: code });
  }

  function scheduleDraft() {
    if (stopped || draftSending || draftTimer || !pendingDraft) return;
    draftTimer = setTimeout(async () => {
      draftTimer = null;
      if (!pendingDraft || room?.turn !== pendingDraft.turn || room.self !== room.current) return;
      const draft = pendingDraft;
      pendingDraft = null;
      draftSending = true;
      const connection = member;
      const result = await request('draft', draft);
      draftSending = false;
      if (stopped || member !== connection) return;
      accept(result);
      scheduleDraft();
    }, 140);
  }

  function onInput(event) {
    if (event.target.id === 'mayhem-answer' && room && room.current === room.self) {
      suggestion = null;
      showAnswerFeedback();
      draftSequence = Math.max(Date.now(), draftSequence + 1);
      pendingDraft = { draft: event.target.value, turn: room.turn, sequence: draftSequence };
      scheduleDraft();
      return;
    }
    if (event.target.id !== 'mayhem-code') return;
    const [primary, secondary] = event.target.form.querySelectorAll('button[type="submit"]');
    const joining = !!event.target.value.trim();
    primary.value = joining ? 'join' : 'create';
    primary.textContent = joining ? 'Join room' : 'Create room';
    secondary.value = joining ? 'create' : 'join';
    secondary.textContent = joining ? 'Create room' : 'Join room';
  }

  async function click(event) {
    const button = event.target.closest('[data-mayhem]');
    if (!button) return;
    const action = button.dataset.mayhem;
    if (action === 'home') return goHome();
    if (action === 'copy') {
      const url = new URL(location.href);
      url.searchParams.set('mayhem', room.code);
      try {
        await navigator.clipboard.writeText(url.href);
        showNotice('Invite link copied.');
      } catch {
        showNotice('Share room code ' + room.code + '.');
      }
      return;
    }
    void send(action);
  }

  root.addEventListener('submit', submit);
  root.addEventListener('click', click);
  root.addEventListener('input', onInput);
  const clock = setInterval(updateClock, 80);
  entry(invite);
  if (onlineMode && member?.code && (!invite || invite === member.code)) void poll();
  return endView;
}
