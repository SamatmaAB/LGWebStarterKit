import { describe, expect, it } from 'vitest';
import { Crossing, idleInput, readInput } from '../server/crossing/simulation.js';

function walk(game, count, input = idleInput()) {
  for (let i = 0; i < count; i++) game.step(input);
}

function running() {
  const game = new Crossing('test');
  game.command('start');
  return game;
}

describe('The Last Crossing authority', () => {
  it('validates movement and confines the player to the playable route', () => {
    expect(readInput({ x: '1', z: Infinity, block: 'yes' })).toEqual(idleInput());
    const game = running();
    game.player.x = -3;
    game.enemies[0].x = -34;
    game.enemies[1].x = -32;
    walk(game, 20, { x: 1, z: 1, block: false });
    expect(game.player.x).toBe(-2.4);
    expect(game.player.z).toBeLessThanOrEqual(3.9);
    expect(game.enemies.at(-1).kind).toBe('captain');
  });

  it('gives attacks anticipation and recovery and lets a heavy stagger a shield guard', () => {
    const game = running();
    const shield = game.enemies[1];
    game.player.x = shield.x - 1.8;
    game.player.z = shield.z;
    shield.cooldown = 1000;
    game.step(idleInput(), ['light']);
    walk(game, 5);
    expect(shield.hp).toBe(78);
    walk(game, 2);
    expect(game.events.some((event) => event.kind === 'parry')).toBe(true);
    expect(shield.hp).toBe(78);
    walk(game, 10);
    game.step(idleInput(), ['heavy']);
    walk(game, 11);
    expect(shield.hp).toBe(78);
    walk(game, 1);
    expect(shield.hp).toBe(30);
    expect(shield.stunned).toBeGreaterThan(game.gameTick);
    expect(game.stamina).toBeLessThan(100);
  });

  it('resolves blocks and dodge invulnerability on the server', () => {
    const game = running();
    const enemy = game.enemies[0];
    game.player.x = enemy.x - 1.5;
    game.player.z = enemy.z;
    enemy.facing = -1;
    game.begin(enemy, 'rush');
    walk(game, 13, { ...idleInput(), block: true });
    expect(game.player.hp).toBe(98);
    expect(game.stamina).toBe(87);

    enemy.x = game.player.x + 1.2;
    game.begin(enemy, 'rush');
    enemy.since -= 12;
    game.step({ x: -1, z: 0, block: false }, ['dodge']);
    expect(game.player.hp).toBe(98);
  });

  it('saves the shrine, restores it after defeat and finishes beyond the gate', () => {
    const game = running();
    game.enemies[0].hp = 0;
    game.enemies[1].hp = 0;
    game.player.x = 1;
    game.player.hp = 27;
    game.step(idleInput(), ['interact']);
    expect(game.player.hp).toBe(100);
    expect(game.flasks).toBe(1);
    game.player.hp = 30;
    game.step(idleInput(), ['heal']);
    expect(game.player.hp).toBe(75);
    expect(game.flasks).toBe(0);
    game.player.hp = 0;
    game.step();
    expect(game.phase).toBe('fallen');
    game.command('start');
    expect(game.phase).toBe('running');
    expect(game.epoch).toBe(2);
    expect(game.player.x).toBe(1);
    expect(game.enemies.slice(0, 2).map((enemy) => enemy.hp)).toEqual([0, 0]);
    game.enemies[2].hp = 0;
    game.player.x = 32.2;
    game.step();
    expect(game.phase).toBe('won');
  });

  it('pauses gameplay while the presentation clock continues', () => {
    const game = running();
    walk(game, 4);
    game.command('pause');
    walk(game, 2);
    expect(game.tick).toBe(6);
    expect(game.gameTick).toBe(4);
    game.command('resume');
    walk(game, 1);
    expect(game.gameTick).toBe(5);
  });
});
