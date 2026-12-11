const mix = (a, b, t) => a + (b - a) * t;
const pose = (a, b, t) => ({ ...a, x: mix(a.x, b.x, t), z: mix(a.z, b.z, t) });

export function interpolateCrossing({ left, right, alpha, time, target }) {
  const metadata = { presentationTime: time, target };
  if (!right || !alpha) return { ...left, ...metadata, renderTick: left.tick };
  return {
    ...left,
    ...metadata,
    gameTick: mix(left.gameTick, right.gameTick, alpha),
    renderTick: mix(left.tick, right.tick, alpha),
    camera: { x: mix(left.camera.x, right.camera.x, alpha) },
    player: pose(left.player, right.player, alpha),
    enemies: left.enemies.map((actor, i) => pose(actor, right.enemies[i], alpha))
  };
}
