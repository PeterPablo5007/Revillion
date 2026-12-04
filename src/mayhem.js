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
  let busy = false;
  let pollTimer;
  let serverOffset = 0;
  let pendingToken = onlineMode ? crypto.randomUUID() : null;

  function endView() {
    stopped = true;
    clearTimeout(pollTimer);
    clearInterval(clock);
    root.removeEventListener('submit', submit);
    root.removeEventListener('click', click);
    root.removeEventListener('input', chooseEntryAction);
    updateMayhemUrl('');
  }

  function showNotice(message, suggestion) {
    const notice = root.querySelector('#mayhem-notice');
    if (!notice) return;
    notice.textContent = message ?? '';
    if (!suggestion) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mayhem-suggestion';
    button.dataset.mayhem = 'suggest';
    button.dataset.answer = suggestion;
    button.textContent = 'Did you mean ' + suggestion + '?';
    notice.append(' ', button);
  }

  function entry(code = '', message = '') {
    room = null;
    root.innerHTML = `
      <section class="mayhem-shell mayhem-entry" aria-labelledby="mayhem-title">
        <div class="mayhem-heading"><h1 id="mayhem-title">Minuteman <em>Mayhem</em></h1>
          <p>Take turns naming an unused Revere answer. Rarer answers earn more time on your next turn. Last player standing wins.</p>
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
    room = state;
    const host = room.host === room.self;
    const players = room.players.map(player => `<li class="${player.alive ? '' : 'mayhem-out'}" ${player.id === room.current ? 'aria-current="true"' : ''}>
      <span>${escape(player.name)}${player.id === room.self ? ' <small>(you)</small>' : ''}</span>
      <small>${player.id === room.current ? 'Up now' : !player.alive ? 'Out' : player.id === room.host ? 'Host' : ''}</small>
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
      const winner = room.players.find(player => player.id === room.winner);
      if (room.last?.kind === 'timeout') gameEvent = 'timeout';
      content = `<div class="mayhem-finish">
        <div class="mayhem-bell" aria-hidden="true"><i></i></div>
        <h2>${winner ? escape(winner.name) + ' wins!' : 'Match over'}</h2>
        <p>${room.last?.kind === 'timeout' ? escape(room.last.name) + ' ran out of time.' : ''}</p>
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
        : last?.kind === 'timeout' ? `${escape(last.name)} ran out of time.`
          : last?.kind === 'left' ? `${escape(last.name)} left the room.` : '';
      content = `<div class="mayhem-arena">
        <div class="mayhem-dial" id="mayhem-dial">
          <div class="mayhem-bell" aria-hidden="true"><i></i></div><b id="mayhem-seconds" role="timer" aria-label="Seconds remaining">–</b>
        </div>
        <div class="mayhem-question">
          <div class="mayhem-turn" role="status">${mine ? 'You’re up!' : escape(current?.name ?? '') + ' is up'}</div>
          <h2>${escape(room.prompt?.text ?? '')}</h2>
          ${mine ? '<form id="mayhem-answer-form" class="mayhem-guess"><label class="sr" for="mayhem-answer">Your answer</label><input id="mayhem-answer" name="answer" maxlength="100" autocomplete="off" spellcheck="false" placeholder="Your Revere answer" required><button class="primary" type="submit">Submit</button></form>' : ''}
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
    updateClock();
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
    const ring = next.last?.kind === 'timeout' && room && next.last.turn !== room.last?.turn;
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

  async function send(action, values, fallbackCode) {
    if (busy) return;
    busy = true;
    const result = await request(action, values);
    busy = false;
    if (stopped) return;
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
    if (result.error) showNotice(result.error, result.suggestion);
    if (member?.code && (result.room || !fallbackCode)) pollLater();
  }

  function submit(event) {
    if (!['mayhem-entry-form', 'mayhem-answer-form'].includes(event.target.id)) return;
    event.preventDefault();
    if (!onlineMode) return;
    const form = new FormData(event.target);
    if (event.target.id === 'mayhem-answer-form') {
      if (!room || room.current !== room.self) return;
      void send('answer', { answer: String(form.get('answer')).trim(), turn: room.turn });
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
    void send(action, { name, code, token }, code);
  }

  function chooseEntryAction(event) {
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
    if (action === 'suggest') {
      const input = root.querySelector('#mayhem-answer');
      if (input) {
        input.value = button.dataset.answer;
        input.focus();
      }
      showNotice('Press Submit to use this answer.');
      return;
    }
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
  root.addEventListener('input', chooseEntryAction);
  const clock = setInterval(updateClock, 80);
  entry(invite);
  if (onlineMode && member?.code && (!invite || invite === member.code)) void poll();
  return endView;
}
