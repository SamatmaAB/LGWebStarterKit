import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { idleInput, readInput, SurvivalGame, TICK_HZ } from './simulation.js';

const SEAT_GRACE_MS = 15000;
const INPUT_EXPIRY_MS = 350;
const MAX_INPUT_HZ = 45;
const DISPLAY_ROOM = 'displays';
const CONTROLLER_ROOM = 'controllers';

export function attachDefenders(io, { worldWidth, worldHeight }) {
  const game = new SurvivalGame(worldWidth * 0.02, worldHeight * 0.02, randomUUID());
  const namespace = io.of('/defenders');
  const seats = new Map();
  const interval = 1000 / TICK_HZ;
  let last = performance.now();
  let debt = 0;
  let lastTimestamp = last;

  const occupied = () =>
    [...seats]
      .filter(([, seat]) => seat.socket)
      .map(([slot]) => slot)
      .sort();
  const snapshot = () => game.snapshot(lastTimestamp, occupied());

  const timer = setInterval(() => {
    const now = performance.now();
    debt = Math.min(debt + now - last, interval * 4);
    last = now;
    const inputs = new Map();
    for (const [slot, seat] of seats) {
      if (!seat.socket && now >= seat.expiresAt) seats.delete(slot);
      if (seat.socket && now - seat.inputAt <= INPUT_EXPIRY_MS) inputs.set(slot, seat.input);
    }
    let stepped = false;
    let updateControllers = false;
    while (debt >= interval) {
      debt -= interval;
      lastTimestamp = now - debt;
      game.step(inputs);
      stepped = true;
      updateControllers ||= game.tick % 2 === 0;
    }
    // A denser stream leaves more interpolation samples before the display deadline.
    if (stepped) {
      const state = snapshot();
      namespace.to(DISPLAY_ROOM).volatile.emit('snapshot', state);
      if (updateControllers) namespace.to(CONTROLLER_ROOM).volatile.emit('snapshot', state);
    }
  }, interval / 2);
  timer.unref();

  namespace.on('connection', (socket) => {
    socket.join(socket.handshake.query.view === 'display' ? DISPLAY_ROOM : CONTROLLER_ROOM);
    const seatForSocket = () =>
      seats.get(socket.data.slot)?.socket === socket.id ? seats.get(socket.data.slot) : undefined;

    socket.emit('snapshot', snapshot());
    socket.on('clock', (reply) => {
      if (typeof reply === 'function') reply(performance.now());
    });
    socket.on('join', (request, reply) => {
      if (typeof reply !== 'function') return;
      const slot = request?.slot;
      if (slot !== 1 && slot !== 2) return reply({ error: 'Choose Pilot 1 or Pilot 2.' });
      if (seatForSocket() && socket.data.slot !== slot)
        return reply({ error: 'This controller already has a pilot.' });
      const previous = seats.get(slot);
      const reclaim = previous && request.token === previous.token;
      if (previous && !reclaim && (previous.socket || previous.expiresAt > performance.now())) {
        return reply({ error: 'That pilot is already connected or reconnecting.' });
      }
      const token = reclaim ? previous.token : randomUUID();
      seats.set(slot, { token, socket: socket.id, input: idleInput(), inputAt: -Infinity });
      socket.data.slot = slot;
      if (game.phase === 'running' || game.phase === 'paused') game.addPilot(slot);
      reply({ slot, token });
    });
    socket.on('input', (intent) => {
      const seat = seatForSocket();
      const now = performance.now();
      if (!seat || now - seat.inputAt < 1000 / MAX_INPUT_HZ) return;
      seat.input = readInput(intent);
      seat.inputAt = now;
    });
    socket.on('command', (action) => {
      const slots = occupied();
      if (!seatForSocket() || socket.data.slot !== slots[0]) return;
      game.command(action, slots);
    });
    socket.on('disconnect', () => {
      const seat = seatForSocket();
      if (!seat) return;
      seat.socket = null;
      seat.input = idleInput();
      seat.expiresAt = performance.now() + SEAT_GRACE_MS;
      if (!occupied().length) game.command('pause', []);
    });
  });
}
