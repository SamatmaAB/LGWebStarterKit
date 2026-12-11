# The Last Crossing · Liquid Galaxy Web Starter Kit

**The Last Crossing** is a single-player 2.5D sword RPG that runs in the browser across one, three, or five displays. Follow an authored mountain pass from the lookout to a guarded courtyard, rest at the shrine, and cross the bridge to face the gate captain. The run ends when you walk through the opened gate.

The game uses **Godot 4 and GDScript** for the 3D world, camera, characters, animation, effects, and audio. **Node.js** runs the authoritative game simulation. **Express** serves the browser game and touch controller, and **Socket.IO** carries input, state, and clock synchronization. Each display renders a slice of the same perspective camera view. The current installation uses one browser window and one Godot canvas per panel.

- [Build and run](#build-and-run)
- [Set up the displays](#set-up-the-displays)
- [Play the game](#play-the-game)
- [How the game works](#how-the-game-works)
- [Verification and results](#verification-and-results)
- [Deployment and remaining limitations](#deployment-and-remaining-limitations)

## Build and run

1. Install Node.js 22.15 or newer. Run the commands below from the repository root.
2. Install [Godot 4.7.2 stable](https://github.com/godotengine/godot-builds/releases/tag/4.7.2-stable). Install its matching export templates through **Editor → Manage Export Templates**. To install only the Web template manually, extract `templates/web_nothreads_release.zip` from the official `export_templates.tpz` into `%APPDATA%\Godot\export_templates\4.7.2.stable\` on Windows.
3. In PowerShell, set the path to your Godot executable and build. The example uses the local editor path from development. Change it if your editor is installed elsewhere. When `godot` is on your PATH, the build works without `GODOT_BIN`.

   ~~~powershell
   npm.cmd ci
   $env:GODOT_BIN = (Resolve-Path '.\.local-godot\Godot_v4.7.2-stable_win64.exe').Path
   npm.cmd run build:godot
   ~~~

4. In the same terminal, choose a display count and start the server.

   ~~~powershell
   $env:SCREENS = '3'
   npm.cmd start -- 3000
   ~~~

   Use `'1'` for solo window testing or `'5'` for five displays. Stop the server with **Ctrl+C** before changing the count and starting again. Changing the count does not require a Godot rebuild.

The build script checks the editor version and exports a **single-threaded release build** with the Compatibility renderer. It writes generated files into the Git-ignored `public/godot/build/` directory. Build once after checkout and rebuild after editing Godot scenes, scripts, or assets. Browser HTML, CSS, and JavaScript are served directly and can be refreshed separately. [Build script](scripts/build-godot.mjs) · [Export preset](godot/export_presets.cfg) · [Godot project settings](godot/project.godot)

## Set up the displays

Use **separate visible browser windows**, place them left to right by screen ID, and open only one window with `play=1` for keyboard control. The following links assume the server is running on port 3000.

| Rig | Open in left-to-right order |
| --- | --- |
| 1 screen | [Screen 1 · controls](http://localhost:3000/crossing/?screen=1&play=1) |
| 3 screens | [Screen 1](http://localhost:3000/crossing/?screen=1) · [Screen 2 · controls](http://localhost:3000/crossing/?screen=2&play=1) · [Screen 3](http://localhost:3000/crossing/?screen=3) |
| 5 screens | [Screen 1](http://localhost:3000/crossing/?screen=1) · [Screen 2](http://localhost:3000/crossing/?screen=2) · [Screen 3 · controls](http://localhost:3000/crossing/?screen=3&play=1) · [Screen 4](http://localhost:3000/crossing/?screen=4) · [Screen 5](http://localhost:3000/crossing/?screen=5) |

- **Physical portrait panels.** The default `fit=portrait` preserves each panel's configured 1080 × 1920 aspect ratio. The browser fits the image inside the window, which can leave margins.
- **Desktop windows.** Append `&fit=window` to every URL to fill each window. Godot recalculates the projection on resize. Use matching viewport aspect ratios and align the windows vertically so their adjoining edges show corresponding parts of the scene.
- **Render scale.** Append `&scale=0.5` to reduce GPU load when several windows share a computer. This uses half the rendering resolution along each axis without changing the panel's framing. The supported scales are `0.25`, `0.5`, and `1`. The default is `1`.
- **Touch controller.** Open the display URLs without `play=1`, then open [the controller](http://localhost:3000/crossing/controller/) and claim the swordsman there. On a phone, use the rig server's reachable address in place of `localhost`. Only one browser owns the controls at a time.
- **Control recovery.** If the game says the swordsman is controlled in another window, close the previous controlling display or controller. The server reserves its seat for up to 15 seconds after disconnection. An authorized reconnect can reclaim it. Refresh or claim control once the seat is free, then resume the game.
- **Audio.** Click **Sound off** to enable ambience and combat sounds. Enable it on one display to avoid playing the same effect from several windows.

## Play the game

Click **Begin crossing** or press **Enter** in the controlling window. Move through the lookout and defeat both courtyard guards to open the gate. At the shrine, rest to recover health, gain one flask, and establish a retry checkpoint. On the bridge, watch for the captain's amber windup and strike during recovery. Defeat him and walk through the final gate to finish the run.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Move along and across the route |
| J or left click | Quick slash |
| K or right click | Heavy strike, which can stagger the shield guard |
| Shift | Block while facing the attacker |
| Space | Dodge |
| E | Rest at the shrine when in range |
| Q | Drink a flask |
| Esc | Pause or resume |

A frontal quick slash can be deflected by the shield guard. Heavy attacks use more stamina and have a longer commitment. If the swordsman falls after resting at the shrine, retrying resumes from that checkpoint. The controller has a touch movement pad and equivalent action buttons. [Game input](public/crossing/input.js) · [Touch controller](public/crossing/controller/index.html)

## How the game works

~~~mermaid
flowchart LR
    Input["Keyboard, mouse, or touch controller"] -->|Input and actions| Sim["Node.js authoritative RPG simulation"]
    Sim -->|Snapshots and clock replies| Bridge["Browser timeline and JavaScriptBridge"]
    Bridge --> Left["Godot · left camera slice"]
    Bridge --> Center["Godot · center camera slice"]
    Bridge --> Right["Godot · right camera slice"]
    Sim -->|Status| Touch["Browser touch controller"]
~~~

The timeline and JavaScript bridge run independently inside each display browser. The three slices above illustrate a three-screen rig. All clients use the same rules and camera state from the server.

| Layer | Responsibility | Source |
| --- | --- | --- |
| Express and rig configuration | Serves the game and export assets. Generates panel dimensions from the configured screen count. The default rig uses three portrait panels at 1080 × 1920 each. | [Server entry point](server/index.js) · [Rig validation](public/godot/rig-config.js) |
| Game simulation | Owns movement, enemy behavior, attack timing, damage, health, stamina, flasks, gates, checkpoints, and game phases. | [RPG rules](server/crossing/simulation.js) |
| Socket.IO | Runs the `/crossing` namespace, routes input from the controlling seat, and distributes snapshots and controller status. | [RPG namespace](server/crossing/namespace.js) |
| Browser presentation | Boots the Web export, manages the canvas and HUD, estimates server time, buffers snapshots, and sends interpolated frames into Godot. | [Display page](public/crossing/display.js) · [Web shell](public/godot/web-shell.js) · [RPG interpolation](public/crossing/presentation.js) |
| Godot | Builds and renders the fortress, poses the swordsman and enemies, follows the shared camera target, draws combat cues, and plays audio. | [Arena scene logic](godot/crossing/arena.gd) · [Character visuals](godot/crossing/fighter.gd) · [Environment and audio](godot/crossing/visuals.gd) |

### Authoritative game rules

The Node server advances the simulation at **30 ticks per second**. The controller sends movement and action intent. The server decides whether an action can occur and whether it hits, is blocked, or spends stamina. Displays receive authoritative results and animate them. Godot does not calculate a separate combat outcome on each panel.

The session progresses through lobby, play, pause, defeat, and victory. If the controlling browser disconnects during play, the server clears pending actions and pauses the run. The controller receives status updates at up to **15 Hz**, while display snapshots are sent at up to **30 Hz**. Run state and shrine checkpoints live in server memory, so restarting Node ends the current run. [Simulation](server/crossing/simulation.js) · [Socket lifecycle](server/crossing/namespace.js)

### Shared presentation timeline

1. Snapshots carry a server session identifier, a run epoch, a tick, and a monotonic timestamp. The browser estimates server time using round-trip probes, favors the lowest-latency recent sample, and applies clock corrections gradually.
2. Each display keeps up to **48 snapshots** in timestamp order. The buffer handles out-of-order arrivals, rejects duplicate ticks and old epochs, and clears history at a new run epoch. Reconnecting creates a fresh clock estimate and buffer.
3. Each display targets **estimated server time minus 150 ms**. It interpolates between snapshots that bracket that time. When a usable later sample is missing, or the gap exceeds **350 ms**, it holds the previous known state.
4. When the Godot scene is ready, it receives rig configuration through `JavaScriptBridge` and pulls a presentation frame during its render loop. Character motion and camera movement use interpolated state. Attack poses, sparks, and audio cues follow the presented ticks and server events.

The delay gives snapshots time to arrive despite jitter. It also contributes to the time between an input and its visible result. Browser windows still submit frames independently, so two displays can show slightly different moments under load even when they target the same server time. [Clock and snapshot buffer](public/common/snapshot-timeline.js) · [Shared display adapter](public/common/timed-display.js) · [Scene bridge](godot/crossing/arena.gd)

### Shared perspective and screen seams

Every panel uses the same Camera3D pose. The rig projection computes the full horizontal range of the near plane from the panel count, dimensions, and vertical field of view. Screen IDs are one-based. Screen 1 takes the leftmost slice, and each later ID takes the next slice to the right. Godot applies each slice through `Camera3D.set_frustum()`, including its horizontal offset.

Adjacent slices share a frustum edge. This makes an object crossing the boundary retain its perspective and position if both sides render the same frame. In `fit=window` mode, each viewport recomputes its projection from its visible dimensions. Matching viewport aspect ratios keep neighboring windows geometrically consistent. Physical bezels, angled panels, and differences in refresh timing require separate verification. [Rig camera](godot/rig_camera.gd) · [Camera regression test](godot/tests/test_projection.gd)

### World, characters, and effects

The route is authored as one connected 3D environment with stonework, banners, lamps, shrubs, gates, and a distant painted gorge backdrop. Characters move across the width and depth of a grounded route. The raised perspective camera and the 3D architecture give the game its 2.5D presentation. Guard and captain windups are visible in their poses and effects so the player can respond before a hit resolves. Static stonework and sparks use mesh batches to reduce rendering overhead. [Environment and effects](godot/crossing/visuals.gd) · [Mesh batching](godot/crossing/mesh_batch.gd) · [Art notes](docs/last-crossing.md#art-and-audio)

## Verification and results

| Check | Recorded result |
| --- | --- |
| JavaScript, types, and lint | All 29 JavaScript tests passed. Type checking and targeted ESLint on the new modules passed. Tests cover game rules and timeline behavior. |
| Godot projection | All nine camera tile cases passed across one-, three-, and five-screen rigs. |
| Actual Web gameplay | Hardware-accelerated Chrome on Intel Iris Xe reached victory with one, three, and five browser windows at `scale=0.5`. The walkthrough cleared the courtyard, activated the shrine, defeated the captain, and crossed the gate. Pause and resume also passed. |
| Network jitter and seams | Multi-window runs used independent snapshot delays and packet loss. In a paused scene, adjoining tiles agreed on the swordsman's projection within **0.001 tile units**. Live timing spot checks showed occasional large offsets in the five-window run. |
| Window resizing | Browser checks exercised 640 × 400 and 330 × 540 window pairs. Window-fit mode filled the viewport and maintained normalized seam alignment. Portrait mode retained the fixed panel ratio. |
| Touch input | An emulated touch browser passed movement, slash, and pause checks. Physical phone play and audio verification remain open. |

These are results from browser runs on one development PC. The paused projection check measures spatial alignment. The live diagnostic check samples software presentation timing. Physical panel timing and sustained full-resolution frame rates remain unmeasured for this RPG. [Implementation and verification notes](docs/last-crossing.md#verification)

### Reproduce the checks

Run the following after building the export. Set `CHROME_BIN` to your Chromium executable if the test cannot locate it. The example shows the default Chrome installation path on Windows.

~~~powershell
npm.cmd test
npm.cmd run check-types
& $env:GODOT_BIN --headless --path godot --script res://tests/test_projection.gd

$env:CHROME_BIN = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:GODOT_TEST_GPU = 'hardware'
$env:GODOT_TEST_SCALE = '0.5'
$env:GODOT_TEST_OUTPUT = '.local-godot/browser'

node scripts/test-godot-browser.mjs crossing 1
node scripts/test-godot-browser.mjs crossing 3
node scripts/test-godot-browser.mjs crossing 5
node scripts/test-godot-browser.mjs crossing-resize
~~~

The harness starts its own Express server, uses an isolated browser profile, drives the exported game with browser input, and saves captures to the configured output folder. Set `GODOT_TEST_PORT` if the default test port, **43874**, is occupied. Set `GODOT_TEST_SCALE` to `'1'` to measure full-resolution play on your hardware. [Browser harness](scripts/test-godot-browser.mjs) · [RPG playthrough](scripts/test-crossing-flow.mjs) · [Rules tests](tests/crossing-simulation.test.js) · [Timeline tests](tests/crossing-sync.test.js)

## Deployment and remaining limitations

- **Browser delivery.** Use a WebAssembly and WebGL 2 capable browser. Localhost works for development. For a LAN installation, serve the game and generated assets from a trusted HTTPS origin and forward Socket.IO requests and WebSocket upgrades through that same origin. Open each tile against the same server.
- **Display geometry.** The implemented rig assumes a flat row of equal panels. Arrange the windows left to right and use matching viewport aspect ratios. Physical bezel compensation and angled-panel calibration remain outside the current implementation.
- **Timing and performance.** The 150 ms presentation buffer reduces sensitivity to network jitter. Browser scheduling and GPU load still affect when each display renders. Full-resolution five-panel play and physical seam timing require measurements on the target rig.
- **Current architecture.** The game remains a browser deployment with one Godot canvas per display. A single-canvas panorama spanning several monitors is a possible future browser mode. The current build uses the distributed display mode described above.
- **Scope.** The game supports one player, one authored route, and an in-memory checkpoint. The controller and display windows participate in the same run.
