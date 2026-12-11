const neutral = () => ({ x: 0, z: 0, block: false });

export function createControls(socket, report) {
  const key = 'last-crossing-seat';
  const intent = neutral();
  let claimed = false;

  function send(event, value) {
    if (claimed && socket.connected) socket.emit(event, value);
  }
  function clear() {
    Object.assign(intent, neutral());
    if (claimed && socket.connected) socket.volatile.emit('input', intent);
  }
  function join() {
    report(false, 'Claiming the swordsman…');
    socket.timeout(2500).emit('join', { token: sessionStorage.getItem(key) }, (error, result) => {
      if (!socket.connected) return;
      if (error || !result?.token) {
        report(false, result?.error || 'Connection timed out. Reload to try again.');
        return;
      }
      claimed = true;
      sessionStorage.setItem(key, result.token);
      report(true, '');
    });
  }
  socket.on('connect', join);
  socket.on('disconnect', () => {
    claimed = false;
    clear();
    report(false, 'Reconnecting…');
  });
  const heartbeat = setInterval(() => {
    if (claimed) socket.volatile.emit('input', intent);
  }, 1000 / 30);
  addEventListener('blur', clear);
  addEventListener(
    'pagehide',
    () => {
      clear();
      clearInterval(heartbeat);
    },
    { once: true }
  );
  return {
    intent,
    action: (action) => send('action', action),
    command: (action) => send('command', action)
  };
}

const COMBAT = {
  KeyJ: 'light',
  KeyK: 'heavy',
  Space: 'dodge',
  KeyE: 'interact',
  KeyQ: 'heal'
};
const TRACKED = new Set([
  'KeyA',
  'KeyD',
  'KeyW',
  'KeyS',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'ShiftLeft',
  'ShiftRight',
  'Enter',
  'Escape',
  ...Object.keys(COMBAT)
]);

export function keyboard(controls, phase) {
  const down = new Set();
  const active = (...keys) => Number(keys.some((key) => down.has(key)));
  function refresh() {
    controls.intent.x = active('KeyD', 'ArrowRight') - active('KeyA', 'ArrowLeft');
    controls.intent.z = active('KeyS', 'ArrowDown') - active('KeyW', 'ArrowUp');
    controls.intent.block = Boolean(active('ShiftLeft', 'ShiftRight'));
  }
  addEventListener('keydown', (event) => {
    if (
      !TRACKED.has(event.code) ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      document.activeElement?.matches('input, textarea, select') ||
      (event.code === 'Enter' &&
        event.target instanceof HTMLElement &&
        event.target.closest('button, a'))
    )
      return;
    event.preventDefault();
    down.add(event.code);
    refresh();
    if (event.repeat) return;
    if (event.code === 'Enter') controls.command('start');
    if (event.code === 'Escape') controls.command(phase() === 'paused' ? 'resume' : 'pause');
    if (COMBAT[event.code]) controls.action(COMBAT[event.code]);
  });
  addEventListener('keyup', (event) => {
    if (down.delete(event.code)) refresh();
  });
  addEventListener('blur', () => down.clear());
}
