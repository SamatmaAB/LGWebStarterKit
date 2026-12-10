import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sphereContact } from '../server/defenders/simulation.js';

const current = '(window.defendersFrames || []).at(-1)';

function preload(latency, jitter, loss) {
  return `(() => {
    Object.defineProperty(window, 'io', {
      configurable: true,
      set(io) {
        Object.defineProperty(window,'io', { configurable: true, value: (...args) => {
          const socket = io(...args);
          let arrivals = 0;
          const on = socket.on.bind(socket);
          socket.on = (name, receive) => on(name, name !== 'snapshot' ? receive : (packet) => {
            const i = ++arrivals;
            if (${loss} && i % ${loss} === 0) return;
            const delay = ${latency} + (i * 49 % (${jitter} + 1));
            if (delay) setTimeout(() => { if (socket.connected) receive(packet); }, delay);
            else receive(packet);
          });
          window.defendersTest = {
            drop() { socket.io.engine.close(); },
            close() { socket.disconnect(); },
            join() { socket.connect(); }
          };
          return socket;
        }});
      }
    });
  })()`;
}

function summary(values) {
  if (!values.length) return { samples: 0 };
  values.sort((a, b) => a - b);
  return {
    samples: values.length,
    median: +values[Math.floor(values.length * 0.5)].toFixed(2),
    p95: +values[Math.floor(values.length * 0.95)].toFixed(2)
  };
}

function measure(histories, scale) {
  const groups = ['players', 'enemies', 'shots'];
  const firstWall = Math.max(...histories.map((list) => list[0]?.local ?? Infinity));
  const lastWall = Math.min(...histories.map((list) => list.at(-1)?.local ?? -Infinity));
  const delta = [];
  const ages = [];
  const errors = Object.fromEntries(groups.map((group) => [group, []]));
  const crosses = Object.fromEntries(groups.map((group) => [group, new Set()]));
  const previous = Object.fromEntries(groups.map((group) => [group, new Map()]));
  for (const frame of histories[0]) {
    for (const group of groups) {
      for (const [actor, point] of Object.entries(frame.projection[group])) {
        const tile = Math.floor(point[0]);
        const before = previous[group].get(actor);
        if (
          before !== undefined &&
          tile !== before &&
          Math.min(before, tile) >= 0 &&
          Math.max(before, tile) < histories.length
        )
          crosses[group].add(actor);
        previous[group].set(actor, tile);
      }
    }
  }
  for (let time = firstWall; time <= lastWall; time += 33) {
    const frames = histories.map((history) => history.findLast((frame) => frame.local <= time));
    if (
      frames.some((frame) => !frame || frame.phase !== 'running' || frame.epoch !== frames[0].epoch)
    )
      continue;
    const stamps = frames.map((frame) => frame.presentationTime);
    delta.push(Math.max(...stamps) - Math.min(...stamps));
    for (const frame of frames) ages.push(time - frame.local);
    for (let i = 0; i < frames.length - 1; i++) {
      const [left, right] = frames.slice(i, i + 2);
      for (const group of groups) {
        for (const [actor, p] of Object.entries(left.projection[group])) {
          const q = right.projection[group][actor];
          if (q && Math.abs(p[0] - 1) <= 0.11 && p[1] >= 0 && p[1] <= 1) {
            errors[group].push(Math.abs(p[0] - q[0] - 1) * 1080 * scale);
          }
        }
      }
    }
  }
  return {
    presentationSkewMs: summary(delta),
    frameAgeMs: summary(ages),
    completedCrossings: Object.fromEntries(groups.map((group) => [group, crosses[group].size])),
    seamOffsetBackingPx: Object.fromEntries(groups.map((group) => [group, summary(errors[group])]))
  };
}

