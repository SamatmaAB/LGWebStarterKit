const blank = () => ({ x: 0, y: 0, z: 0, yaw: -Math.PI / 2, pitch: 0, fire: false, boost: false });
const clampPitch = (value) => Math.max(-1.48, Math.min(1.48, value));

export function pilotControls(socket, slot, onStatus) {
  const key = `galaxy-defenders-pilot-${slot}`;
  const intent = blank();
  const look = { x: 0, y: 0 };
  let claimed = false;

  function clear() {
    const { yaw, pitch } = intent;
    Object.assign(intent, blank(), { yaw, pitch });
    look.x = look.y = 0;
    if (claimed) socket.volatile.emit('input', intent);
  }
  function turn(yaw, pitch) {
    intent.yaw = (intent.yaw + yaw) % (Math.PI * 2);
    intent.pitch = clampPitch(intent.pitch + pitch);
  }
  function join() {
    onStatus(false, 'Connecting pilot…');
    socket
      .timeout(2500)
      .emit('join', { slot, token: sessionStorage.getItem(key) }, (error, ack) => {
        if (!socket.connected) return;
        if (error || ack?.error) {
          onStatus(false, ack?.error || 'The pilot request timed out. Try again.');
          return;
        }
        claimed = true;
        sessionStorage.setItem(key, ack.token);
        onStatus(true, `Pilot ${slot} connected`);
      });
  }

  socket.on('connect', join);
  socket.on('disconnect', () => {
    claimed = false;
    clear();
    onStatus(false, 'Reconnecting pilot…');
  });
  const timer = setInterval(() => {
    if (!claimed) return;
    turn(look.x * 0.095, -look.y * 0.065);
    socket.volatile.emit('input', intent);
  }, 1000 / 30);
  addEventListener('blur', clear);
  addEventListener(
    'pagehide',
    () => {
      clearInterval(timer);
      clear();
    },
    { once: true }
  );

  return {
    intent,
    look,
    clear,
    turn,
    retry() {
      if (socket.connected && !claimed) join();
    },
    command(action) {
      if (claimed && socket.connected) socket.emit('command', action);
    }
  };
}

const KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'ControlLeft',
  'ControlRight',
  'KeyC',
  'ShiftLeft',
  'ShiftRight',
  'Enter',
  'Escape',
  'KeyR'
]);

export function flightControls(controls, phase, surface, { lockPointer = false } = {}) {
  const down = new Set();
  let lastEscape = -Infinity;
  let locked = false;
  function axes() {
    const held = (key) => +down.has(key);
    Object.assign(controls.intent, {
      x: held('KeyD') - held('KeyA'),
      z: held('KeyS') - held('KeyW'),
      y:
        held('Space') -
        Number(down.has('ControlLeft') || down.has('ControlRight') || down.has('KeyC')),
      boost: down.has('ShiftLeft') || down.has('ShiftRight')
    });
  }
  const pause = () => controls.command(phase() === 'paused' ? 'resume' : 'pause');
  addEventListener('keydown', (event) => {
    const control = event.target instanceof HTMLElement && event.target.closest('button, a');
    if (
      !KEYS.has(event.code) ||
      event.altKey ||
      event.metaKey ||
      (event.target instanceof HTMLElement &&
        event.target.closest('input, select, textarea, [contenteditable="true"]')) ||
      (control && event.code === 'Enter')
    )
      return;
    event.preventDefault();
    down.add(event.code);
    axes();
    if (event.repeat) return;
    if (event.code === 'Enter') controls.command('start');
    if (event.code === 'Escape' && performance.now() - lastEscape > 380) {
      lastEscape = performance.now();
      pause();
    }
    if (event.code === 'KeyR') controls.command('restart');
  });
  addEventListener('keyup', (event) => {
    if (down.delete(event.code)) axes();
  });
  addEventListener('blur', () => down.clear());
  if (lockPointer) {
    document.addEventListener('pointerlockchange', () => {
      const next = document.pointerLockElement === surface;
      if (locked && !next) {
        controls.intent.fire = false;
        if (phase() === 'running' && performance.now() - lastEscape > 380) {
          lastEscape = performance.now();
          pause();
        }
      }
      locked = next;
    });
  }
  surface.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse')
      controls.turn(event.movementX * 0.006, -event.movementY * 0.006);
  });
  surface.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    event.preventDefault();
    controls.intent.fire = true;
    if (lockPointer && phase() === 'running' && !locked) {
      try {
        Promise.resolve(surface.requestPointerLock?.()).catch(() => {});
      } catch {
        // Relative mouse events still work inside the surface without pointer capture.
      }
    }
  });
  addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse' && event.button === 0) controls.intent.fire = false;
  });
  addEventListener('pointercancel', () => {
    controls.intent.fire = false;
  });
}
