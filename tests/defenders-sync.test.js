import { describe, expect, it } from 'vitest';
import { ServerClock, SnapshotBuffer } from '../public/common/snapshot-timeline.js';
import { interpolateSurvival } from '../public/defenders/presentation.js';

const frame = (tick, time, overrides = {}) => ({
  session: 'server',
  epoch: 1,
  tick,
  time,
  gameTime: time,
  camera: { x: tick, y: 4 + tick, z: 0, zoom: 1 },
  players: [{ id: 1, x: tick, y: tick * 3, z: 0, yaw: tick % 2 ? 3.1 : -3.1, pitch: tick / 5 }],
  enemies: [],
  shots: [],
  events: [],
  ...overrides
});

describe('display timeline', () => {
  it('uses the low-RTT clock sample and slews corrections without rewinding', () => {
    const clock = new ServerClock();
    expect(clock.read(0)).toBeUndefined();
    clock.observe(0, 300, 1000);
    expect(clock.read(400)).toBe(1250);
    clock.observe(405, 415, 1000);
    expect(clock.read(416)).toBeCloseTo(1264.4);
    expect(clock.read(3416)).toBeCloseTo(4006);
  });

  it('interpolates different arrivals to the same actor pose and uses the shortest turn', () => {
    const a = new SnapshotBuffer({ delay: 200 });
    const b = new SnapshotBuffer({ delay: 200 });
    for (const state of [frame(1, 100), frame(2, 200)]) a.push(state);
    for (const state of [frame(2, 200), frame(1, 100)]) b.push(state);
    expect(b.push(frame(2, 200))).toBe(false);
    const first = interpolateSurvival(a.bracket(350));
    expect(first).toEqual(interpolateSurvival(b.bracket(350)));
    expect(first.camera.x).toBe(1.5);
    expect(first.players[0].x).toBe(1.5);
    expect(first.players[0].y).toBe(4.5);
    expect(first.players[0].pitch).toBeCloseTo(0.3);
    expect(first.players[0].yaw).toBeCloseTo(Math.PI);
    expect(first.renderTick).toBe(1.5);
    expect(b.bracket(340).time).toBe(150);
  });

  it('holds across a large gap and does not blend between epochs', () => {
    const buffer = new SnapshotBuffer({ delay: 100 });
    buffer.push(frame(1, 100));
    buffer.push(frame(2, 800));
    expect(buffer.bracket(601).time).toBe(100);
    expect(buffer.bracket(5000).time).toBe(800);
    buffer.push(frame(3, 810, { epoch: 2 }));
    expect(buffer.push(frame(100, 820, { epoch: 1 }))).toBe(false);
    expect(buffer.push(frame(1, 20, { session: 'another' }))).toBe(false);
    expect(buffer.bracket(5001).left.epoch).toBe(2);
  });

  it('bounds the queue without consuming snapshots before their presentation time', () => {
    const buffer = new SnapshotBuffer({ delay: 220 });
    for (let i = 0; i < 70; i++) buffer.push(frame(i, 10 * i));
    expect(buffer.frames).toHaveLength(48);
    expect(buffer.bracket(400)).toBeNull();
    expect(buffer.bracket(450).left.tick).toBe(23);
  });
});
