import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { testCrossing, testCrossingController, testCrossingResize } from './test-crossing-flow.mjs';

const output = resolve(process.env.GODOT_TEST_OUTPUT || '.local-godot/browser');
const port = Number(process.env.GODOT_TEST_PORT || 43874);
const origin = `http://localhost:${port}`;
const threeUrl = 'https://unpkg.com/three@0.160.0/build/three.module.js';
const threeModule = process.env.THREE_MODULE ? await readFile(process.env.THREE_MODULE) : null;
const messages = new Set();
await mkdir(output, { recursive: true });

async function until(check, label, timeout = 45000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function launch(executable, params, options) {
  const child = spawn(executable, params, { ...options, windowsHide: true });
  child.on('error', (error) => messages.add(error.message));
  return child;
}

async function stop(child) {
  if (child.exitCode !== null || !child.pid) return;
  const stopped = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await stopped;
}

async function protocol(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let next = 0;

  socket.addEventListener('message', ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data);
    if (method) listeners.get(method)?.(params);
    if (!pending.has(id)) return;
    const request = pending.get(id);
    pending.delete(id);
    if (error) request.reject(new Error(error.message));
    else request.resolve(result);
  });
  socket.addEventListener('close', () => {
    for (const request of pending.values()) request.reject(new Error('Browser connection closed'));
    pending.clear();
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  return {
    on: (event, handler) => listeners.set(event, handler),
    close: () => socket.close(),
    send(method, params) {
      return new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
  };
}

const profile = await mkdtemp(join(output, 'chrome-'));
const chrome = launch(
  process.env.CHROME_BIN || 'chromium',
  [
    '--headless',
    '--enable-unsafe-swiftshader',
    ...(process.env.GODOT_TEST_GPU === 'hardware' ? [] : ['--use-angle=swiftshader']),
    '--no-first-run',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`
  ],
  { stdio: ['ignore', 'ignore', 'ignore'] }
);

const metrics = (width, height) => ({ width, height, deviceScaleFactor: 1, mobile: false });

async function openPage(browser, endpoint, path, frozen = false, preload = '') {
  const { targetId } = await browser.send('Target.createTarget', {
    url: 'about:blank',
    newWindow: true
  });
  try {
    const targets = await (await fetch(endpoint + '/json/list')).json();
    const tool = await protocol(targets.find(({ id }) => id === targetId).webSocketDebuggerUrl);
    tool.on('Runtime.exceptionThrown', ({ exceptionDetails: e }) =>
      messages.add(`${path}: ${e.exception?.description || e.text}`)
    );
    tool.on('Runtime.consoleAPICalled', ({ type, args }) => {
      if (['error', 'warning'].includes(type) || process.env.GODOT_TEST_VERBOSE) {
        messages.add(
          `${path} [${type}]: ${args.map((arg) => arg.value || arg.description).join(' ')}`
        );
      }
    });
    tool.on('Log.entryAdded', ({ entry }) => {
      if (['error', 'warning'].includes(entry.level) && !entry.url?.endsWith('/favicon.ico')) {
        messages.add(`${path} [${entry.level}]: ${entry.text}`);
      }
    });
    await tool.send('Runtime.enable');
    await tool.send('Log.enable');
    await tool.send('Page.enable');
    await tool.send('Emulation.setDeviceMetricsOverride', metrics(270, 480));
    if (preload) await tool.send('Page.addScriptToEvaluateOnNewDocument', { source: preload });
    if (!frozen && path.startsWith('/godot/')) {
      await tool.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `
          const sockets = [];
          window.WebSocket = class extends WebSocket {
            constructor(...args) { super(...args); sockets.push(this); }
          };
          window.dropAquariumTransport = () => {
            const open = sockets.find(socket => socket.readyState === 1 && socket.url.includes('/socket.io/'));
            if (!open) return false;
            open.close(4000, 'Browser test transport loss');
            return true;
          };
        `
      });
    }

    const patterns = [];
    if (threeModule) patterns.push({ urlPattern: threeUrl });
    if (frozen) patterns.push({ urlPattern: '*/socket.io/socket.io.js' });
    if (patterns.length) {
      const offlineSocket = Buffer.from(
        'const events = {}; let tick = 0; window.io = () => ({ on: (name, fn) => { events[name] = fn; }, connect: () => events.connect?.(), timeout: () => ({ emit: (name, ack) => ack(null, performance.now()) }) }); window.testSnapshot = (state) => events["state-update"]({...state, session:"fixture", epoch:++tick, tick, time:performance.now()-240});'
      );
      tool.on('Fetch.requestPaused', ({ requestId, request }) => {
        const body = request.url === threeUrl ? threeModule : offlineSocket;
        tool
          .send('Fetch.fulfillRequest', {
            requestId,
            responseCode: 200,
            body: body.toString('base64'),
            responseHeaders: [
              { name: 'content-type', value: 'text/javascript' },
              { name: 'access-control-allow-origin', value: '*' }
            ]
          })
          .catch((error) => messages.add(error.message));
      });
      await tool.send('Fetch.enable', { patterns });
    }
    await tool.send('Page.navigate', { url: origin + path });
    await tool.send('Page.bringToFront');
    return {
      send: tool.send,
      async eval(expression) {
        const response = await tool.send('Runtime.evaluate', {
          expression,
          returnByValue: true,
          awaitPromise: true
        });
        if (response.exceptionDetails) {
          throw new Error(
            response.exceptionDetails.exception?.description || response.exceptionDetails.text
          );
        }
        return response.result.value;
      },
      async close() {
        await browser.send('Target.closeTarget', { targetId });
        tool.close();
      }
    };
  } catch (error) {
    await browser.send('Target.closeTarget', { targetId });
    throw error;
  }
}

async function runRig(screens, run) {
  assert([1, 3, 5].includes(screens));
  const server = launch(process.execPath, ['server/index.js', String(port)], {
    env: { ...process.env, SCREENS: String(screens) },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  let started = false;
  server.stdout.on('data', (chunk) => {
    started ||= chunk.includes('LG Starter Kit running');
  });
  try {
    await until(() => started, 'Express', 30000);
    const wasm = await fetch(origin + '/godot/build/aquarium.wasm', { method: 'HEAD' });
    assert.equal(wasm.headers.get('content-type'), 'application/wasm');
    await run();
  } finally {
    await stop(server);
  }
}

const data = 'document.querySelector("canvas")?.dataset';
const fittedSize =
  '(() => { const r = document.querySelector("canvas").getBoundingClientRect(); return [r.width,r.height]; })()';
async function liveTest(open, screens, pages) {
  const start = Date.now();
  for (let id = 1; id <= screens; id++) {
    const page = await open(`/godot/?screen=${id}&debug`);
    pages.push(page);
    try {
      await until(() => page.eval(`${data}?.entities === "1"`), `Godot frame ${id}/${screens}`);
    } catch (error) {
      console.error(
        await page.eval(`JSON.stringify({
        url: location.href, status: document.querySelector('#status')?.textContent,
        bridge: !!window.liquidGalaxy, engine: typeof window.Engine,
        visibility: document.visibilityState, canvas: document.querySelector('canvas')?.dataset,
        resources: performance.getEntriesByType('resource').map(entry => entry.name),
        text: document.body.innerText.slice(0, 300)
      })`)
      );
      throw error;
    }
    assert((await page.eval('document.title')).endsWith(`${id}/${screens}`));
    assert.deepEqual(await page.eval('[aquarium.width, aquarium.height]'), [1080, 1920]);
  }
  const readyMs = Date.now() - start;
  const [primary] = pages;
  await primary.send('Emulation.setDeviceMetricsOverride', metrics(500, 320));
  await until(async () => (await primary.eval(fittedSize)).join() === '180,320', 'portrait resize');
  await primary.send('Emulation.setDeviceMetricsOverride', metrics(270, 480));

  const controller = await open('/controller/');
  const waitForState = (count) =>
    until(
      async () =>
        (
          await Promise.all(
            pages.map((page) =>
              page.eval(`
                ${data}?.entities === "${count}" && Math.abs(Number(${data}?.zoom) - 1.1) < 0.00001
              `)
            )
          )
        ).every(Boolean),
      `${count} entities with zoom 1.1 across the rig`
    );
  try {
    await until(
      () =>
        controller.eval(
          'document.readyState === "complete" && Boolean(document.querySelector("#add-ball"))'
        ),
      'controller'
    );
    await controller.eval(`(() => {
      const zoom = document.querySelector('#zoom');
      zoom.value = 1.1;
      zoom.dispatchEvent(new Event('input'));
      document.querySelector('#add-ball').click();
    })()`);
    await waitForState(2);

    const setOffline = (offline) =>
      primary.send('Network.emulateNetworkConditions', {
        offline,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1
      });
    if (screens === 3) {
      await primary.send('Network.enable');
      await setOffline(true);
      assert(await primary.eval('window.dropAquariumTransport()'), 'Socket.IO transport was open');
      await until(
        () =>
          primary.eval(
            '/Connection lost|Waiting for the server/.test(document.querySelector("#status").textContent)'
          ),
        'disconnect'
      );
    }
    await controller.eval('document.querySelector("#reset").click()');
    if (screens === 3) await setOffline(false);
    await waitForState(1);

    await primary.send('Page.bringToFront');
    const performance = await primary.eval(`new Promise((resolve) => {
      const frames = []; let previous;
      function sample(now) {
        if (previous !== undefined) frames.push(now - previous);
        previous = now;
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
      setTimeout(() => {
        frames.sort((a, b) => a - b);
        resolve({ samples: frames.length, p95RafMs: frames[Math.floor(frames.length * 0.95)] });
      }, 2200);
    })`);
    console.log(JSON.stringify({ screens, readyMs, reconnect: screens === 3, ...performance }));
    if (screens === 1) {
      const legacy = [];
      try {
        for (const view of ['2d', '3d']) {
          const page = await open(`/${view}/?screen=1`);
          legacy.push(page);
          await until(() => page.eval('!!document.querySelector("canvas")'), view);
        }
        await controller.eval(`(() => {
          const color = document.querySelector('#color');
          color.value = '#ff0000';
          color.dispatchEvent(new Event('input'));
          document.querySelector('#reset').click();
        })()`);
        for (const [i, view] of ['godot', '2d', '3d'].entries()) {
          const page = [primary, ...legacy][i];
          await page.send('Page.bringToFront');
          const red = await until(async () => {
            const pixels = await colorPixels(page, `controller-color-${view}`, 'red');
            return pixels.count > 30 ? pixels.count : false;
          }, `controller color in ${view}`);
          console.log(JSON.stringify({ liveRenderer: view, redPixels: red }));
        }
      } finally {
        for (const page of legacy) await page.close();
      }
    }
  } catch (error) {
    console.error(
      await Promise.all(
        pages.map((page) =>
          page.eval(`({
      title: document.title, visibility: document.visibilityState,
      status: document.querySelector('#status')?.textContent, snapshot: {...${data}}
    })`)
        )
      )
    );
    throw error;
  } finally {
    await controller.close();
  }
}

async function colorPixels(page, name, color = 'green') {
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(output, `${name}.png`), Buffer.from(data, 'base64'));
  return page.eval(`(async () => {
    const image = new Image();
    image.src = 'data:image/png;base64,${data}';
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    let count = 0, sx = 0, sy = 0, left = image.width, right = -1;
    for (let p = 0; p < pixels.length; p += 4) {
      const channel = ${color === 'green' ? 1 : 0};
      const dominant = pixels[p + channel], other = pixels[p + (1 - channel)], blue = pixels[p+2];
      if (dominant <= 105 || dominant <= other * 1.8 || dominant <= blue * 1.8) continue;
      const x = p / 4 % image.width, y = Math.floor(p / 4 / image.width);
      count++; sx += x; sy += y; left = Math.min(left, x); right = Math.max(right, x);
    }
    return {count, x: count ? sx / count : null, y: count ? sy / count : null, left, right};
  })()`);
}

async function frozenTest(open, pages) {
  for (const view of ['godot', '3d']) {
    for (const id of [1, 2]) {
      const page = await open(`/${view}/?screen=${id}&debug`, true);
      pages.push(page);
      await until(() => page.eval('typeof window.testSnapshot === "function"'), 'fixture socket');
      await until(
        () =>
          page.eval(
            `${view === 'godot' ? '!!window.liquidGalaxy' : '!!document.querySelector("canvas")'}`
          ),
        `${view} startup`
      );
      if (view === '3d') await page.eval('document.querySelector("#debug").hidden = true');
    }
  }
  for (const [step, x] of [
    ['left', 915],
    ['seam', 1080],
    ['right', 1245]
  ]) {
    const fixture = JSON.stringify({
      camera: { x: 0, y: 0, z: 0 },
      settings: { color: '#00ff00', cameraZoom: 1 },
      objects: [{ id: 1, x, y: 960, z: 0, radius: 90, color: '#00ff00' }]
    });
    await Promise.all(pages.map((page) => page.eval(`window.testSnapshot(${fixture})`)));
    await until(
      async () =>
        (
          await Promise.all(pages.slice(0, 2).map((page) => page.eval(`${data}?.entities === "1"`)))
        ).every(Boolean),
      'first Godot fixture frames'
    );
    await delay(1000);
    const samples = [];
    for (const [i, page] of pages.entries()) {
      samples.push(await colorPixels(page, `${step}-${i < 2 ? 'godot' : 'three'}-${(i % 2) + 1}`));
    }
    console.log(JSON.stringify({ fixture: step, samples }));
    for (const i of [0, 1]) {
      const actual = samples[i];
      const reference = samples[i + 2];
      const visible = step === 'seam' || (step === 'left' ? i === 0 : i === 1);
      assert.equal(actual.count > 30, visible, `Godot visibility ${step}/${i + 1}`);
      assert.equal(reference.count > 30, visible, `Three.js visibility ${step}/${i + 1}`);
      if (visible) {
        assert(
          Math.abs(actual.x - reference.x) < 1.25 && Math.abs(actual.y - reference.y) < 1.25,
          `Cross-renderer centroid mismatch at ${step}/${i + 1}`
        );
      }
    }
    if (step === 'seam') {
      assert.equal(samples[0].right, 269);
      assert.equal(samples[1].left, 0);
      assert(Math.abs(samples[0].y - samples[1].y) < 1);
    }
  }
}

try {
  const debuggerPort = await until(
    async () =>
      (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split(
        /\r?\n/
      )[0],
    'Chrome debugging port',
    15000
  );
  const endpoint = `http://127.0.0.1:${debuggerPort}`;
  const version = await (await fetch(endpoint + '/json/version')).json();
  console.log(version.Browser);
  const browser = await protocol(version.webSocketDebuggerUrl);
  const open = (path, frozen, preload) => openPage(browser, endpoint, path, frozen, preload);
  const mode = process.argv[2];
  try {
    if (mode === 'crossing-resize') {
      await runRig(3, () => testCrossingResize({ open, until }));
    } else if (mode === 'crossing-controller') {
      await runRig(1, () => testCrossingController({ open, until }));
    } else if (mode === 'crossing') {
      const { gpu } = await browser.send('SystemInfo.getInfo');
      console.log(
        JSON.stringify({
          renderer: gpu.auxAttributes.glRenderer,
          gpu: gpu.devices[0]?.deviceString
        })
      );
      const runs = process.argv[3] ? [Number(process.argv[3])] : [1, 3, 5];
      for (const screens of runs) {
        await runRig(screens, async () => {
          await testCrossing({ open, screens, output, until, delay });
        });
      }
    } else {
      const runs = mode === 'frozen' ? [] : mode ? [Number(mode)] : [1, 3, 5];
      for (const screens of runs) {
        await runRig(screens, async () => {
          const pages = [];
          try {
            await liveTest(open, screens, pages);
          } finally {
            for (const page of pages) await page.close();
          }
        });
      }
      if (!mode || mode === 'frozen') {
        await runRig(3, async () => {
          const pages = [];
          try {
            await frozenTest(open, pages);
          } finally {
            for (const page of pages) await page.close();
          }
        });
      }
    }
  } finally {
    browser.close();
  }
} finally {
  await stop(chrome);
  for (const message of messages) console.error(message);
  if (
    [...messages].some((message) =>
      /SCRIPT ERROR|WebGL context lost|Uncaught|failed to fetch/i.test(message)
    )
  ) {
    process.exitCode = 1;
  }
}
