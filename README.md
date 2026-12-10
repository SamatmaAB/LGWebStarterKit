# Liquid Galaxy Web Starter Kit

A professional, "Google Developer Expert" level starter kit for building high-performance Liquid Galaxy applications using standard Web Technologies.

This project demonstrates how to distribute authoritative scene state across displays using **Node.js**, **Socket.IO**, **Three.js**, **HTML5 Canvas**, and **Godot Web**.

## 🚀 Key Features

- **Unified State Architecture**: A single "Authoritative Server" calculates physics (3D position, velocity) and broadcasts state to all clients 60 times per second.
- **Dual Visualizers**:
  - **2D Mode**: High-performance HTML5 Canvas implementation using coordinate shifting.
  - **3D Mode**: Advanced Three.js implementation using `camera.setViewOffset` for seamless panoramic rendering across screens.
- **"The Aquarium" 3D Demo**: Features a transparent glass box, synchronized camera orbiting (parallax), and dynamic view zooming.
- **Dynamic Rig Sizing**: Configurable for any number of screens (3, 5, 7, etc.) via environment variables.
- **Virtual Viewport**: Automatically scales the massive Liquid Galaxy resolution (e.g., 3240x1920) to fit inside your laptop screen for easy testing.
- **Mobile Controller**: A responsive UI to control:
  - Ball Speed & Color
  - Gravity Mode
  - **Live 3D Camera Zoom**
  - Reset Simulation

## 🛠️ Installation

1.  **Clone the repository**
2.  **Install dependencies**:
    ```bash
    npm install
    ```

## 🏁 Running the Project

### Standard Start (3 Screens)

The default mode assumes a standard 3-screen Liquid Galaxy rig.

```bash
npm start
```

### Custom Rig Size

You can configure the number of screens using the `SCREENS` environment variable. The system will automatically recalculate the world logic and client configurations.

```bash
# Example: 5-Screen Rig
SCREENS=5 npm start
```

### Accessing the Views

Once the server is running (default port `3000`), open your browser:

