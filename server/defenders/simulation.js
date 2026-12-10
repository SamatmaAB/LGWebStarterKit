export const TICK_HZ = 30;
const DT = 1 / TICK_HZ;
const FLIGHT_HEIGHT = 14;
const MAX_HEALTH = 100;
const PLAYER_SPEED = 9;
const FIRE_TICKS = 6;
const BULLET_SPEED = 38;
const ENEMY_MAX = 48;

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const numeric = (n) => typeof n === 'number' && Number.isFinite(n);
const axis = (n) => (numeric(n) ? clamp(n, -1, 1) : 0);
const length = ({ x, y, z }) => Math.hypot(x, y, z);
const difference = (from, to) => ({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z });
const advance = (point, vector, factor) => ({
  x: point.x + vector.x * factor,
  y: point.y + vector.y * factor,
  z: point.z + vector.z * factor
});
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

export const idleInput = () => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: null,
  pitch: null,
  fire: false,
  boost: false
});

export function readInput(data) {
  return {
    x: axis(data?.x),
    y: axis(data?.y),
    z: axis(data?.z),
    yaw: numeric(data?.yaw) ? data.yaw % (Math.PI * 2) : null,
    pitch: numeric(data?.pitch) ? clamp(data.pitch, -1.48, 1.48) : null,
    fire: data?.fire === true,
    boost: data?.boost === true
  };
}

function pilot(id, x) {
  return {
    id,
    x,
    y: 6.5,
    z: 0,
    yaw: -Math.PI / 2,
    pitch: 0,
    boosting: false,
    hp: MAX_HEALTH,
    score: 0,
    shots: 0,
    hits: 0,
    lastShot: -FIRE_TICKS,
    lastDamage: -TICK_HZ
  };
}

export function sphereContact(point, motion, sphere, padding = 0) {
  const delta = difference(sphere, point);
  const radius = sphere.radius + padding;
  const c = dot(delta, delta) - radius * radius;
  if (c <= 0) return 0;
  const a = dot(motion, motion);
  const b = dot(delta, motion);
  const discriminant = b * b - a * c;
  if (!a || b >= 0 || discriminant < 0) return Infinity;
  const contact = (-b - Math.sqrt(discriminant)) / a;
  return contact <= 1 ? contact : Infinity;
}

function angles(vector) {
  return {
    yaw: Math.atan2(vector.z, vector.x),
    pitch: Math.atan2(vector.y, Math.hypot(vector.x, vector.z))
  };
}

export class SurvivalGame {
  constructor(width, depth, session) {
    this.width = width;
    this.depth = depth;
    this.height = FLIGHT_HEIGHT;
    this.session = session;
    this.tick = 0;
    this.epoch = 0;
    this.phase = 'lobby';
    this.asteroids = [
      { x: -width * 0.29, y: 3.6, z: -depth * 0.24, radius: 2.3 },
      { x: width * 0.28, y: 10.2, z: depth * 0.19, radius: 2.45 },
      { x: width * 0.39, y: 4.8, z: -depth * 0.28, radius: 1.45 },
      { x: -width * 0.4, y: 9.4, z: depth * 0.24, radius: 1.65 }
    ];
    this.resetArena([]);
  }

  resetArena(slots) {
    this.gameTick = 0;
    this.wave = 0;
    this.nextWave = 0;
    this.players = [];
    this.enemies = [];
    this.shots = [];
    this.events = [];
    this.serial = 0;
    this.teamScore = 0;
    this.camera = { x: 0, y: 6.6, z: 0, zoom: 1.02 };
    for (const slot of slots) this.addPilot(slot);
  }

  addPilot(slot) {
    if (!this.players.some((p) => p.id === slot))
      this.players.push(pilot(slot, slot === 1 ? -2 : 2));
  }

  command(action, slots) {
    const starts = action === 'start' && ['lobby', 'gameover'].includes(this.phase);
    if (starts || (action === 'restart' && this.phase !== 'lobby')) {
      this.epoch += 1;
      this.resetArena(slots);
      this.phase = 'running';
    } else if (action === 'pause' && this.phase === 'running') {
      this.phase = 'paused';
    } else if (action === 'resume' && this.phase === 'paused') {
      this.phase = 'running';
    }
  }

