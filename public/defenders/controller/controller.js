import { flightControls, pilotControls } from '../input.js';

const $ = (selector) => /** @type {HTMLButtonElement} */ (document.querySelector(selector));
const slot = Number(new URLSearchParams(location.search).get('player'));
const socket = /** @type {any} */ (window).io('/defenders', { autoConnect: false });
let phase = 'lobby';
let claimed = false;
let host = false;

function buttons() {
  const enabled = host && claimed;
  $('#start').disabled = !enabled || !['lobby', 'gameover'].includes(phase);
  $('#pause').disabled = !enabled || !['running', 'paused'].includes(phase);
  $('#pause').textContent = phase === 'paused' ? 'Resume' : 'Pause';
  $('#restart').disabled = !enabled || phase === 'lobby';
}

socket.on('snapshot', (frame) => {
  phase = frame.phase;
  host = frame.occupied[0] === slot;
  const seconds = Math.floor(frame.gameTime / 1000);
  $('#phase').textContent = {
    lobby: 'Ready room',
    running: 'In combat',
    paused: 'Paused',
    gameover: 'Game over'
  }[phase];
  $('#summary').textContent =
    `Wave ${frame.wave} · ${frame.score.toLocaleString()} points · ${seconds}s survived`;
  $('#statistics').textContent = frame.players
    .map((p) => `Pilot ${p.id}: ${p.hp} HP, ${p.score} pts, ${p.hits}/${p.shots} hits`)
    .join('  ·  ');
  buttons();
});
if ([1, 2].includes(slot)) {
  const controls = pilotControls(socket, slot, (connected, text) => {
    claimed = connected;
    $('#pilot').textContent = text;
    $('#retry').hidden = connected;
    buttons();
  });

  flightControls(controls, () => phase, $('#aim'));
  $('#retry').addEventListener('click', () => controls.retry());
  $('#start').addEventListener('click', () => controls.command('start'));
  $('#pause').addEventListener('click', () =>
    controls.command(phase === 'paused' ? 'resume' : 'pause')
  );
  $('#restart').addEventListener('click', () => controls.command('restart'));

  function stick(element, apply) {
    const knob = /** @type {HTMLElement} */ (element.firstElementChild);
    let id = null;
    function move(event) {
      if (event.pointerId !== id) return;
      const rect = element.getBoundingClientRect();
      const radius = rect.width * 0.36;
      const x = (event.clientX - (rect.left + rect.width / 2)) / radius;
      const z = (event.clientY - (rect.top + rect.height / 2)) / radius;
      const length = Math.max(1, Math.hypot(x, z));
      knob.style.transform = `translate(${(x / length) * radius}px, ${(z / length) * radius}px)`;
      apply(x / length, z / length);
    }
    function release() {
      id = null;
      knob.style.transform = '';
      apply(0, 0);
    }
    element.addEventListener('pointerdown', (event) => {
      if (!claimed || id !== null || (element.id === 'aim' && event.pointerType === 'mouse'))
        return;
      element.setPointerCapture(event.pointerId);
      id = event.pointerId;
      move(event);
    });
    element.addEventListener('pointermove', move);
    element.addEventListener('lostpointercapture', release);
    addEventListener('blur', release);
  }
  stick($('#move'), (x, z) => Object.assign(controls.intent, { x, z }));
  const held = new Set();
  let aimingWithTouch = false;
  const apply = () =>
    Object.assign(controls.intent, {
      y: Number(held.has('ascend')) - Number(held.has('descend')),
      fire: held.has('fire') || aimingWithTouch,
      boost: held.has('boost')
    });
  stick($('#aim'), (x, y) => {
    Object.assign(controls.look, { x, y });
    aimingWithTouch = Math.hypot(x, y) > 0.17;
    controls.intent.fire = held.has('fire') || aimingWithTouch;
  });
  for (const name of ['ascend', 'descend', 'fire', 'boost']) {
    const button = $(`#${name}`);
    button.addEventListener('pointerdown', (event) => {
      if (!claimed) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.add(name);
      apply();
    });
    button.addEventListener('lostpointercapture', () => {
      held.delete(name);
      apply();
    });
  }
  addEventListener('blur', () => {
    held.clear();
    aimingWithTouch = false;
  });
}
socket.connect();
