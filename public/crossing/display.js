import { readRigConfig } from '../godot/rig-config.js';
import { fitPanel, fitWindow, loadGodot } from '../godot/web-shell.js';
import { createTimedDisplay } from '../common/timed-display.js';
import { interpolateCrossing } from './presentation.js';
import { createControls, keyboard } from './input.js';

const $ = (id) => document.getElementById(id);
const canvas = /** @type {HTMLCanvasElement} */ ($('arena'));
const text = (name, value) => {
  if ($(name).textContent !== value) $(name).textContent = value;
};
const hide = (name, hidden) => {
  if ($(name).hidden !== hidden) $(name).hidden = hidden;
};
const value = (id, n) => {
  const meter = /** @type {HTMLMeterElement} */ ($(id));
  if (meter.value !== n) meter.value = n;
};
const show = (message) => {
  text('notice', message);
  hide('notice', !message);
};

const cards = {
  lobby: [
    'The Last Crossing',
    'The pass is sealed. Reach the shrine, defeat the gate captain, and open the road.',
    'Begin crossing'
  ],
  paused: ['A moment of rest', 'The crossing awaits.', 'Resume'],
  fallen: ['You fell', 'Rise and try the crossing again.', 'Try again'],
  won: [
    'The road is open',
    'The gate captain has fallen. You have crossed the pass.',
    'Cross again'
  ]
};

async function start() {
  const { CONFIG } = await import('../common/config.js');
  const params = new URLSearchParams(location.search);
  const rig = readRigConfig(CONFIG, params.get('screen'));
  const scale = params.has('scale') ? Number(params.get('scale')) : 1;
  if (![0.25, 0.5, 1].includes(scale)) throw new Error('Use scale=0.25, 0.5 or 1.');
  const fit = params.get('fit') ?? 'portrait';
  if (fit !== 'portrait' && fit !== 'window') throw new Error('Use fit=portrait or fit=window.');
  if (fit === 'window') {
    document.body.classList.add('window-fit');
    fitWindow(canvas, scale);
  } else {
    fitPanel(canvas, rig, scale);
  }
  const driver = params.get('play') === '1';
  const primary = rig.screenId === Math.ceil(rig.screens / 2);
  const localLink = new URL(location.href);
  localLink.searchParams.set('play', '1');
  $('take').setAttribute('href', localLink.href);
  hide('take', driver);
  hide('controller', driver);
  const browser = /** @type {any} */ (window);
  const socket = browser.io('/crossing', { autoConnect: false, query: { view: 'display' } });
  let phase = 'lobby';
  let claimed = false;
  let sound = false;
  const debug = params.has('debug');
  const history = [];
  if (debug) browser.crossingFrames = history;
  if (driver) {
    const controls = createControls(socket, (ready, message) => {
      claimed = ready;
      text('pilot', message);
      hide('begin', !ready);
      hide('controls', !ready);
    });
    keyboard(controls, () => phase);
    $('begin').addEventListener('click', () =>
      controls.command(phase === 'paused' ? 'resume' : 'start')
    );
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button === 0 || event.button === 2)
        controls.action(event.button === 0 ? 'light' : 'heavy');
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  $('sound').addEventListener('click', () => {
    sound = !sound;
    $('sound').setAttribute('aria-pressed', String(sound));
    text('sound', sound ? 'Sound on' : 'Sound off');
  });
  const bridge = createTimedDisplay(
    socket,
    rig,
    (frame, status, projection) => {
      show(status);
      if (!frame) return;
      phase = frame.phase;
      const running = phase === 'running';
      hide('hud', !running || !primary);
      hide('briefing', running || (!primary && !driver));
      if (running && primary) {
        const atShrine = frame.courtyard && !frame.checkpoint && Math.abs(frame.player.x - 1) < 2.3;
        text('objective', atShrine && driver ? 'Rest at the shrine · E' : frame.objective);
        text('hp', String(frame.player.hp));
        text('flasks', frame.flasks ? 'Q flask' : '');
        value('health', frame.player.hp);
        value('stamina', frame.stamina);
      }
      const captain = frame.enemies.at(-1);
      const showBoss = primary && running && captain.hp > 0 && frame.player.x > 13;
      hide('boss', !showBoss);
      if (showBoss) value('captain', captain.hp);
      const card = cards[phase];
      if (card && (primary || driver)) {
        text('title', card[0]);
        text(
          'briefing-text',
          phase === 'fallen' && frame.checkpoint
            ? 'Your journey continues at the courtyard shrine.'
            : card[1]
        );
        text('begin', card[2]);
        hide('begin', !claimed);
      }
      if (debug) {
        history.push({
          ...frame,
          projection: JSON.parse(projection),
          local: performance.timeOrigin + performance.now()
        });
        if (history.length > 120) history.shift();
      }
    },
    { interpolate: interpolateCrossing, delay: 150 }
  );

  browser.liquidGalaxyMode = 'crossing';
  browser.lastCrossing = {
    ...bridge,
    debug,
    fitWindow: fit === 'window',
    soundEnabled: () => sound
  };
  socket.connect();
  try {
    const executable = '/godot/build/aquarium';
    const Engine = await loadGodot(executable);
    const engine = new Engine({ canvas, executable, canvasResizePolicy: 0, focusCanvas: false });
    await engine.startGame();
    document.title = `The Last Crossing · Screen ${rig.screenId}/${rig.screens}`;
  } catch (error) {
    socket.disconnect();
    throw error;
  }
}

start().catch((error) => {
  console.error(error);
  show(error.message);
});
