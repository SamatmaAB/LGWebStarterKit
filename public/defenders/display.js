import { readRigConfig } from '../godot/rig-config.js';
import { fitPanel, loadGodot } from '../godot/web-shell.js';
import { createTimedDisplay } from '../common/timed-display.js';
import { interpolateSurvival } from './presentation.js';
import { flightControls, pilotControls } from './input.js';

const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector('#arena'));
const connection = document.querySelector('#connection');
const pilotStatus = document.querySelector('#pilot-status');
const match = document.querySelector('#match');
const pilots = document.querySelector('#pilots');
const briefing = document.querySelector('#briefing');
const briefingText = document.querySelector('#briefing-text');
const sound = document.querySelector('#sound');
const controllerLink = document.querySelector('#controller-link');

function write(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
function showStatus(text) {
  write(connection, text);
  connection.toggleAttribute('hidden', !text);
}

async function start() {
  const { CONFIG } = await import('../common/config.js');
  const params = new URLSearchParams(location.search);
  const rig = readRigConfig(CONFIG, params.get('screen'));
  const scale = params.has('scale') ? Number(params.get('scale')) : 1;
  if (![0.25, 0.5, 1].includes(scale)) throw new Error('Use scale=0.25, 0.5 or 1.');
  fitPanel(canvas, rig, scale);
  const central = rig.screenId === Math.ceil(rig.screens / 2);
  const browser = /** @type {any} */ (window);
  const socket = browser.io('/defenders', { autoConnect: false, query: { view: 'display' } });
  const slot = Number(params.get('player'));
  let phase = 'lobby';
  let soundEnabled = false;
  let controls;
  const history = [];
  if (params.has('debug')) browser.defendersFrames = history;
  if (slot === 1 || slot === 2) {
    controls = pilotControls(socket, slot, (claimed, text) => {
      write(pilotStatus, claimed ? `P${slot} · WASD · Mouse · Space/Ctrl · Shift · Esc` : text);
    });
    flightControls(controls, () => phase, canvas, { lockPointer: true });
    controllerLink.toggleAttribute('hidden', true);
  }
  sound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    sound.setAttribute('aria-pressed', String(soundEnabled));
    write(sound, soundEnabled ? 'Sound on' : 'Sound off');
  });

  const debug = params.has('debug');
  const bridge = createTimedDisplay(
    socket,
    rig,
    (frame, status, projection) => {
      showStatus(status);
      if (!frame) return;
      phase = frame.phase;
      const survival = Math.floor(frame.gameTime / 1000);
      write(
        match,
        `Wave ${frame.wave} · ${frame.score.toLocaleString()} pts · ${Math.floor(survival / 60)}:${String(survival % 60).padStart(2, '0')}`
      );
      write(
        pilots,
        frame.players
          .map((p) => (p.hp > 0 ? `P${p.id} ${p.hp} HP · Alt ${p.y.toFixed(1)}` : `P${p.id} DOWN`))
          .join('  /  ')
      );
      briefing.toggleAttribute('hidden', phase === 'running' || !central);
      if (phase === 'lobby')
        write(
          briefingText,
          controls ? 'Press Enter to deploy.' : 'Connect a pilot and deploy from the controller.'
        );
      if (phase === 'paused')
        write(
          briefingText,
          controls ? 'Paused. Press P to resume.' : 'Paused. Resume from the controller.'
        );
      if (phase === 'gameover')
        write(
          briefingText,
          `Squad down · Wave ${frame.wave} · ${frame.score} points. ${controls ? 'Press Enter to try again.' : 'Deploy again from the controller.'}`
        );
      if (debug) {
        history.push({
          ...frame,
          projection: JSON.parse(projection),
          local: performance.timeOrigin + performance.now()
        });
        if (history.length > 180) history.shift();
      }
    },
    { interpolate: interpolateSurvival }
  );

  browser.liquidGalaxyMode = 'defenders';
  browser.galaxyDefenders = { ...bridge, debug, soundEnabled: () => soundEnabled };
  socket.connect();
  try {
    const executable = '/godot/build/aquarium';
    const Engine = await loadGodot(executable);
    const engine = new Engine({
      canvas,
      executable,
      canvasResizePolicy: 0
    });
    await engine.startGame();
    document.title = `Galaxy Defenders · Screen ${rig.screenId}/${rig.screens}`;
  } catch (error) {
    socket.disconnect();
    throw error;
  }
}

start().catch((error) => {
  console.error(error);
  showStatus(error.message);
});
