export const TICK_HZ = 30;
const START = -32;
const SHRINE = 1;
const GATE = -2.4;
const EXIT = 32;

const MOVES = {
  light: { duration: 15, impact: 6, cost: 12, range: 2.55, damage: 27 },
  heavy: { duration: 26, impact: 12, cost: 26, range: 3.0, damage: 48 },
  dodge: { duration: 13, cost: 18 },
  guard: { duration: 28, impact: 16, range: 2.3, damage: 18 },
  rush: { duration: 25, impact: 13, range: 2.3, damage: 15 },
  sweep: { duration: 42, impact: 24, range: 4.25, damage: 32 },
  lunge: { duration: 32, impact: 18, range: 3.4, damage: 25 }
};

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const axis = (v) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, -1, 1) : 0);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const idleInput = () => ({ x: 0, z: 0, block: false });
export function readInput(data) {
  return { x: axis(data?.x), z: axis(data?.z), block: data?.block === true };
}

function fighter(id, kind, x, z, hp) {
  return {
    id,
    kind,
    x,
    z,
    hp,
    maxHp: hp,
    facing: kind === 'player' ? 1 : -1,
    action: 'idle',
    since: 0,
    moving: false,
    cooldown: 0,
    stunned: 0
  };
}

export class Crossing {
  constructor(session) {
    this.session = session;
    this.tick = 0;
    this.epoch = 0;
    this.phase = 'lobby';
    this.reset(false);
  }

  reset(checkpoint) {
    this.gameTick = 0;
    this.checkpoint = checkpoint;
    this.courtyardAt = checkpoint ? -30 : 0;
    this.reachedCourtyard = checkpoint;
    this.gateAt = 0;
    this.player = fighter(1, 'player', checkpoint ? SHRINE : START, 1.2, 100);
    this.stamina = 100;
    this.flasks = checkpoint ? 1 : 0;
    this.camera = { x: this.player.x + 2.1 };
    this.enemies = [
      fighter(2, 'scout', -20, 0.15, checkpoint ? 0 : 52),
      fighter(3, 'shield', -10.1, -1.0, checkpoint ? 0 : 78),
      fighter(4, 'captain', 22.3, 0.2, 164)
    ];
    // Keep maximum health meaningful for enemies already defeated at the checkpoint.
    this.enemies[0].maxHp = 52;
    this.enemies[1].maxHp = 78;
    this.events = [];
    this.serial = 0;
  }

  command(action) {
    if (action === 'start' && ['lobby', 'fallen', 'won'].includes(this.phase)) {
      this.epoch += 1;
      this.reset(this.phase === 'fallen' && this.checkpoint);
      this.phase = 'running';
    } else if (action === 'restart' && this.phase !== 'running') {
      this.epoch += 1;
      this.reset(false);
      this.phase = 'running';
    } else if (action === 'pause' && this.phase === 'running') {
      this.phase = 'paused';
    } else if (action === 'resume' && this.phase === 'paused') {
      this.phase = 'running';
    }
  }

  event(kind, actor) {
    this.events.push({ id: ++this.serial, tick: this.tick, kind, x: actor.x, z: actor.z });
  }

  get courtyardCleared() {
    return this.enemies[0].hp === 0 && this.enemies[1].hp === 0;
  }

  move(actor, dx, dz) {
    const maxX =
      actor.kind !== 'player'
        ? 35
        : !this.courtyardCleared
          ? GATE
          : this.enemies[2].hp > 0
            ? 30.45
            : 35;
    const x = clamp(actor.x + dx, -35, maxX);
    const bridge = x >= 13.5;
    const z = clamp(actor.z + dz, bridge ? -1.85 : -3.4, bridge ? 1.85 : 3.9);
    if (
      actor.kind === 'player' &&
      actor.action !== 'dodge' &&
      this.enemies.some((enemy) => {
        const next = Math.hypot(enemy.x - x, enemy.z - z);
        return enemy.hp > 0 && next < 0.67 && next < distance(enemy, actor);
      })
    )
      return;
    actor.x = x;
    actor.z = z;
  }

