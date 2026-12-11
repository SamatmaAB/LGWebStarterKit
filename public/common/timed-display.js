import { PRESENTATION_DELAY_MS, ServerClock, SnapshotBuffer } from './snapshot-timeline.js';

export function createTimedDisplay(
  socket,
  rig,
  renderHud,
  { event = 'snapshot', interpolate, delay = PRESENTATION_DELAY_MS }
) {
  let clock = new ServerClock();
  let buffer = new SnapshotBuffer({ delay });
  let ready = false;
  let connected = false;
  let stale = false;
  let generation = 0;
  let heartbeat;
  let previousTime = -Infinity;
  let previousEpoch = -1;

  function ping() {
    const stamp = generation;
    const sent = performance.now();
    socket.timeout(2000).emit('clock', (error, serverTime) => {
      if (!error && stamp === generation) clock.observe(sent, performance.now(), serverTime);
    });
  }

  socket.on('connect', () => {
    generation += 1;
    clock = new ServerClock();
    buffer = new SnapshotBuffer({ delay });
    previousTime = -Infinity;
    previousEpoch = -1;
    connected = true;
    stale = false;
    renderHud(null, 'Synchronizing with the server…');
    ping();
    heartbeat = setInterval(ping, 1000);
  });
  socket.on('disconnect', () => {
    generation += 1;
    connected = false;
    clearInterval(heartbeat);
    renderHud(null, 'Connection lost. Rejoining…');
  });
  socket.on('connect_error', () => renderHud(null, 'Waiting for the server…'));
  socket.on(event, (frame) => {
    if (connected) buffer.push(frame);
  });

  let pendingFrame;
  return {
    ready() {
      ready = true;
      return JSON.stringify(rig);
    },
    takeFrame() {
      if (!ready || !connected) return '';
      const bracket = buffer.bracket(clock.read(performance.now()));
      if (!bracket) return '';
      if (bracket.target - bracket.time > 300 && !stale) {
        renderHud(null, 'Waiting for fresh game state…');
        stale = true;
      }
      if (bracket.time === previousTime && bracket.left.epoch === previousEpoch) return '';
      previousTime = bracket.time;
      previousEpoch = bracket.left.epoch;
      pendingFrame = interpolate(bracket);
      return JSON.stringify(pendingFrame);
    },
    didPresent(projection = '') {
      if (!pendingFrame) return;
      stale = pendingFrame.target - pendingFrame.presentationTime > 300;
      renderHud(pendingFrame, stale ? 'Waiting for fresh game state…' : '', projection);
      pendingFrame = undefined;
    }
  };
}
