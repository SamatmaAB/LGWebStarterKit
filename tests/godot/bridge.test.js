import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { createBridge } from '../../public/godot/bridge.js';

it('applies the common timeline to aquarium snapshots and starts fresh on reconnect', () => {
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] });
  try {
    const socket = Object.assign(new EventEmitter(), {
      timeout() {
        return this;
      }
    });
    socket.on('clock', (reply) => reply(null, performance.now()));
    const status = vi.fn();
    const frame = vi.fn();
    const rig = {
      screenId: 2,
      screens: 5,
      screenWidth: 1080,
      screenHeight: 1920,
      worldWidth: 5400,
      worldHeight: 1920
    };
    const bridge = createBridge(socket, rig, status, frame);
    const packet = (tick, time, x) => ({
      session: 'aquarium',
      epoch: 1,
      tick,
      time,
      camera: { x, y: 0, z: 0 },
      settings: { cameraZoom: 2.5 },
      objects: [{ id: 1, x, y: 0, z: 0 }]
    });
    socket.emit('connect');
    socket.emit('state-update', packet(1, 30, 0));
    socket.emit('state-update', packet(2, 130, 10));
    expect(bridge.takeSnapshot()).toBe('');
    expect(JSON.parse(bridge.ready())).toEqual(rig);
    vi.advanceTimersByTime(300);
    const pose = JSON.parse(bridge.takeSnapshot());
    expect(pose.objects[0].x).toBeCloseTo(5);
    expect(pose.camera.x).toBeCloseTo(5);
    expect(bridge.takeSnapshot()).toBe('');
    bridge.didApplySnapshot(1, 2.5);
    expect(frame).toHaveBeenCalledWith(1, 2.5);

    socket.emit('disconnect');
    expect(status).toHaveBeenLastCalledWith('Connection lost. Rejoining…');
    expect(bridge.takeSnapshot()).toBe('');
    socket.emit('connect');
    socket.emit('state-update', packet(3, 310, 12));
    expect(bridge.takeSnapshot()).toBe('');
    vi.advanceTimersByTime(240);
    expect(JSON.parse(bridge.takeSnapshot()).objects[0].x).toBe(12);
    socket.emit('disconnect');
  } finally {
    vi.useRealTimers();
  }
});