  begin(actor, action) {
    actor.action = action;
    actor.since = this.gameTick;
  }

  active(actor) {
    const move = MOVES[actor.action];
    return move && this.gameTick - actor.since < move.duration;
  }

  inSwordArc(actor, target, range) {
    const d = distance(actor, target);
    return (
      d <= range &&
      (target.x - actor.x) * actor.facing >= -0.2 &&
      Math.abs(target.z - actor.z) < range * 0.83
    );
  }

  playerHit() {
    const player = this.player;
    const move = MOVES[player.action];
    for (const enemy of this.enemies) {
      if (!enemy.hp || !this.inSwordArc(player, enemy, move.range)) continue;
      const shielded =
        enemy.kind === 'shield' &&
        enemy.action === 'idle' &&
        this.gameTick >= enemy.stunned &&
        (player.x - enemy.x) * enemy.facing >= 0;
      if (shielded && player.action === 'light') {
        this.event('parry', enemy);
        continue;
      }
      enemy.hp = Math.max(0, enemy.hp - move.damage);
      if (enemy.kind !== 'captain' || player.action === 'heavy') {
        enemy.stunned = this.gameTick + (shielded ? 43 : 13);
        this.begin(enemy, 'hurt');
      }
      this.event(enemy.hp ? 'hit' : 'fall', enemy);
      if (!enemy.hp) {
        if (enemy.kind === 'captain') this.gateAt = this.gameTick;
        else if (this.courtyardCleared) this.courtyardAt = this.gameTick;
      }
    }
  }

  turnTowardThreat(player) {
    let closest = 3.8;
    for (const enemy of this.enemies) {
      if (!enemy.hp || Math.abs(enemy.x - player.x) < 0.045) continue;
      const range = distance(player, enemy);
      if (range >= closest) continue;
      closest = range;
      player.facing = Math.sign(enemy.x - player.x);
    }
  }

  updatePlayer(input, requests) {
    const p = this.player;
    p.moving = false;
    const age = this.gameTick - p.since;
    if (this.active(p)) {
      if (p.action === 'dodge') this.move(p, p.rollX * 0.36, p.rollZ * 0.36);
      else if (age === MOVES[p.action].impact) this.playerHit();
      return;
    }

    for (const request of requests) {
      if (
        request === 'interact' &&
        this.courtyardCleared &&
        !this.checkpoint &&
        Math.abs(p.x - SHRINE) < 2.3
      ) {
        this.checkpoint = true;
        this.flasks = 1;
        p.hp = 100;
        this.stamina = 100;
        this.event('shrine', p);
      }
      if (request === 'heal' && this.flasks && p.hp < 100) {
        this.flasks -= 1;
        p.hp = Math.min(100, p.hp + 45);
        this.event('shrine', p);
      }
    }

    const action = requests.find((key) => ['light', 'heavy', 'dodge'].includes(key));
    if (input.x) p.facing = Math.sign(input.x);
    if (action && this.stamina >= MOVES[action].cost) {
      if (!input.x && action !== 'dodge') this.turnTowardThreat(p);
      this.stamina -= MOVES[action].cost;
      if (action === 'dodge') {
        const length = Math.hypot(input.x, input.z);
        p.rollX = length ? input.x / length : p.facing;
        p.rollZ = length ? input.z / length : 0;
      }
      this.begin(p, action);
      this.event(action, p);
      return;
    }

    const next = input.block && this.stamina > 0 ? 'block' : 'idle';
    if (next === 'block' && !input.x) this.turnTowardThreat(p);
    if (p.action !== next) this.begin(p, next);
    const length = Math.max(1, Math.hypot(input.x, input.z));
    const speed = next === 'block' ? 0.073 : 0.19;
    p.moving = Boolean(input.x || input.z);
    this.move(p, (input.x * speed) / length, (input.z * speed) / length);
    if (next === 'idle') this.stamina = Math.min(100, this.stamina + 0.98);
  }

