const mix = (a, b, t) => a + (b - a) * t;

function interpolateActors(left, right, alpha) {
  const next = new Map(right.map((actor) => [actor.id, actor]));
  return left.map((actor) => {
    const b = next.get(actor.id);
    if (!b) return actor;
    const turn = b.yaw - actor.yaw;
    return {
      ...actor,
      x: mix(actor.x, b.x, alpha),
      y: mix(actor.y, b.y, alpha),
      z: mix(actor.z, b.z, alpha),
      yaw: actor.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha,
      pitch: mix(actor.pitch, b.pitch, alpha)
    };
  });
}

export function interpolateSurvival({ left, right, alpha, time, target }) {
  if (!right || alpha === 0)
    return { ...left, presentationTime: time, renderTick: left.tick, target };
  return {
    ...left,
    presentationTime: time,
    renderTick: mix(left.tick, right.tick, alpha),
    target,
    gameTime: mix(left.gameTime, right.gameTime, alpha),
    camera: {
      x: mix(left.camera.x, right.camera.x, alpha),
      y: mix(left.camera.y, right.camera.y, alpha),
      z: mix(left.camera.z, right.camera.z, alpha),
      zoom: mix(left.camera.zoom, right.camera.zoom, alpha)
    },
    players: interpolateActors(left.players, right.players, alpha),
    enemies: interpolateActors(left.enemies, right.enemies, alpha),
    shots: interpolateActors(left.shots, right.shots, alpha)
  };
}
