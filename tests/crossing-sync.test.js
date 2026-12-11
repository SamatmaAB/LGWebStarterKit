import { describe, expect, it } from 'vitest';
import { ServerClock, SnapshotBuffer } from '../public/common/snapshot-timeline.js';
import { interpolateCrossing } from '../public/crossing/presentation.js';

const packet = (tick, time, extra = {}) => ({
  session: 'crossing',
  epoch: 1,
  tick,
  time,
  gameTick: tick,
  camera: { x: tick },
  player: { id: 1, x: tick, z: tick * 0.5, action: tick === 1 ? 'idle' : 'heavy' },
  enemies: [{ id: 2, x: 3 - tick, z: 0 }],
  ...extra
});

describe('crossing presentation time', () => {
  it('uses the low-RTT probe and slews the estimate', () => {
    const clock = new ServerClock();
    clock.observe(0, 100, 150);
    expect(clock.read(200)).toBe(300);
    clock.observe(205, 215, 300);
    expect(clock.read(220)).toBe(318);
  });

  it('shares positions, camera, and animation time with out-of-order delivery', () => {
    const a = new SnapshotBuffer({ delay: 200 });
    const b = new SnapshotBuffer({ delay: 200 });
    const left = packet(1, 100),
      right = packet(2, 200);
    for (const p of [left, right]) a.push(p);
    for (const p of [right, left]) b.push(p);
    expect(b.push(right)).toBe(false);
    const frame = interpolateCrossing(a.bracket(350));
    expect(frame).toEqual(interpolateCrossing(b.bracket(350)));
    expect(frame.player).toMatchObject({ x: 1.5, z: 0.75, action: 'idle' });
    expect(frame.camera.x).toBe(1.5);
    expect(frame.gameTick).toBe(1.5);
    expect(interpolateCrossing(b.bracket(400)).player.action).toBe('heavy');
  });

  it('holds long gaps, bounds history, and never blends between attempts', () => {
    const buffer = new SnapshotBuffer({ delay: 100 });
    buffer.push(packet(1, 100));
    buffer.push(packet(2, 800));
    expect(buffer.bracket(600).time).toBe(100);
    buffer.push(packet(3, 810, { epoch: 2 }));
    expect(buffer.push(packet(4, 820))).toBe(false);
    expect(buffer.bracket(1000).left.epoch).toBe(2);
    for (let i = 4; i < 70; i++) buffer.push(packet(i, 810 + i * 10, { epoch: 2 }));
    expect(buffer.frames).toHaveLength(48);
  });
});