- **Controller**: [http://localhost:3000/controller](http://localhost:3000/controller)
- **2D Visualizer**:
  - Screen 1: [http://localhost:3000/2d?screen=1](http://localhost:3000/2d?screen=1)
  - Screen 2: [http://localhost:3000/2d?screen=2](http://localhost:3000/2d?screen=2)
  - Screen 3: [http://localhost:3000/2d?screen=3](http://localhost:3000/2d?screen=3)
- **3D Visualizer**:
  - Screen 1: [http://localhost:3000/3d?screen=1](http://localhost:3000/3d?screen=1)
  - Screen 2: [http://localhost:3000/3d?screen=2](http://localhost:3000/3d?screen=2)
  - ...etc

## Galaxy Defenders

Galaxy Defenders is a 3D space survival game for one or two pilots. Fly above and below asteroids, watch the side displays for incoming drones, and clear each wave together. Pilots share the team score, and the round ends when the last pilot goes down.

1. Build the shared Godot Web export with `npm run build:godot` and start the Node server with `npm start`. See [Godot setup](#godot-web-aquarium) for the pinned engine and templates.
2. Open [the arena](http://localhost:3000/defenders/?screen=1) in one browser window per display, with `screen=1` through the configured `SCREENS` value from left to right. Set `SCREENS=1` for a single view, or use three or five side-by-side browser windows. Add `&scale=0.5` or `&scale=0.25` to reduce the render workload during local testing while keeping the same tile geometry.
3. Open the [Pilot 1 controller](http://localhost:3000/defenders/controller/?player=1). For co-op, open the [Pilot 2 controller](http://localhost:3000/defenders/controller/?player=2) in a separate window or device. The lowest occupied pilot number controls deploy, pause, resume, and restart.
4. Press **Deploy**. On desktop use **WASD** for horizontal flight, **Space** to ascend, **Ctrl** to descend, **Shift** to boost, the **mouse** to steer your aim in yaw and pitch, and **left click** to shoot. **Esc** pauses or resumes, **Enter** deploys, and **R** restarts. In a display window, add `&player=1` or `&player=2` and click the arena to capture the mouse. Leave that pilot's separate controller closed. If your browser intercepts a Ctrl combination, **C** also descends.
5. On a mobile controller, drag the left pad to fly and the right pad to steer and fire. Use the **Fire** button to hold your aim while shooting. Hold **Ascend**, **Descend**, or **Boost** for the other flight actions. On a desktop controller page, move and click inside the aim pad to aim and fire.
6. Clear the drones to advance waves. Larger orange drones enter on wave 3. The controller shows health, points, survival time, and shots hit for each pilot. Toggle **Sound off** on the display that should play effects audio.

The display client renders about 220 ms behind the server to absorb network jitter. Keep the displays visible and use the same server origin on every device. Pilot seats are reserved for 15 seconds after a disconnect so the same tab can reclaim its seat. If both pilots leave, the match pauses until a returning host resumes it. The server hosts one match on the LAN.

Run `npm test` for simulation and synchronization regression tests. For browser verification, build the export, set `CHROME_BIN` if needed, and run `node scripts/test-godot-browser.mjs defenders`. Append `1`, `3`, or `5` to run one layout. Run `node scripts/test-godot-browser.mjs defenders-controls` to exercise desktop pointer lock and flight. Set `GODOT_TEST_GPU=hardware` to try accelerated rendering and `GODOT_TEST_SCALE=1` to benchmark full-size 1080 × 1920 backing canvases. The test reports the actual GPU renderer, timing samples, and PNG captures. It starts a separate local server and injects independent incoming snapshot delays, jitter, and loss on the multi-display runs.

[Galaxy Defenders implementation and verification](docs/galaxy-defenders-report.md)

## Godot Web aquarium

The Godot viewer renders the server's aquarium on a separate canvas for each display. It uses the same controller and server state as the Canvas and Three.js views. See [the integration report](docs/godot-poc-report.md) for verification results and [the architecture investigation](GODOT_INTEGRATION.md) for the projection derivation.

### Build and run

1. Install Node.js 22.15 or newer and run `npm ci`.
2. Install [Godot 4.7.2 stable](https://github.com/godotengine/godot-builds/releases/tag/4.7.2-stable) and its matching export templates through **Editor → Manage Export Templates**. For a manual, Web-only installation, extract `templates/web_nothreads_release.zip` from the official `export_templates.tpz` into Godot's `export_templates/4.7.2.stable/` directory. On Windows this is normally under `%APPDATA%\Godot`.
3. With Godot on your PATH, run `npm run build:godot`. If it is installed elsewhere, set `GODOT_BIN` to the full path to its executable. On Windows PowerShell, for example:

   ~~~powershell
   $env:GODOT_BIN = 'C:\Tools\Godot\Godot_v4.7.2-stable_win64.exe'
   npm.cmd run build:godot
   npm.cmd start
   ~~~

4. Open [Screen 1](http://localhost:3000/godot/?screen=1), [Screen 2](http://localhost:3000/godot/?screen=2), and [Screen 3](http://localhost:3000/godot/?screen=3) in separate visible windows. Use the [existing controller](http://localhost:3000/controller/) to change zoom, speed, and gravity, add balls, or reset. The [Three.js viewer](http://localhost:3000/3d/?screen=2) can run alongside them.

The export uses the Compatibility renderer and a single-threaded release preset. It writes to `public/godot/build/`, which is ignored by Git. Rebuild after editing `godot/`. Express serves the generated assets and the viewer from the same origin. Godot 4.7.2 checks for WebAssembly-capable browser support, WebGL 2 and a secure context. Localhost works for development. For a LAN rig, serve the same origin over HTTPS and forward the Socket.IO routes and upgrades.

Set `SCREENS` before starting Node to change the rig size. For example, in PowerShell use `$env:SCREENS = '5'` followed by `npm.cmd start`. Open `/godot/?screen=1` through `/godot/?screen=5` on that server. Omitting `screen` selects the first tile. The Godot page reports a configuration error for an ID outside the rig. The canvas keeps its portrait aspect as the window changes size.

### Verify locally

- Run `npm test` for the Node and bridge tests.
- With `GODOT_BIN` set in PowerShell, run `& $env:GODOT_BIN --headless --path godot --script res://tests/test_projection.gd`. The equivalent with Godot on PATH is `godot --headless --path godot --script res://tests/test_projection.gd`.
- Build the export and run `node scripts/test-godot-browser.mjs` with Chromium on PATH, or set `CHROME_BIN` to the Chrome executable. The script starts its own Express servers on port 43874 and launches an isolated Chromium profile. It checks one, three and five displays, controller actions, reconnect, resize and a frozen Godot/Three.js projection comparison. Supply `1`, `3`, `5` or `frozen` as the argument to run one scenario. To run the comparison offline, set `THREE_MODULE` to a local copy of the exact [Three.js r160 module](https://unpkg.com/three@0.160.0/build/three.module.js). Screenshots and the isolated browser profile are written to `.local-godot/browser/` by default.
- For a manual check, arrange the display windows left to right. Use identical viewport sizes, watch a sphere cross a seam, then unplug and reconnect one display's network. Add `&debug` to a Godot URL to expose the applied snapshot's entity count and zoom as data attributes on the canvas.

## 🏗️ Architecture Overview

The project follows a **Server-Authoritative** model to ensure synchronization.

### 1. The Server (`server/index.js`)

- **Physics Loop**: Runs at 60 ticks/second. Updates the position (`x, y, z`) of all objects and the camera (`orbit`).
- **Dynamic Config**: Intercepts requests to `/common/config.js` to serve custom dimensions based on the `SCREENS` env var.
- **Broadcaster**: Emits the full `gameState` object to all connected clients.

### 2. The Clients (`public/`)

- **Display replicas**: The clients render the latest state received from the server. Each browser presents its frames on its own schedule, so display timing can vary across screens.
- **Config (`public/common/config.js`)**: Shared constants for resolution (Defaults to **1080x1920 Portrait** per screen).
- **Viewport Scaling**: A custom utility (`viewport.js`) scales the render canvas to fit your dev window while maintaining the strict 1:1 aspect ratio of the production screens.

### 3. The "Magic" (Multi-Screen Rendering)

- **2D**: Uses `globalOffsetX`. Screen 2 draws the world shifted left by 1080px.
- **3D**: Uses `camera.setViewOffset()`. This modifies the internal projection matrix to skew the view frustum. It allows 3 separate cameras to act as "slices" of one giant wide-angle lens.

## 📱 Controller Controls

- **Speed**: Multiplier for the ball's velocity vector.
- **Color**: Live hex code update for the ball material.
- **3D Camera Zoom**: Moves the camera closer/further from the center.
  - _Low value (0.5)_: Close-up action.
  - _High value (3.0+)_: Full view of the "Aquarium".
- **Gravity**: Enables Y-axis gravity simulation.

## 🤖 Expert Agent Pipeline

This repository is "Agent-Hardened" with a built-in 6-stage mentoring system designed to guide you from idea to a "Wow-Factor" graduation.

1.  **Initialize (`lg-init`)**: Setup your project identity, rig configuration, and repository hygiene.
2.  **Brainstorm (`lg-brainstormer`)**: Collaborative design focusing on visual impact and architecture.
3.  **Plan (`lg-plan-writer`)**: DetailedImplementation roadmap with built-in educational checkpoints.
4.  **Execute (`lg-exec`)**: Guided implementation in logical batches with verification steps.
5.  **Review (`lg-code-reviewer`)**: Professional OSS-grade audit for performance, memory, and sync.
6.  **Quiz (`lg-quiz-master`)**: The "TV Show" finale! A 5-question technical evaluation of your learning outcomes.

**⚠️ PROMINENT GUARDRAIL**: The **Skeptical Mentor** (`lg-skeptical-mentor`) is active throughout the journey to ensure you are building real understanding, not just copy-pasting code.

## 🎓 Educational Notes

- **Best Practices**: Code uses `geometry.dispose()` and `material.dispose()` in Three.js to prevent memory leaks—critical for long-running installations.
- **CSS Variables**: Styling uses `:root` variables for easy theming.
- **No Magic Numbers**: All dimensions are derived from the `CONFIG` object, making the system adaptable to different screen resolutions.

### 🛠️ Professional Quality Tools
This starter kit comes pre-configured with the same tools used by professional engineering teams at Google and top tech companies:
- **ESLint**: Enforces code quality and catches potential bugs (`npm run lint`).
- **Prettier**: Ensures consistent code formatting (`npm run format`).
- **JSDoc & TypeScript**: Provides type safety in `.js` files without a compile step (`npm run check-types`).
- **Vitest & Coverage**: Standardized unit testing for server logic (`npm run test`, `npm run coverage`).

Students are expected to keep `npm run check-types` passing at all times!
