import { createBridge } from './bridge.js';
import { readRigConfig } from './rig-config.js';
import { fitPanel, loadGodot } from './web-shell.js';

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('aquarium'));
const status = document.getElementById('status');

/** @param {string} message */
function showStatus(message) {
  if (status.textContent !== message) status.textContent = message;
  status.hidden = !message;
}

async function start() {
  const { CONFIG } = await import('../common/config.js');
  const params = new URLSearchParams(location.search);
  const rig = readRigConfig(CONFIG, params.get('screen'));
  fitPanel(canvas, rig);

  const browser = /** @type {any} */ (window);
  const executable = './build/aquarium';
  const Engine = await loadGodot(executable);

  const socket = browser.io({ autoConnect: false });
  const diagnostics = params.has('debug') ? canvas.dataset : null;
  browser.liquidGalaxy = createBridge(socket, rig, showStatus, (count, zoom) => {
    if (!diagnostics) return;
    diagnostics.entities = String(count);
    diagnostics.zoom = String(zoom);
  });
  socket.connect();
  try {
    if (diagnostics) diagnostics.engine = 'starting';
    const engine = new Engine({ canvas, canvasResizePolicy: 0, executable });
    await engine.startGame();
    document.title = `LG Godot Aquarium · Screen ${rig.screenId}/${rig.screens}`;
    if (diagnostics) diagnostics.engine = 'started';
  } catch (error) {
    socket.disconnect();
    throw error;
  }
}

start().catch((error) => {
  console.error(error);
  showStatus(error.message);
});
