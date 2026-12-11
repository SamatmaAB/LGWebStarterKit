import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const current = 'window.crossingFrames?.at(-1)';

function network(delay, jitter) {
  return `(() => {
    Object.defineProperty(window, 'io', {
      configurable: true,
      set(io) {
        Object.defineProperty(window, 'io', { configurable: true, value: (...args) => {
          const socket = io(...args);
          const on = socket.on.bind(socket);
          let arrivals = 0;
          socket.on = (name, receive) => on(name, name !== 'snapshot' ? receive : (packet) => {
            const i = ++arrivals;
            if (i % 19 !== 0) setTimeout(() => {
              if (socket.connected) receive(packet);
            }, ${delay} + (i * 31) % (${jitter} + 1));
          });
          return socket;
        }});
      }
    });
  })()`;
}

export async function testCrossing({ open, screens, output, until, delay }) {
  const displays = [];
  const center = Math.ceil(screens / 2);
  const scale = Number(process.env.GODOT_TEST_SCALE || 0.5);
  const prefix = `crossing-${screens}`;
  let active;
  let pressed = [];
  let timelineSamples = 0;
  let maxObservedSkew = 0;
  const startTime = Date.now();

  async function keys(codes) {
    if (codes.join() === pressed.join()) return;
    const added = codes.filter((code) => !pressed.includes(code));
    const removed = pressed.filter((code) => !codes.includes(code));
    pressed = codes;
    await active.eval(`(() => {
      for (const code of ${JSON.stringify(removed)}) window.dispatchEvent(new KeyboardEvent('keyup', {code}));
      for (const code of ${JSON.stringify(added)}) window.dispatchEvent(new KeyboardEvent('keydown', {code}));
    })()`);
  }
  const tap = (code) =>
    active.eval(`(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', {code: '${code}'}));
    window.dispatchEvent(new KeyboardEvent('keyup', {code: '${code}'}));
  })()`);

  async function capture(label, page = active) {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, `${prefix}-${label}.png`), Buffer.from(data, 'base64'));
  }

  function movement(x, z, tolerance = 0.34) {
    return [
      ...(Math.abs(x) > tolerance ? [x > 0 ? 'KeyD' : 'KeyA'] : []),
      ...(Math.abs(z) > 0.34 ? [z > 0 ? 'KeyS' : 'KeyW'] : [])
    ];
  }

  async function approach(frame, x, z) {
    await keys(movement(x - frame.player.x, z - frame.player.z));
  }

  async function fight(frame, enemy) {
    const x = enemy.x - frame.player.x;
    const z = enemy.z - frame.player.z;
    if (Math.hypot(x, z) > 2.72 || Math.abs(z) > 1.27) {
      await keys(movement(x, z));
      return;
    }
    const block =
      ['rush', 'guard', 'sweep', 'lunge'].includes(enemy.action) &&
      frame.gameTick - enemy.since < 25;
    await keys(block ? ['ShiftLeft'] : []);
    if (frame.player.hp < 60 && frame.flasks) await tap('KeyQ');
    if (block || !['idle', 'block'].includes(frame.player.action)) return;
    if (frame.stamina >= 26) await tap('KeyK');
    else if (enemy.kind !== 'shield' && frame.stamina >= 12) await tap('KeyJ');
  }

  try {
    for (let id = 1; id <= screens; id++) {
      const play = id === center ? '&play=1' : '';
      const page = await open(
        `/crossing/?screen=${id}&scale=${scale}&debug${play}`,
        false,
        id === center ? '' : network(25 + id * 8, 50)
      );
      displays.push(page);
      await until(
        () => page.eval(`${current}?.phase === 'lobby'`),
        `crossing display ${id}/${screens}`,
        60000
      );
      if (id === center) active = page;
    }
    await active.send('Page.bringToFront');
    await until(
      () => active.eval('document.querySelector("#begin")?.hidden === false'),
      'single player ready'
    );
    await capture('title');
    await active.eval('document.querySelector("#begin").click()');
    await until(() => active.eval(`${current}?.phase === 'running'`), 'enter the route');
    await keys(['KeyD']);
    await until(() => active.eval(`${current}.player.x > -28`), 'player movement');
    await keys([]);
    await tap('Escape');
    await until(
      async () =>
        (
          await Promise.all(displays.map((page) => page.eval(`${current}?.phase === 'paused'`)))
        ).every(Boolean),
      'shared paused state'
    );
    const projected = await Promise.all(
      displays.map((page) => page.eval(`${current}.projection[1]`))
    );
    for (let i = 1; i < projected.length; i++) {
      assert(
        Math.abs(projected[i - 1][0] - projected[i][0] - 1) < 0.001,
        'player projection shares the seam'
      );
      assert(Math.abs(projected[i - 1][1] - projected[i][1]) < 0.001, 'player elevation agrees');
    }
    await tap('Escape');
    await until(() => active.eval(`${current}?.phase === 'running'`), 'resume');
    let shrineCapture = false;
    let bridgeCapture = false;
    let stage = '';
    await until(
      async () => {
        const frame = await active.eval(current);
        if (frame.phase === 'won') return true;
        if (frame.phase === 'fallen')
          throw new Error(
            `The swordsman fell at ${frame.player.x} while ${frame.objective}. Enemy HP: ${frame.enemies.map((e) => e.hp).join(', ')}.`
          );
        const targets = frame.enemies.filter((enemy) => enemy.hp > 0);
        const enemy = targets[0];
        if (frame.objective !== stage) {
          stage = frame.objective;
          console.log(`${screens} screens · ${stage}`);
        }
        if (!shrineCapture && frame.checkpoint) {
          shrineCapture = true;
          await capture('shrine');
        }
        if (!bridgeCapture && frame.player.x > 15.5) {
          bridgeCapture = true;
          await capture('bridge');
        }
        if (frame.courtyard && !frame.checkpoint) {
          if (Math.abs(frame.player.x - 1) < 1.7) await tap('KeyE');
          await approach(frame, 1, 1.1);
        } else if (enemy) {
          await fight(frame, enemy);
        } else {
          await approach(frame, 33.3, 0.3);
        }
        if (displays.length > 1 && timelineSamples < 40) {
          const stamps = await Promise.all(
            displays.map((page) => page.eval(`${current}?.presentationTime`))
          );
          if (stamps.every(Number.isFinite)) {
            timelineSamples += 1;
            maxObservedSkew = Math.max(maxObservedSkew, Math.max(...stamps) - Math.min(...stamps));
          }
        }
        await delay(30);
        return false;
      },
      'complete the courtyard, shrine and captain encounter',
      100000
    );
    await keys([]);
    await until(
      async () =>
        (await Promise.all(displays.map((page) => page.eval(`${current}?.phase === 'won'`)))).every(
          Boolean
        ),
      'synchronized victory'
    );
    await capture('victory');
    console.log(
      JSON.stringify({
        screens,
        scale,
        won: true,
        checkpoint: shrineCapture,
        timelineSamples,
        maxSampledSkewMs: Math.round(maxObservedSkew),
        elapsedMs: Date.now() - startTime
      })
    );
  } finally {
    if (active) await keys([]).catch(() => {});
    for (const page of displays) await page.close();
  }
}
export async function testCrossingController({ open, until }) {
  const display = await open('/crossing/?screen=1&scale=0.5&debug');
  let remote;
  try {
    remote = await open('/crossing/controller/');
    await remote.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 740,
      deviceScaleFactor: 1,
      mobile: true
    });
    await remote.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    await until(
      () => remote.eval('document.querySelector("#begin")?.disabled === false'),
      'controller seat'
    );
    await remote.eval('document.querySelector("#begin").click()');
    await until(() => display.eval(`${current}?.phase === 'running'`), 'controller started run');
    async function touch(selector, horizontal = 0.5) {
      const point = await remote.eval(`(() => {
        const el = document.querySelector('${selector}');
        el.scrollIntoView({block: 'nearest'});
        const box = el.getBoundingClientRect();
        return {x: box.left + box.width * ${horizontal}, y: box.top + box.height * .5};
      })()`);
      await remote.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...point, id: 1 }]
      });
    }
    const release = () =>
      remote.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch('#stick', 0.79);
    await until(() => display.eval(`${current}?.player.x > -30.5`), 'touch movement');
    await release();
    await touch('[data-action="light"]');
    await release();
    await until(
      () => display.eval(`window.crossingFrames.some(frame => frame.player.action === 'light')`),
      'touch slash'
    );
    await remote.eval('document.querySelector("#pause").click()');
    await until(() => display.eval(`${current}?.phase === 'paused'`), 'controller pause');
    console.log('Crossing touch controller passed movement, slash and pause.');
  } finally {
    if (remote) await remote.close();
    await display.close();
  }
}
export async function testCrossingResize({ open, until }) {
  const windows = [];
  const metrics = (width, height) => ({ width, height, deviceScaleFactor: 1, mobile: false });
  const read = `(() => {
    const canvas = document.querySelector('canvas');
    const overlay = document.querySelector('#briefing');
    if (!canvas || !overlay) return null;
    const r = canvas.getBoundingClientRect();
    const card = overlay.getBoundingClientRect();
    return {
      css: [r.width, r.height], pixels: [canvas.width, canvas.height],
      player: ${current}?.projection?.[1], tick: ${current}?.tick,
      cardInside: overlay.hidden || (card.left >= r.left && card.right <= r.right &&
        card.top >= r.top && card.bottom <= r.bottom)
    };
  })()`;
  try {
    for (const screen of [1, 2]) {
      const page = await open(`/crossing/?screen=${screen}&fit=window&scale=0.5&debug`);
      windows.push(page);
      await until(() => page.eval(`Boolean(${current}?.projection?.[1])`), 'window-fit Web render');
    }
    for (const [width, height] of [
      [640, 400],
      [330, 540]
    ]) {
      const previous = await Promise.all(windows.map((page) => page.eval(`${current}.tick`)));
      await Promise.all(
        windows.map((page) =>
          page.send('Emulation.setDeviceMetricsOverride', metrics(width, height))
        )
      );
      const aligned = await until(async () => {
        const frames = await Promise.all(windows.map((page) => page.eval(read)));
        if (
          !frames.every(
            (frame, i) =>
              frame?.tick > previous[i] &&
              frame.css[0] === width &&
              frame.css[1] === height &&
              frame.pixels[0] === width / 2 &&
              frame.pixels[1] === height / 2 &&
              frame.player &&
              frame.cardInside
          )
        )
          return false;
        const [left, right] = frames.map(({ player }) => player);
        return (
          Math.abs(left[0] - right[0] - 1) < 0.002 && Math.abs(left[1] - right[1]) < 0.002 && frames
        );
      }, `full window and aligned seams at ${width}×${height}`);
      console.log('Window-fit', width, height, JSON.stringify(aligned));
    }
    const portrait = await open('/crossing/?screen=2&fit=portrait&scale=0.5&debug');
    windows.push(portrait);
    await portrait.send('Emulation.setDeviceMetricsOverride', metrics(640, 400));
    const fixed = await until(async () => {
      const frame = await portrait.eval(read);
      return frame?.tick > 0 && frame.css[0] === 225 && frame.css[1] === 400 && frame;
    }, 'portrait fallback in a wide window');
    assert.deepEqual(fixed.pixels, [540, 960]);
    assert.equal(fixed.cardInside, true);
    console.log('Portrait framing and menu containment passed.');
  } finally {
    for (const page of windows) await page.close();
  }
}
