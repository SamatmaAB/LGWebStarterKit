import { createControls, keyboard } from '../input.js';

const $ = (id) => document.getElementById(id);
const socket = /** @type {any} */ (window).io('/crossing', { autoConnect: false });
const begin = /** @type {HTMLButtonElement} */ ($('begin'));
const pause = /** @type {HTMLButtonElement} */ ($('pause'));
let phase = 'lobby';
let claimed = false;
function buttons() {
  begin.disabled = !claimed || !['lobby', 'won', 'fallen'].includes(phase);
  pause.disabled = !claimed || !['running', 'paused'].includes(phase);
  pause.textContent = phase === 'paused' ? 'Resume' : 'Pause';
  begin.textContent = phase === 'fallen' ? 'Try again' : 'Begin';
}
const controls = createControls(socket, (ready, report) => {
  claimed = ready;
  $('status').textContent = report || 'Swordsman connected';
  buttons();
});
keyboard(controls, () => phase);
socket.on('snapshot', (frame) => {
  phase = frame.phase;
  $('objective').textContent =
    phase === 'fallen' ? 'You fell' : phase === 'won' ? 'The road is open' : frame.objective;
  $('hp').textContent = String(frame.player.hp);
  /** @type {HTMLMeterElement} */ ($('health')).value = frame.player.hp;
  /** @type {HTMLMeterElement} */ ($('stamina')).value = frame.stamina;
  buttons();
});
begin.addEventListener('click', () => controls.command('start'));
pause.addEventListener('click', () => controls.command(phase === 'paused' ? 'resume' : 'pause'));
for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => controls.action(button.getAttribute('data-action')));
}
const block = $('block');
block.addEventListener('pointerdown', (event) => {
  block.setPointerCapture(event.pointerId);
  controls.intent.block = true;
});
block.addEventListener('lostpointercapture', () => {
  controls.intent.block = false;
});

const stick = $('stick');
const knob = /** @type {HTMLElement} */ (stick.firstElementChild);
let finger = null;
function move(event) {
  if (finger !== event.pointerId) return;
  const box = stick.getBoundingClientRect();
  const radius = box.width * 0.31;
  const x = (event.clientX - box.left - box.width / 2) / radius;
  const z = (event.clientY - box.top - box.height / 2) / radius;
  const length = Math.max(1, Math.hypot(x, z));
  Object.assign(controls.intent, { x: x / length, z: z / length });
  knob.style.transform = `translate(${(x / length) * radius}px,${(z / length) * radius}px)`;
}
stick.addEventListener('pointerdown', (event) => {
  if (finger !== null) return;
  finger = event.pointerId;
  stick.setPointerCapture(finger);
  move(event);
});
stick.addEventListener('pointermove', move);
stick.addEventListener('lostpointercapture', () => {
  finger = null;
  knob.style.transform = '';
  Object.assign(controls.intent, { x: 0, z: 0 });
});
socket.connect();
