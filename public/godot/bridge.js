import { createTimedDisplay } from '../common/timed-display.js';

const mix = (a, b, t) => a + (b - a) * t;

function interpolateAquarium({ left, right, alpha, time, target }) {
  if (!right || !alpha) return { ...left, presentationTime: time, target };
  const next = new Map(right.objects.map((object) => [object.id, object]));
  return {
    ...left,
    presentationTime: time,
    target,
    camera: {
      x: mix(left.camera.x, right.camera.x, alpha),
      y: mix(left.camera.y, right.camera.y, alpha),
      z: mix(left.camera.z, right.camera.z, alpha)
    },
    settings: {
      ...left.settings,
      cameraZoom: mix(left.settings.cameraZoom, right.settings.cameraZoom, alpha)
    },
    objects: left.objects.map((object) => {
      const b = next.get(object.id);
      return b
        ? {
            ...object,
            x: mix(object.x, b.x, alpha),
            y: mix(object.y, b.y, alpha),
            z: mix(object.z, b.z, alpha)
          }
        : object;
    })
  };
}

/** @param {(count: number, zoom: number) => void} [reportFrame] */
export function createBridge(socket, rig, showStatus, reportFrame = () => {}) {
  const timed = createTimedDisplay(socket, rig, (_frame, status) => showStatus(status), {
    event: 'state-update',
    interpolate: interpolateAquarium
  });
  return {
    ready: timed.ready,
    takeSnapshot: timed.takeFrame,
    didApplySnapshot(count, zoom) {
      timed.didPresent();
      reportFrame(count, zoom);
    }
  };
}
