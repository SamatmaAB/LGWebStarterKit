/**
 * Preserve the physical panel shape while allowing a lighter backing buffer for a local rig.
 * @param {HTMLCanvasElement} canvas
 * @param {{screenWidth: number, screenHeight: number}} rig
 */
export function fitPanel(canvas, rig, scale = 1) {
  canvas.width = Math.round(rig.screenWidth * scale);
  canvas.height = Math.round(rig.screenHeight * scale);
  function resize() {
    const fit = Math.min(innerWidth / rig.screenWidth, innerHeight / rig.screenHeight);
    canvas.style.width = `${rig.screenWidth * fit}px`;
    canvas.style.height = `${rig.screenHeight * fit}px`;
  }
  addEventListener('resize', resize);
  resize();
}

/** @param {HTMLCanvasElement} canvas */
export function fitWindow(canvas, scale = 1) {
  function resize() {
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
}

export async function loadGodot(executable) {
  const script = document.createElement('script');
  script.src = `${executable}.js`;
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = () => reject(new Error('Godot Web build missing. Run npm run build:godot.'));
    document.head.append(script);
  });
  const Engine = /** @type {any} */ (window).Engine;
  const missing = Engine.getMissingFeatures({ threads: false });
  if (missing.length) throw new Error(missing.join('. '));
  return Engine;
}
