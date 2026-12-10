import { describe, expect, it } from 'vitest';
import {
  idleInput,
  readInput,
  sphereContact,
  SurvivalGame
} from '../server/defenders/simulation.js';

function run(game, ticks, inputs = new Map()) {
  for (let i = 0; i < ticks; i++) game.step(inputs);
}

describe('Galaxy Defenders authority', () => {
  it('sanitizes controller values and normalizes boost in all three axes', () => {
    expect(
      readInput({ x: '1', y: 2, z: Infinity, yaw: 0.2, pitch: -4, fire: 1, boost: true })
    ).toEqual({
      x: 0,
      y: 1,
      z: 0,
      yaw: 0.2,
      pitch: -1.48,
      fire: false,
      boost: true
    });
    const game = new SurvivalGame(64.8, 38.4, 'server');
    game.command('start', [1, 2]);
    const a = { ...idleInput(), x: 1, y: 1, z: 1, boost: true };
    const b = { ...idleInput(), x: -1, y: -1, z: -1 };
    run(
      game,
      9,
      new Map([
        [1, a],
        [2, b]
      ])
    );
    expect(
      Math.hypot(game.players[0].x + 2, game.players[0].y - 6.5, game.players[0].z)
    ).toBeCloseTo(4.59);
    expect(
      Math.hypot(game.players[1].x - 2, game.players[1].y - 6.5, game.players[1].z)
    ).toBeCloseTo(2.7);
    expect(game.players[0].boosting).toBe(true);
    expect(game.players[0].y).toBeGreaterThan(game.players[1].y);
  });

  it('uses the first true 3D ray/sphere contact, rejecting an altitude miss', () => {
    const origin = { x: 0, y: 0, z: 0 };
    const forward = { x: 3, y: 0, z: 0 };
    expect(sphereContact(origin, forward, { x: 1, y: 1.01, z: 0, radius: 1 })).toBe(Infinity);
    expect(sphereContact(origin, forward, { x: 2, y: 0, z: 0, radius: 0.5 })).toBe(0.5);
    expect(sphereContact(origin, forward, { x: 2, y: 0, z: 1, radius: 1 })).toBeCloseTo(2 / 3);
  });

  it('scores a pitched shot and leaves a drone outside its trajectory alive', () => {
    const game = new SurvivalGame(64.8, 38.4, 'server');
    game.command('start', [1, 2]);
    game.wave = 1;
    game.nextWave = 1000;
    const enemy = { z: 0, yaw: 0, pitch: 0, radius: 0.28, hp: 1, speed: 0, attackTick: 1000 };
    game.enemies = [
      { ...enemy, id: 10, x: 3.15, y: 5.0 },
      { ...enemy, id: 11, x: 3.15, y: 7.65 }
    ];
    run(game, 1, new Map([[2, { ...idleInput(), fire: true, yaw: 0, pitch: Math.PI / 4 }]]));
    expect(game.enemies.map(({ id }) => id)).toEqual([10]);
    expect(game.players.map(({ score }) => score)).toEqual([0, 100]);
    expect(game.players[1].hits).toBe(1);
    expect(game.events.map(({ kind }) => kind)).toEqual(['fire', 'burst']);
  });

  it('blocks craft and gunfire with a floating asteroid', () => {
    const game = new SurvivalGame(64.8, 38.4, 'server');
    game.command('start', [1]);
    game.wave = 1;
    game.nextWave = 1000;
    game.asteroids = [{ x: 0, y: 6.5, z: 0, radius: 0.75 }];
    game.enemies = [{ id: 12, x: 6, y: 6.5, z: 0, hp: 1, radius: 0.5, speed: 0, attackTick: 0 }];
    run(game, 8, new Map([[1, { ...idleInput(), x: 1, fire: true, yaw: 0, pitch: 0 }]]));
    expect(game.players[0].x).toBeLessThan(-1.37);
    expect(game.players[0].hits).toBe(0);
    expect(game.enemies[0].hp).toBe(1);
    expect(game.events.some((event) => event.kind === 'hit')).toBe(true);
  });

  it('advances waves, pauses damage and starts a new epoch after defeat', () => {
    const game = new SurvivalGame(21.6, 38.4, 'server');
    game.command('start', [1]);
    const epoch = game.epoch;
    run(game, 1);
    expect(game.wave).toBe(1);
    expect(new Set(game.enemies.map(({ y }) => Math.round(y))).size).toBeGreaterThan(3);
    const count = game.enemies.length;
    game.enemies = [];
    run(game, 121);
    expect(game.wave).toBe(2);
    expect(game.enemies.length).toBeGreaterThan(count);
    const player = game.players[0];
    game.enemies = [
      {
        id: 12,
        x: player.x,
        y: player.y,
        z: player.z,
        yaw: 0,
        hp: 1,
        radius: 0.56,
        speed: 0,
        attackTick: 0
      }
    ];
    run(game, 15);
    expect(player.hp).toBe(87);
    game.command('pause', [1]);
    const paused = game.gameTick;
    run(game, 60);
    expect(game.gameTick).toBe(paused);
    game.command('resume', [1]);
    run(game, 240);
    expect(game.phase).toBe('gameover');
    const previous = game.tick;
    game.command('restart', [1]);
    run(game, 1);
    expect(game.epoch).toBe(epoch + 1);
    expect(game.tick).toBe(previous + 1);
    expect(game.phase).toBe('running');
    expect(game.players[0].hp).toBe(100);
  });
});