  event(kind, { x, y, z }, actor = 0) {
    this.events.push({ id: ++this.serial, tick: this.tick, kind, x, y, z, actor });
  }

  spawnWave() {
    this.wave += 1;
    this.nextWave = this.gameTick + TICK_HZ * 4;
    const count = Math.min(5 + this.wave * 2 + (this.players.length - 1) * 2, ENEMY_MAX);
    for (let i = 0; i < count; i += 1) {
      const face = (i + this.wave) % 6;
      const sign = face % 2 ? 1 : -1;
      const spread = (((i * 7 + this.wave * 3) % 19) - 9) / 10;
      const side = face < 2;
      const ends = face === 2 || face === 3;
      const brute = this.wave >= 3 && i % 5 === 0;
      this.enemies.push({
        id: ++this.serial,
        x: side ? sign * (this.width / 2 - 1.05) : this.width * 0.47 * spread,
        z: ends ? sign * (this.depth / 2 - 1.05) : -this.depth * 0.4 * spread,
        y: side || ends ? 1.6 + ((i * 3 + this.wave) % 10) : sign > 0 ? this.height - 1.1 : 1.1,
        yaw: 0,
        pitch: 0,
        hp: brute ? 3 : this.wave >= 5 ? 2 : 1,
        radius: brute ? 0.85 : 0.56,
        speed: Math.min(8, 2.9 + this.wave * 0.32) * (brute ? 0.72 : 1),
        attackTick: 0
      });
    }
  }

  move(actor, vector, padding) {
    // Resolve each axis in turn so the craft can slide along an obstruction.
    const limits = {
      x: [-this.width / 2 + padding, this.width / 2 - padding],
      y: [padding, this.height - padding],
      z: [-this.depth / 2 + padding, this.depth / 2 - padding]
    };
    for (const axis of ['x', 'y', 'z']) {
      const next = clamp(actor[axis] + vector[axis], ...limits[axis]);
      if (next === actor[axis]) continue;
      const blocked = this.asteroids.some((rock) => {
        const before = length(difference(rock, actor));
        const after = length(difference(rock, { ...actor, [axis]: next }));
        return after < rock.radius + padding && after <= before;
      });
      if (!blocked) actor[axis] = next;
    }
  }

  updatePilot(player, input) {
    if (player.hp <= 0) return;
    player.boosting = input.boost && length(input) > 0;
    const speed = (PLAYER_SPEED * (player.boosting ? 1.7 : 1) * DT) / Math.max(1, length(input));
    this.move(player, { x: input.x * speed, y: input.y * speed, z: input.z * speed }, 0.62);
    if (input.yaw !== null) player.yaw = input.yaw;
    if (input.pitch !== null) player.pitch = input.pitch;
    if (!input.fire || this.gameTick - player.lastShot < FIRE_TICKS) return;
    player.lastShot = this.gameTick;
    player.shots += 1;
    const direction = {
      x: Math.cos(player.yaw) * Math.cos(player.pitch),
      y: Math.sin(player.pitch),
      z: Math.sin(player.yaw) * Math.cos(player.pitch)
    };
    this.shots.push({
      id: ++this.serial,
      owner: player.id,
      ...advance(player, direction, 0.74),
      yaw: player.yaw,
      pitch: player.pitch,
      direction,
      expiry: this.gameTick + TICK_HZ * 2
    });
    this.event('fire', player, player.id);
  }