  checkStrike(enemy, move) {
    const p = this.player;
    if (
      !this.inSwordArc(enemy, p, move.range) ||
      (p.action === 'dodge' && this.gameTick - p.since < 10)
    )
      return;
    if (p.action === 'block' && (enemy.x - p.x) * p.facing >= 0 && this.stamina >= 13) {
      this.stamina -= 13;
      p.hp = Math.max(0, p.hp - 2);
      this.event('parry', p);
    } else {
      p.hp = Math.max(0, p.hp - move.damage);
      this.event('hurt', p);
    }
  }

  updateEnemy(enemy) {
    enemy.moving = false;
    if (!enemy.hp || this.gameTick < enemy.stunned) return;
    const p = this.player;
    const d = distance(enemy, p);
    if (this.active(enemy)) {
      const move = MOVES[enemy.action];
      if (this.gameTick - enemy.since === move.impact) this.checkStrike(enemy, move);
      return;
    }
    if (enemy.action !== 'idle') this.begin(enemy, 'idle');
    const limit = enemy.kind === 'captain' ? 12.5 : 8.6;
    if (d > limit || (enemy.kind === 'captain' && !this.courtyardCleared)) return;
    enemy.facing = Math.sign(p.x - enemy.x) || enemy.facing;
    const captain = enemy.kind === 'captain';
    const attack = captain
      ? enemy.hp <= 82 && Math.floor(this.gameTick / 35) % 2
        ? 'lunge'
        : 'sweep'
      : enemy.kind === 'shield'
        ? 'guard'
        : 'rush';
    if (d <= MOVES[attack].range * 0.83 && Math.abs(enemy.z - p.z) < 1.55) {
      if (this.gameTick >= enemy.cooldown) {
        this.begin(enemy, attack);
        enemy.cooldown = this.gameTick + MOVES[attack].duration + (captain ? 17 : 23);
        this.event('warning', enemy);
      }
    } else {
      const speed =
        (enemy.kind === 'scout' ? 0.124 : captain && enemy.hp <= 82 ? 0.112 : 0.079) /
        Math.max(d, 0.01);
      enemy.moving = true;
      this.move(enemy, (p.x - enemy.x) * speed, (p.z - enemy.z) * speed);
    }
  }

  step(input = idleInput(), requests = []) {
    this.tick += 1;
    this.events = this.events.filter((event) => event.tick > this.tick - 30);
    if (this.phase !== 'running') return;
    this.gameTick += 1;
    this.updatePlayer(input, requests);
    this.reachedCourtyard ||= this.player.x > -24.0;
    for (const enemy of this.enemies) this.updateEnemy(enemy);
    this.camera.x += (clamp(this.player.x + 2.1, -31.0, 29.0) - this.camera.x) * 0.12;
    if (this.player.hp <= 0) {
      this.phase = 'fallen';
      this.begin(this.player, 'dead');
    } else if (this.enemies[2].hp === 0 && this.player.x > EXIT) {
      this.phase = 'won';
      this.event('shrine', this.player);
    }
  }

  snapshot(time, occupied) {
    const pose = ({ id, kind, x, z, hp, maxHp, facing, action, since, moving }) => ({
      id,
      kind,
      x,
      z,
      hp,
      maxHp,
      facing,
      action,
      since,
      moving
    });
    const objective = !this.reachedCourtyard
      ? 'Reach the courtyard'
      : !this.courtyardCleared
        ? 'Clear the courtyard'
        : !this.checkpoint && this.player.x < 8
          ? 'Rest at the shrine'
          : this.enemies[2].hp
            ? 'Defeat the gate captain'
            : 'Cross the gate';
    return {
      session: this.session,
      epoch: this.epoch,
      tick: this.tick,
      time,
      phase: this.phase,
      gameTick: this.gameTick,
      occupied,
      camera: { ...this.camera },
      player: pose(this.player),
      enemies: this.enemies.map(pose),
      objective,
      stamina: Math.round(this.stamina),
      checkpoint: this.checkpoint,
      flasks: this.flasks,
      courtyard: this.courtyardCleared,
      gate: this.enemies[2].hp === 0,
      courtyardAt: this.courtyardAt,
      gateAt: this.gateAt,
      events: this.events.slice()
    };
  }
}