export async function testDefenders({ open, screens, output, until, delay }) {
  const windows = [];
  const displays = [];
  const scale = Number(process.env.GODOT_TEST_SCALE || 0.25);
  const profiles = [
    [12, 37, 19],
    [46, 92, 17],
    [84, 84, 13],
    [36, 58, 15],
    [71, 79, 23]
  ];
  const readyAt = Date.now();

  async function add(path, setup = '') {
    const page = await open(path, false, setup);
    windows.push(page);
    return page;
  }

  async function all(expression, text) {
    try {
      await until(
        async () =>
          (await Promise.all(displays.map((page) => page.eval(expression)))).every(Boolean),
        text,
        60000
      );
    } catch (error) {
      console.log(
        await Promise.all(
          displays.map((page) =>
            page.eval(`({
        title: document.title, notice: document.querySelector('#connection')?.textContent,
        frame: ${current}?.tick, phase: ${current}?.phase
      })`)
          )
        )
      );
      throw error;
    }
  }

  const click = (page, name) => page.eval(`document.querySelector('#${name}').click()`);
  const sendKeys = (page, keys, down) =>
    page.eval(`(() => {
    for (const code of ${JSON.stringify(keys)})
      window.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}', { code }));
  })()`);
  const headings = new Map();
  async function aim(page, yaw, pitch) {
    const previous = headings.get(page) ?? { yaw: -Math.PI / 2, pitch: 0 };
    const turn = Math.atan2(Math.sin(yaw - previous.yaw), Math.cos(yaw - previous.yaw));
    await page.eval(`(() => {
      const move = new PointerEvent('pointermove', {pointerType: 'mouse', bubbles: true});
      Object.defineProperties(move, {
        movementX: { value: ${turn / 0.006} },
        movementY: { value: ${(previous.pitch - pitch) / 0.006} }
      });
      document.querySelector('#aim').dispatchEvent(move);
    })()`);
    headings.set(page, { yaw, pitch });
  }
  const fire = (page, down) =>
    page.eval(`
    document.querySelector('#aim').dispatchEvent(new PointerEvent(
      '${down ? 'pointerdown' : 'pointerup'}', {pointerType:'mouse', button:0, bubbles:true, cancelable:true}
    ))
  `);
  const record = Array.from({ length: screens }, () => new Map());
  async function sample() {
    const lists = await Promise.all(
      displays.map((page, i) => {
        const cursor = [...record[i].keys()].at(-1) ?? 0;
        return page.eval(`window.defendersFrames.filter(frame => frame.local > ${cursor})`);
      })
    );
    for (const [i, list] of lists.entries()) {
      for (const frame of list) record[i].set(frame.local, frame);
    }
    return lists[0].at(-1) ?? [...record[0].values()].at(-1);
  }

  try {
    for (let id = 1; id <= screens; id++) {
      const profile = screens === 1 ? [0, 0, 0] : profiles[id - 1];
      displays.push(
        await add(`/defenders/?screen=${id}&scale=${scale}&debug`, preload(...profile))
      );
      await all(`${current}?.phase === 'lobby'`, `arena display ${id}/${screens} presented`);
    }
    const readyMs = Date.now() - readyAt;
    const first = await add('/defenders/controller/?player=1', preload(0, 0, 0));
    const second =
      screens > 1 ? await add('/defenders/controller/?player=2', preload(0, 0, 0)) : null;
    await until(
      () => first.eval('document.querySelector("#start")?.disabled === false'),
      'host controller'
    );
    if (second)
      await until(
        () =>
          second.eval(
            'document.querySelector("#pilot")?.textContent.includes("Pilot 2 connected")'
          ),
        'second pilot'
      );
    await click(first, 'start');
    await all(
      `${current}?.phase === 'running' && ${current}.players.length === ${second ? 2 : 1}`,
      'running match'
    );
    if (screens === 1) {
      const point = await first.eval(`(() => {
        const stick = document.querySelector('#move');
        stick.scrollIntoView({block: 'nearest'});
        const r = stick.getBoundingClientRect();
        return {x: r.left + r.width * 0.78, y: r.top + r.height / 2};
      })()`);
      await first.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        button: 'left',
        buttons: 1,
        clickCount: 1,
        ...point
      });
      await until(
        () => displays[0].eval(`${current}.players[0].x > -1`),
        'pointer joystick moved the pilot'
      );
      await first.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        button: 'left',
        buttons: 0,
        clickCount: 1,
        ...point
      });
    }
    await sendKeys(first, ['Space', 'ShiftLeft', 'KeyD'], true);
    await until(async () => {
      const frame = await sample();
      return frame.players[0].y > 8.1 && frame.players[0].boosting;
    }, 'keyboard ascend and boost');
    await sendKeys(first, ['Space', 'ShiftLeft', 'KeyD'], false);
    await sendKeys(first, ['ControlLeft'], true);
    await until(async () => (await sample()).players[0].y < 7.6, 'keyboard descent');
    await sendKeys(first, ['ControlLeft'], false);

    await aim(first, 0, 0.09);
    await fire(first, true);
    await sendKeys(first, ['KeyD'], true);
    if (second) {
      await aim(second, Math.PI, 0.02);
      await fire(second, true);
      await sendKeys(second, ['KeyA', 'KeyW'], true);
    }
    await until(async () => {
      const frame = await sample();
      return frame.players[0].shots > 1 && frame.players[0].x > (screens > 1 ? 22 : 1);
    }, 'pilot movement and fire');
    await sendKeys(first, ['KeyD'], false);
    if (second) {
      await sendKeys(second, ['KeyA', 'KeyW'], false);
      await all(
        `${current}?.players[1]?.x < -4 && ${current}.players[1].z < -3 && ${current}.players[1].shots > 1`,
        'independent pilot 2 input'
      );
    }
    for (let i = 0; i < 5; i++) {
      await sample();
      await delay(140);
    }

    await until(
      async () => {
        const frame = await sample();
        if (frame.score > 0) return true;
        for (const [index, page] of [first, second].entries()) {
          if (!page) continue;
          const actor = frame.players[index];
          if (!actor.hp) continue;
          const targets = frame.enemies
            .map((enemy) => ({
              x: enemy.x - actor.x,
              y: enemy.y - actor.y,
              z: enemy.z - actor.z
            }))
            .sort((a, b) => Math.hypot(a.x, a.y, a.z) - Math.hypot(b.x, b.y, b.z));
          const target = targets.find((vector) =>
            frame.arena.rocks.every((rock) => sphereContact(actor, vector, rock, 0.12) === Infinity)
          );
          if (target)
            await aim(
              page,
              Math.atan2(target.z, target.x),
              Math.max(-1.48, Math.min(1.48, Math.atan2(target.y, Math.hypot(target.x, target.z))))
            );
        }
        return false;
      },
      'authoritative hit and team score',
      15000
    );
    await fire(first, false);
    if (second) await fire(second, false);
    await all(`${current}?.score > 0`, 'score on every display');

    if (screens === 3) {
      await second.eval('window.defendersTest.close()');
      await all(`${current}?.occupied.length === 1`, 'pilot disconnect propagated');
      await second.eval('window.defendersTest.join()');
      await until(
        () =>
          second.eval('document.querySelector("#pilot").textContent.includes("Pilot 2 connected")'),
        'pilot 2 reclaimed seat'
      );
      await displays[0].eval('window.defendersTest.close()');
      await until(
        () =>
          displays[0].eval(
            'document.querySelector("#connection").textContent.includes("Rejoining")'
          ),
        'display disconnect'
      );
      await displays[0].eval('window.defendersTest.join()');
      await all(
        `${current}?.occupied.length === 2 && ${current}?.phase === 'running' && document.querySelector("#connection").hidden`,
        'display reconnect'
      );
    }

    const primary = displays[Math.floor(screens / 2)];
    const capture = await primary.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, `defenders-${screens}.png`), Buffer.from(capture.data, 'base64'));
    if (screens > 1) {
      const peripheral = await displays.at(-1).send('Page.captureScreenshot', { format: 'png' });
      await writeFile(
        join(output, `defenders-${screens}-peripheral.png`),
        Buffer.from(peripheral.data, 'base64')
      );
    }
    await sendKeys(first, ['Escape'], true);
    await sendKeys(first, ['Escape'], false);
    await all(`${current}?.phase === 'paused'`, 'pause');
    const before = await displays[0].eval(`${current}.gameTime`);
    await delay(400);
    assert.equal(await displays[0].eval(`${current}.gameTime`), before);
    const paused = await Promise.all(
      displays.map((page) =>
        page.eval(`(() => {
      const { gameTime, wave, players, enemies, shots, score } = ${current};
      return { gameTime, wave, players, enemies, shots, score };
    })()`)
      )
    );
    for (const state of paused) assert.deepEqual(state, paused[0]);
    await click(first, 'pause');
    await all(`${current}?.phase === 'running'`, 'resume');
    const epoch = await displays[0].eval(`${current}.epoch`);
    await click(first, 'restart');
    await all(
      `${current}?.epoch === ${epoch + 1} && ${current}.phase === 'running' && ${current}.score === 0`,
      'new round epoch'
    );

    const histories = record.map((frames) =>
      [...frames.values()].sort((a, b) => a.local - b.local)
    );
    const measured = measure(histories, scale);
    if (screens > 1) {
      assert(measured.presentationSkewMs.samples > 5);
      assert(measured.completedCrossings.players > 0, 'moving pilot crossed a seam');
      assert(measured.completedCrossings.shots > 0, 'moving shot crossed a seam');
    }
    await primary.send('Page.bringToFront');
    const intervals = await primary.eval(`new Promise(resolve => {
      const times = []; let previous;
      function frame(now) { if (previous !== undefined) times.push(now - previous); previous = now; requestAnimationFrame(frame); }
      requestAnimationFrame(frame);
      setTimeout(() => resolve(times), 2200);
    })`);
    console.log(
      JSON.stringify({
        screens,
        scale,
        readyMs,
        reconnect: screens === 3,
        ...measured,
        browserFrameMs: summary(intervals)
      })
    );
    if (screens === 1) {
      await all(
        `${current}?.phase === 'gameover' && ${current}.players[0].hp === 0`,
        'survival round ends on defeat'
      );
      await click(first, 'start');
      await all(
        `${current}?.epoch === ${epoch + 2} && ${current}.phase === 'running'`,
        'deploy from game over'
      );
      await first.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 720,
        deviceScaleFactor: 1,
        mobile: true
      });
      await first.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
      const touch = async (selector, u, v) => {
        const point = await first.eval(`(() => {
          const element = document.querySelector('${selector}');
          element.scrollIntoView({block: 'nearest'});
          const r = element.getBoundingClientRect();
          return {x: r.left + r.width * ${u}, y: r.top + r.height * ${v}};
        })()`);
        await first.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ ...point, id: 1 }]
        });
      };
      const release = () =>
        first.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch('#move', 0.78, 0.5);
      await all(`${current}.players[0].x > -1`, 'touch movement');
      await release();
      await touch('#ascend', 0.5, 0.5);
      await all(`${current}.players[0].y > 7.5`, 'touch altitude control');
      await release();
      await touch('#aim', 0.67, 0.28);
      await all(
        `${current}.players[0].shots > 0 && Math.abs(${current}.players[0].pitch) > 0.07`,
        'touch pitch and fire'
      );
      await release();
      console.log(
        'Single-player pointer control, defeat, redeploy and mobile touch flight passed.'
      );
    }
  } finally {
    for (const page of windows) await page.close();
  }
}