  updateShots() {
    this.shots = this.shots.filter((shot) => {
      if (
        this.gameTick >= shot.expiry ||
        Math.abs(shot.x) > this.width / 2 ||
        Math.abs(shot.z) > this.depth / 2 ||
        shot.y < 0 ||
        shot.y > this.height
      )
        return false;
      const motion = advance({ x: 0, y: 0, z: 0 }, shot.direction, BULLET_SPEED * DT);
      const cover = Math.min(
        ...this.asteroids.map((rock) => sphereContact(shot, motion, rock, 0.12))
      );
      let first = null;
      let closest = cover;
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0) continue;
        const contact = sphereContact(shot, motion, enemy, 0.17);
        if (contact < closest) {
          first = enemy;
          closest = contact;
        }
      }
      if (!first) {
        if (cover < Infinity) {
          this.event('hit', advance(shot, motion, cover), shot.owner);
          return false;
        }
        Object.assign(shot, advance(shot, motion, 1));
        return true;
      }
      first.hp -= 1;
      const player = this.players.find((p) => p.id === shot.owner);
      if (player) player.hits += 1;
      this.event(first.hp ? 'hit' : 'burst', first, shot.owner);
      if (!first.hp) {
        const points = first.radius > 0.6 ? 250 : 100;
        if (player) player.score += points;
        this.teamScore += points;
      }
      return false;
    });
    this.enemies = this.enemies.filter((enemy) => enemy.hp > 0);
  }

  updateEnemies() {
    for (const enemy of this.enemies) {
      let target = null;
      let distance = Infinity;
      for (const player of this.players) {
        if (player.hp <= 0) continue;
        const d = length(difference(enemy, player));
        if (d < distance) {
          target = player;
          distance = d;
        }
      }
      if (!target) break;
      const direction = difference(enemy, target);
      if (distance > enemy.radius + 0.65) {
        for (const rock of this.asteroids) {
          const away = difference(rock, enemy);
          const range = length(away);
          if (range >= rock.radius + 2.0 || range < 0.01) continue;
          const force = (1.4 * (rock.radius + 2.0 - range) * distance) / range;
          direction.x += away.x * force;
          direction.y += away.y * force * 0.7;
          direction.z += away.z * force;
          // A side bias keeps an agent from stalling directly behind a rock.
          direction.x += away.z * force * 0.7;
          direction.z -= away.x * force * 0.7;
        }
        const step = (enemy.speed * DT) / Math.max(0.01, length(direction));
        Object.assign(enemy, angles(direction));
        this.move(
          enemy,
          { x: direction.x * step, y: direction.y * step, z: direction.z * step },
          enemy.radius
        );
      } else if (this.gameTick >= enemy.attackTick && this.gameTick - target.lastDamage >= 10) {
        enemy.attackTick = this.gameTick + TICK_HZ;
        target.lastDamage = this.gameTick;
        target.hp = Math.max(0, target.hp - (enemy.radius > 0.6 ? 24 : 13));
        this.event('damage', target, target.id);
        if (!target.hp) this.event('burst', target, target.id);
      }
    }
  }

  step(inputs) {
    this.tick += 1;
    this.events = this.events.filter((event) => event.tick > this.tick - TICK_HZ);
    if (this.phase !== 'running') return;
    this.gameTick += 1;
    if (!this.enemies.length && this.gameTick >= this.nextWave) this.spawnWave();
    for (const player of this.players)
      this.updatePilot(player, inputs.get(player.id) ?? idleInput());
    this.updateShots();
    this.updateEnemies();
    if (this.players.every((player) => player.hp <= 0)) this.phase = 'gameover';
    const pulse = clamp((this.nextWave - this.gameTick) / (4 * TICK_HZ), 0, 1);
    this.camera.zoom = 1.0 + pulse * 0.025;
  }

  snapshot(time, occupied) {
    return {
      session: this.session,
      epoch: this.epoch,
      tick: this.tick,
      time,
      gameTime: this.gameTick * DT * 1000,
      phase: this.phase,
      wave: this.wave,
      score: this.teamScore,
      occupied,
      camera: { ...this.camera },
      arena: { width: this.width, depth: this.depth, height: this.height, rocks: this.asteroids },
      players: this.players.map(
        ({ id, x, y, z, yaw, pitch, boosting, hp, score, shots, hits }) => ({
          id,
          x,
          y,
          z,
          yaw,
          pitch,
          boosting,
          hp,
          score,
          shots,
          hits
        })
      ),
      enemies: this.enemies.map(({ id, x, y, z, yaw, pitch, radius, hp }) => ({
        id,
        x,
        y,
        z,
        yaw,
        pitch,
        radius,
        hp
      })),
      shots: this.shots.map(({ id, owner, x, y, z, yaw, pitch }) => ({
        id,
        owner,
        x,
        y,
        z,
        yaw,
        pitch
      })),
      events: this.events.slice()
    };
  }
}
