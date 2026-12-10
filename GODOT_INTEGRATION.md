# Godot integration with Liquid Galaxy

## Recommendation

Add a standalone Godot 4 Web client at `/godot/?screen=N`, served from the existing Express origin. Give it a single Godot canvas and a small browser JavaScript adapter that uses the existing Socket.IO client. Keep Node authoritative for the first proof of concept. Render the current aquarium state in Godot, and use `/3d/` as the projection reference and `/controller/` to drive both renderers. This exercises the two hardest parts of the integration, the WebAssembly bridge and the per-screen projection, with the existing simulation and wire protocol.

For a reusable framework, extract a renderer-independent contract for rig layout, camera pose, entity state, and presentation time after the PoC proves the rendering path. The current ball simulation is a useful fixture. Its state format and timing are specific to the demo.

**Evidence.** Repository inspected at `7e2aa70`. The existing unit suite and a local HTTP/Socket.IO smoke check were run. Godot API behavior and frustum math were checked against upstream documentation and source. A Godot export, browser-rendered seam comparison, and physical-rig trial remain implementation milestones.

## 1. Repository and runtime

| Area | Contents and role |
| --- | --- |
| Root | [README.md](README.md) documents setup, routes, and the demo. [package.json](package.json) defines Node ES modules, entry point, dependencies and scripts. [package-lock.json](package-lock.json) pins Express 4.22.1, Socket.IO 4.8.1 and its Engine.IO 6.6.4 dependency. |
| `server/` | [index.js](server/index.js#L1) contains HTTP hosting, rig config, simulation and Socket.IO handlers in one process. [utils.js](server/utils.js#L1) defines offset and velocity helpers. [utils.test.js](server/utils.test.js#L1) tests those helpers. The running server and visualizers calculate offsets and velocity separately. |
| `public/2d/` | [index.html](public/2d/index.html) loads the same-origin Socket.IO bundle, shared CSS and [sketch.js](public/2d/sketch.js#L1). The renderer uses the browser's Canvas 2D API directly. |
| `public/3d/` | [index.html](public/3d/index.html#L18) loads the Socket.IO bundle and maps `three` to Three.js r160 on unpkg. [scene.js](public/3d/scene.js#L11) owns the scene graph, camera, renderer and render loop. Three.js runs from the CDN. The npm package manifest contains Three.js types for tooling. |
| `public/controller/` | [index.html](public/controller/index.html#L15) contains the controls and Socket.IO event handlers. It imports config, then connects with same-origin `io()`. |
| `public/common/` and `public/css/` | [config.js](public/common/config.js#L1) is the static three-panel config. Express handles its URL first and serves a dynamic equivalent. [viewport.js](public/common/viewport.js#L8) fits canvases using CSS. [styles.css](public/css/styles.css) styles the controller, canvas and screen label. [Dynamic route](server/index.js#L35) |
| Tooling and docs | ESLint, Prettier, TypeScript/JSDoc checking, Nodemon, Vitest and V8 coverage. `.agent/skills/` holds repository mentoring workflows, and [test-rig.md](.agent/workflows/test-rig.md) documents manual multi-window testing. The tracked architecture map, learning journal and tech-debt files are empty. Other `docs/` directories are placeholders. `node_modules/` and `coverage/` are ignored local outputs. [Scripts](package.json#L7) · [JS checking](jsconfig.json) · [Ignore rules](.gitignore) |

The tracked runtime is plain HTML/CSS/JavaScript with Express static hosting. There is no front-end build pipeline, database, Godot project, container or deployment manifest, or physical-rig launcher in this checkout.

## 2. Authority, transport and scene synchronization

The **Node server is the master of simulation state**. The static config calls Screen 1 “Master/Left,” but its only special behavior is that it is the default screen ID and displays the leftmost slice. Any physical machine can host Node if the other machines can reach it. The browser controller sends inputs. Both display pages are replicas that use the same event stream and select a local view. The display ID lives in the page URL and is neither sent to nor assigned by the server. [Server and routes](server/index.js#L28) · [Screen ID](public/common/config.js#L16) · [Controller](public/controller/index.html#L41)

~~~mermaid
flowchart LR
    C["Controller browser"] -->|"Settings, spawn, reset"| S["Node + Express + Socket.IO<br/>Authoritative in-memory simulation"]
    S -->|"Settings changes"| C
    S -->|"State updates"| C
    S -->|"Same state updates"| L["Display 1<br/>Left slice"]
    S -->|"Same state updates"| M["Display 2<br/>Middle slice"]
    S -->|"Same state updates"| R["Display 3<br/>Right slice"]
    H["Express dynamic config and static assets"] --> L
    H --> M
    H --> R
~~~

Express serves `public/` and the server starts on port 3000 by default, with the first positional argument used as the port override. The same HTTP server hosts the default Socket.IO endpoint and browser bundle. Socket.IO events carry JavaScript objects serialized over Engine.IO, using WebSocket when available and HTTP long-polling support. Socket.IO preserves message order on a connection and provides at-most-once arrival by default. The starter kit uses a single broadcast audience. [Server setup](server/index.js#L7) · [Routes](server/index.js#L60) · [Socket.IO transports](https://socket.io/docs/v4/) · [Delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)

| Event | Direction | Observed behavior |
| --- | --- | --- |
| `state-update` | Server → displays and controller sockets | At connection, the server sends raw `gameState` including velocities. The nominal 60 Hz interval sends `settings`, `camera`, and the complete object list with `id, x, y, z, radius, color`. It rounds positions to two decimals and omits velocities. Reset broadcasts raw state immediately. |
| `update-settings` | Controller → server | Shallow-merges the submitted fields and immediately broadcasts `settings-changed`. The UI sends speed, color, gravity and camera zoom. Its slider comment says “Throttle,” but the input handlers emit directly. |
| `settings-changed` | Server → all | The controller uses it to update widgets. It does not subscribe to the initial `state-update` to initialize those widgets. Display clients pick up changed settings from the next state update. |
| `spawn-ball` | Controller → server | Adds a center-spawned ball with randomized velocity and color. The next interval includes it. `Date.now()` supplies the ID, so two spawns within a millisecond can collide. |
| `reset-ball` | Controller → server | Replaces the entity list with one centered ball, reuses ID 1 and sends the full raw state. Settings and camera sway continue. |

[Snapshot projection and timer](server/index.js#L72) · [Socket handlers](server/index.js#L184) · [Controller inputs and listeners](public/controller/index.html#L41)

Simulation advances once per timer callback, with per-tick velocities, optional Y gravity, and bounces in X/Y and at the Z bounds of a 1000-unit-deep box. The timer targets 60 Hz and has no elapsed-time correction or catch-up. Screens consume the same object IDs and positions, but each displays the latest received sample on its own `requestAnimationFrame`. Three.js reconciles its ID-to-mesh map on message receipt. Canvas draws the current list during its next frame. There is no transmitted tick, timestamp, interpolation buffer, display barrier or hardware frame lock. A reconnect gets current state and subsequent broadcasts. Intermediate missed events have no application-level replay. [Server simulation](server/index.js#L87) · [2D frame loop](public/2d/sketch.js#L29) · [3D reconciliation and frame loop](public/3d/scene.js#L96)

## 3. Rig layout, cameras and rendering

### Screen geometry

`SCREENS` defaults to 3. Each logical panel is 1080 × 1920 portrait and the logical world is `W = 1080 × SCREENS` by `H = 1920`. Served config carries dimensions and derives the count implicitly from their ratio. `?screen=N` is one-based, with a fallback to 1 for missing, zero or unparsable input. Parsing accepts partial integers and has no upper or lower bound check. For the default rig, panel starts are X = 0, 1080 and 2160 from left to right. Each panel starts at Y = 0. There is no live bezel spacing, rotation, angle, monitor discovery or per-panel geometry. The unused `calculateOffset()` helper supports a bezel increment and has tests, but a real bezel model also has to expand the virtual canvas and preserve shared projection units. [Server dimensions and generated config](server/index.js#L15) · [Static config](public/common/config.js#L1) · [Offset helper and test](server/utils.test.js#L4)

Both renderers use a fixed logical backing size and `fitToWindow()` applies a CSS scale of `min(windowWidth / 1080, windowHeight / 1920)`, centering horizontally when there is spare width. CSS fitting preserves the portrait aspect. Shrinking a desktop preview window does not reduce its backing render workload. [Viewport utility](public/common/viewport.js#L8) · [Canvas size](public/2d/sketch.js#L15) · [Three.js renderer size](public/3d/scene.js#L48)

### 2D path

`ctx.translate(-(screenId - 1) × 1080, 0)` makes the screen's world interval visible. A radius-aware X test keeps objects that overlap a seam and canvas clipping handles the part outside the panel. Rendering uses X/Y, circles, per-object color with a global fallback, a translucent trail, glow and a screen-space border. Z and camera are ignored. The shared `shape` field does not drive a draw branch. [2D renderer](public/2d/sketch.js#L22)

### 3D path

- **World.** The aquarium is centered at the origin with a transparent box, edges, grid, fog and lighting. Meshes are unlit spheres. The client converts `(x,y,z)` to `(x - W/2, H/2 - y, z)`. It creates and removes meshes by object ID and disposes removed geometry and materials. [Scene setup](public/3d/scene.js#L11) · [Entity lifecycle](public/3d/scene.js#L111)
- **View.** The server increments its phase by 0.005 per tick, broadcasts `camera.x = sin(phase) × 1500` and `camera.y = cos(0.7 × phase) × 800`, and leaves `camera.z` at its initialized value. These fields are used as camera position components despite the server comment describing a look-at position. Each replica looks at the origin and computes its own camera Z from `H / (2 tan(75°/2)) × cameraZoom`. Zoom moves the camera without changing FOV. Currently `lookAt()` runs before the zoom-derived Z assignment, so a zoom change can produce a transient pose mismatch with the intended formula. Set the complete position before orienting in Godot and compare reference frames at steady zoom. [Server camera](server/index.js#L115) · [Client camera loop](public/3d/scene.js#L167)
- **Projection.** Each camera shares the same eye and orientation and calls `setViewOffset(W, H, (screenId - 1) × w, 0, w, h)`. Three.js sets the aspect from the **full** rig, then crops the near plane to the local rectangle. Lens settings are vertical FOV 75°, near 1, far 10000. At a fixed pose, adjacent frusta share a seam ray; rendering is local per display. This models a flat row of contiguous panels. [Starter-kit camera](public/3d/scene.js#L17) · [Three.js r160 projection code](https://github.com/mrdoob/three.js/blob/r160/src/cameras/PerspectiveCamera.js#L131-L196)

## 4. Local development and physical deployment

Start with `npm install`, then `npm start` or `npm run dev`. Open `http://localhost:3000/2d/?screen=1`, `?screen=2` and `?screen=3` in visible side-by-side windows. Repeat with `/3d/` and keep `http://localhost:3000/controller/` open to change gravity, zoom and object count. For five panels on Windows PowerShell set `$env:SCREENS = '5'` before `npm.cmd start`. The README contains the equivalent POSIX example. The development setup simulates displays with browser windows running actual clients. Use visible windows for timing and GPU tests because background tabs can pause rendering. [README](README.md#L34) · [Test workflow](.agent/workflows/test-rig.md) · [Godot background behavior](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html#background-processing)

For a physical pilot, run one Node process reachable over the rig LAN. Open `http://<server-ip>:3000/3d/?screen=N`, or the corresponding Godot URL when available, on each panel's browser and assign IDs in physical left-to-right order. Set the operating system's portrait orientation and launch one visible fullscreen or kiosk window per display. A controller can use the same server URL on a separate device. These are deployment steps inferred from the browser/server architecture. The repository supplies no kiosk configuration, device provisioning, display calibration or Liquid Galaxy control-plane integration. The active clients call `io()` without a URL, matching the page origin. Both config variants contain an unused `SERVER_URL` that would hard-code HTTP port 3000 for non-localhost names if adopted. A reverse proxy for HTTPS should forward both the regular HTTP routes and Socket.IO WebSocket upgrades. The Three.js baseline also needs access to unpkg or an intentionally vendored copy for an offline rig. [HTTP listener](server/index.js#L257) · [Generated config](server/index.js#L35) · [2D connection](public/2d/sketch.js#L4) · [3D connection](public/3d/scene.js#L5) · [Three.js CDN](public/3d/index.html#L18)

## 5. Godot Web integration options

| Approach | Reuse and changes | Fit for the PoC |
| --- | --- | --- |
| Embed Godot inside an existing client page | Keep the current page and add a Godot canvas or iframe. The same-page version can share the existing Socket.IO connection. An iframe needs explicit page-to-frame messaging, origin checks, and focus/fullscreen coordination. Running both renderers adds contexts and CPU/GPU load. | Useful if the requirement is a Godot widget inside an existing page. The display pages are thin wrappers around their renderers, so there is little existing UI to reuse. |
| Replace the renderer behind `/3d/` | Swap the Three.js scene, loader and canvas for Godot while keeping the config and event contract. Port scene content and projection math into Godot. | A reasonable migration after parity. As a first step it couples the experiment to the current production URL and removes the side-by-side projection reference. |
| Add an independent Godot Web client using the existing server | Serve a new page and export under `/godot/`. A local JavaScript adapter owns Socket.IO and bridges the same events to GDScript. The reference renderers and controller remain available during testing. | **Recommended.** Uses the server unchanged for the PoC transport and isolates engine, canvas and startup changes. A direct Godot-only client would need a Socket.IO-compatible library or a new plain WebSocket endpoint. |

Socket.IO adds protocol framing and connection semantics on top of its transports. Godot's `WebSocketPeer` implements plain WebSocket, so opening the Socket.IO URL with it alone cannot consume `state-update` events. Reusing the project's same-origin browser bundle avoids a protocol adapter on the server. [Socket.IO protocol compatibility](https://socket.io/docs/v4/#what-socketio-is-not) · [Godot WebSocketPeer](https://docs.godotengine.org/en/stable/classes/class_websocketpeer.html)

~~~mermaid
flowchart LR
    U["Existing controller"] -->|"Existing commands"| S["Existing Node authority"]
    S -->|"State snapshots"| V["Canvas 2D and Three.js<br/>Reference clients"]
    S -->|"State snapshots"| J["Per-display /godot/ page<br/>Socket.IO + JS adapter"]
    H["Screen ID + served rig config"] --> J
    J -->|"Config, state, connection status"| G["Godot WebAssembly<br/>GDScript replica"]
    G -.->|"Ready and optional input intents"| J
    J -.->|"Validated commands in later phases"| S
    G --> A["Entity scene + Camera3D<br/>One local panel"]
~~~

### Browser-to-Godot interface

Use a custom HTML shell, or a wrapper using Godot's generated `Engine` loader and canvas. Read the server-provided dimensions and validated URL screen ID in JavaScript. Load the existing `/socket.io/socket.io.js` before boot and expose one small global adapter. GDScript can get that global via `JavaScriptBridge.get_interface()`, register a callback using `create_callback()` and retain the callback reference for the life of the bridge. The callback takes one Array of JavaScript arguments. Define a readiness handshake. Buffer only the newest snapshot until Godot registers, then deliver the initial rig config and state before enabling the scene. Clear stale buffered state on disconnection and resume from the new connection's snapshot. [Godot custom shell](https://docs.godotengine.org/en/stable/tutorials/platform/web/customizing_html5_shell.html) · [JavaScriptBridge tutorial](https://docs.godotengine.org/en/stable/tutorials/platform/web/javascript_bridge.html) · [Callback API](https://docs.godotengine.org/en/stable/classes/class_javascriptbridge.html#class-javascriptbridge-method-create-callback)

Start with a JSON string per snapshot and parse once in GDScript. Handle both existing wire shapes by consuming required fields and treating velocities and object color as optional. Apply the most recent sample on the Godot frame loop with a bounded mailbox. Send reverse commands only when needed, through explicit methods for input intents. Keep network handling out of renderer scripts. Measure copy and parse time before adopting binary payloads or changing snapshot frequency.

### Porting the flat-wall projection

Let `W,H` be full rig dimensions, `x0,y0,w,h` the viewport rectangle in top-left pixel coordinates, `n,f` the clip distances, and `θ` the vertical FOV. Compute the near plane in camera-space units:

~~~text
T = n × tan(θ/2)
B = -T
R = T × W/H
L = -R

left   = L + (R-L) × x0/W
right  = L + (R-L) × (x0+w)/W
top    = T - (T-B) × y0/H
bottom = T - (T-B) × (y0+h)/H
~~~

For the initial fixed-aspect Godot viewport, use `Camera3D.KEEP_HEIGHT` and `set_frustum(top - bottom, Vector2((left + right)/2, (bottom + top)/2), n, f)`. Here the local viewport aspect must be `w/h`. The Godot 4.6 projection source shows that this path treats size as near-plane height and adds the offset to both bounds. With three panels and `n = 1`, expected X centers are approximately `-0.86324, 0, +0.86324`, and the near-plane height is `1.53465`. Outer panels share the same world-space camera transform with the center panel. A translated camera or independent yaw would change the rays. A standalone `Projection` value is useful for reference calculations. The active camera's `set_frustum()` is the route to the rendered view. [Camera3D API](https://docs.godotengine.org/en/stable/classes/class_camera3d.html#class-camera3d-method-set-frustum) · [Godot camera projection](https://github.com/godotengine/godot/blob/4.6-stable/scene/3d/camera_3d.cpp#L249-L264) · [Godot renderer frustum setup](https://github.com/godotengine/godot/blob/4.6-stable/servers/rendering/renderer_scene_cull.cpp#L2394-L2424) · [Godot projection math](https://github.com/godotengine/godot/blob/4.6-stable/core/math/projection.cpp#L366-L372)

Start with matching units and the same object conversion, clip planes and camera target as the reference. Fix the render aspect independently of how CSS scales the canvas, and define a single owner for resize behavior in the shell. Verify edge rays, culling and the actual Web-rendered pixels on the pinned export template. Compare a paused snapshot and seam-crossing grid against the Three.js output. For a flat wall with bezels, add calibrated gaps to the full logical canvas and tile positions. For an angled rig, measure each panel's active corners and the intended eye point. Derive a per-panel view basis and asymmetric near-plane bounds from those measurements, with a shared virtual eye. The current repo gives no physical geometry from which to derive this calibration.

### From ball snapshots to game synchronization

| Data | PoC | Framework extension |
| --- | --- | --- |
| Entity transforms | Use stable per-snapshot IDs and position, radius and color. Create/remove replica nodes by membership in the full list. Apply complete snapshots as a unit. | Add unique entity IDs, prefab IDs and canonical world transforms with declared units and axes, quaternion order, and scale where required. Interpolate position and rotation between ticks. Flag teleports and resets so clients snap instead of blending. |
| Game state and authority | Node retains movement, spawn and reset. Godot replicas render snapshots with local cosmetics only. | Use one authoritative simulation per session. Add schema version, session or epoch ID, monotonic tick, server time, match/level state, and explicit lifecycle semantics. Keep a complete initial and reconnect snapshot. Separate command validation and discrete event acknowledgement from replaceable render updates. |
| Camera and timing | Derive shared pose from the same snapshot and use local projection metadata. | Transmit the full rig-camera pose and lens parameters, tagged with the same tick as entity transforms. Estimate server clock offset from periodic round trips. Render all replicas at a common server-time target behind real time and interpolate camera and entities together. Bound the buffer and recover after stalls, reconnect or epoch changes. |
| Animation and audiovisual events | The demo has no replicated skeletal or state-machine animations. | Send semantic animation state or clip, authoritative start tick, playback rate and transition parameters. Sample local Godot animation at shared presentation time so a late joiner gets the same phase. Include event IDs for one-shot effects. Keep gameplay-affecting animation outcomes in the authority and nominate one audio output during the pilot. |

Keep advancing the game on one authority as complexity grows. If Godot physics, game scripts or root motion become gameplay authority, evaluate a separate headless Godot process behind a Node gateway and define ownership and restart behavior. Running independent full simulations on the browser displays would introduce drift and competing sources of state. Clock alignment can reduce presentation skew. Monitor refresh, compositor timing and scanout still determine the physical presentation boundary.

## 6. Reuse and expected starter-kit changes

| Component | Reuse and scope |
| --- | --- |
| Express HTTP and static hosting | Reuse for the PoC. Place export artifacts under `public/godot/`, serve the generated `index.html` at `/godot/` and keep the export's companion filenames and paths. Verify correct `application/wasm` for `.wasm` and successful `.pck` loading. Change hosting config only if required for MIME, compression, caching or headers. |
| Socket.IO broadcast and controller | Reuse for the PoC with the browser adapter. Keep existing legacy events working as the framework evolves. A versioned game channel can add validation, client roles, bounded entity counts and separate snapshot cadence from simulation cadence. |
| Screen configuration | Consume `/common/config.js` in the browser adapter now. Add a structured rig manifest later with validated IDs and explicit layout rectangles, orientation and optional calibration. Keep legacy config as a compatible view of the manifest if the old renderers still use it. |
| Viewport and projection | Reuse the fitting behavior where it works with the Godot shell. Reimplement local camera setup and coordinate conversion in GDScript from the shared math. Keep the shared camera and panel metadata independent of Three.js and Godot. |
| Simulation and visual assets | Reuse the Node ball simulation as a cross-renderer fixture. Author the Godot nodes, meshes, materials and camera in a Godot project with a reproducible Web export preset. Existing Canvas drawing and Three.js scene graph code stay with their renderers. |
| Tests and tools | Keep existing JS tests. Add later coverage for the real state flow and deployed layout, plus Godot projection and renderer checks. The current utility tests do not exercise the runtime projection, routes or socket contract. |

## 7. Technical risks and validation

| Risk | Validation and mitigation |
| --- | --- |
| Browser and GPU support | Pin a Godot 4 release and matching templates. Start with GDScript, Compatibility renderer and a single-threaded release Web export. Godot Web needs WebAssembly and WebGL 2, and the documented stable Web export excludes C# projects. Validate on the actual kiosk browser and GPU, with desktop Chromium as the first target. [Godot Web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html) |
| Threads, HTTPS and isolation | Single-threaded Web export is available from Godot 4.3. A threaded build uses `SharedArrayBuffer` and requires a secure context plus cross-origin isolation, commonly `COOP: same-origin` and `COEP: require-corp`. Audit external assets and embedding before trying it. Test HTTPS and Socket.IO proxying on the LAN if the final deployment needs secure-context features. [Godot serving requirements](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html#serving-the-files) |
| Startup and frame budget | One Godot instance per display consumes CPU, GPU and memory. Measure cold and warm load, peak memory, p95 frame time and browser context loss at 1080 × 1920 and with three visible windows. Prefer one engine per physical panel and begin with simple shaders, meshes and limited post-processing. If needed, reduce internal resolution at the same aspect. Compress and version the export as a coherent set. [Godot export files](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html#serving-the-files) |
| Timing and bandwidth | Full snapshots scale with entity count × client count × update rate. Profile messages, snapshot size, parse time, server event-loop delay and cross-screen skew. Sample presentation at a common tick and test with network jitter, role changes, disconnects and background/resume. Browser fullscreen and audio usually need a startup gesture or kiosk policy. [Godot Web limitations](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html#limitations) |
| Seam mismatch | Check logical/physical aspect ratio, projection sign and units, shared pose, display order, bezel/angle geometry and color/brightness. Compare still grids and moving objects spanning both edges. Separate geometric seam error from snapshot skew using an on-screen tick label during testing. |
| Control and session integrity | The current server accepts commands from any connected socket and shallow-merges arbitrary settings. There is no role check, bounds validation, rate limit or persistent state. Restrict the pilot network and add these controls before exposing it beyond a trusted rig. Replace millisecond IDs and define reset/restart epochs before distributed animation or replay depends on entity identity. [Server handlers](server/index.js#L184) |

## 8. Phased implementation plan

| Phase | Work | Exit check |
| --- | --- | --- |
| **1. Prove the browser bridge** | Create a minimal GDScript project and pinned, single-threaded Web export. Add `/godot/` and the same-origin adapter. Display screen ID, dimensions, connection status and entity count before adding scene complexity. | A fresh load and reconnect consume current state. The same controller drives existing visualizers and the Godot page through settings, spawn and reset. |
| **2. Prove projection parity** | Add the camera and a lightweight aquarium reference scene. Implement the shared-pose and local-frustum math, plus fixed-aspect canvas sizing. Test one, three and five displays. | For a frozen reference grid, adjacent slices match the reference seam rays and align within one logical pixel in stitched captures. Verify occlusion, clipping, zoom, resize and left/right screen order. |
| **3. Synchronize a small game scene** | Define versioned full snapshots, server time, ticks and epochs. Replicate entity lifecycle, transforms and one looping animation. Add a shared presentation delay, interpolation buffer and reconnect behavior. | In visible windows, capture displayed ticks and motion across seams under normal and induced jitter. Check join-in-progress, spawn, despawn, restart, reset and a resumed window. Record skew and choose a rig-specific pass threshold from measurements. |
| **4. Validate the physical rig** | Assign launch URLs, set portrait orientation and fullscreen, and run on the actual display hosts. Record panel geometry, calibrate as needed and benchmark startup, frame time, bandwidth and frame skew. | Run a sustained session at target resolution with an agreed frame budget. Restore a restarted display to the proper screen, session and animation phase. Verify operation with the intended network and asset hosting. |
| **5. Extract the reusable framework** | Extract the rig config, transport bridge, buffered replica, camera projection and diagnostics from the sample scene. Document the public contract and add a second game scene using it. Evaluate headless Godot authority only if the second scene requires engine-side gameplay. | A second Godot scene uses the same rig layout and sync path with its own entities and animations. The original demo still runs on its existing URLs. |

## Verification of the current baseline

- `npm test` passed all four utility tests.
- A local Node smoke check launched the existing server with `SCREENS=5`, confirmed the page and JavaScript routes, and fetched generated config for a 5400 × 1920 world. Three Socket.IO clients used the server's bundled client over WebSocket. Two receivers saw the controller's zoom change and matching spawn and reset snapshots. This exercised HTTP and application events without measuring browser presentation.
- `npm run check-types` reported errors in the pre-existing ignored `coverage/` JavaScript. Using the same project options, a second check passed after filtering those generated files in memory. [TypeScript project config](jsconfig.json#L11)