export async function testDesktopFlight({ open, until, delay }) {
  const display = await open('/defenders/?screen=1&player=1&debug', false, preload(0, 0, 0));
  const keys = {
    Enter: ['Enter', 13],
    Escape: ['Escape', 27],
    Space: [' ', 32],
    ControlLeft: ['Control', 17],
    KeyD: ['d', 68],
    ShiftLeft: ['Shift', 16]
  };
  const key = (code, down) =>
    display.send('Input.dispatchKeyEvent', {
      type: down ? 'rawKeyDown' : 'keyUp',
      code,
      key: keys[code][0],
      windowsVirtualKeyCode: keys[code][1]
    });
  const mouse = (type, x, y) =>
    display.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: type === 'mouseMoved' ? 'none' : 'left',
      buttons: type === 'mousePressed' ? 1 : 0,
      clickCount: type === 'mouseMoved' ? 0 : 1
    });
  try {
    await until(
      () =>
        display.eval(
          `${current}?.phase === 'lobby' && document.querySelector('#pilot-status')?.textContent.includes('WASD')`
        ),
      'desktop pilot ready'
    );
    await display.eval('document.querySelector("canvas").focus()');
    await key('Enter', true);
    await key('Enter', false);
    await until(() => display.eval(`${current}?.phase === 'running'`), 'desktop deploy');
    await mouse('mouseMoved', 135, 225);
    await mouse('mousePressed', 135, 225);
    await until(() => display.eval(`${current}.players[0].shots > 0`), 'desktop left mouse fired');
    const pointerLock = await display.eval(
      'document.pointerLockElement === document.querySelector("canvas")'
    );
    const previousPitch = await display.eval(`${current}.players[0].pitch`);
    await mouse('mouseMoved', 148, 247);
    await mouse('mouseReleased', 148, 247);
    await until(
      () => display.eval(`Math.abs(${current}.players[0].pitch - ${previousPitch}) > 0.02`),
      'desktop mouse adjusted pitch'
    );
    for (const code of ['Space', 'KeyD', 'ShiftLeft']) await key(code, true);
    await until(
      () =>
        display.eval(
          `${current}.players[0].x > 0 && ${current}.players[0].y > 8.5 && ${current}.players[0].boosting`
        ),
      'desktop flight and boost'
    );
    for (const code of ['Space', 'KeyD', 'ShiftLeft']) await key(code, false);
    await key('ControlLeft', true);
    await until(() => display.eval(`${current}.players[0].y < 8`), 'desktop Ctrl descend');
    await key('ControlLeft', false);
    await key('Escape', true);
    await key('Escape', false);
    await until(() => display.eval(`${current}?.phase === 'paused'`), 'desktop Escape pause');
    await delay(250);
    console.log(JSON.stringify({ desktop: 'passed', pointerLock }));
  } finally {
    await display.close();
  }
}
