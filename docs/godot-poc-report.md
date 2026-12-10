# Godot aquarium PoC implementation report

## Delivered

The route `/godot/?screen=N` loads a Godot 4.7.2 Compatibility project in WebAssembly through Express's existing static middleware. The viewer runs one canvas per browser window. It imports the server-generated rig dimensions, validates the screen ID, and uses `Camera3D.set_frustum()` to crop one shared camera pose to that display. The canvas maintains the panel aspect when the window is resized. [Web entry point](../public/godot/index.html) · [Rig validation](../public/godot/rig-config.js) · [Godot camera](../godot/rig_camera.gd)

Node remains the simulation authority. The shell opens the same-origin Socket.IO connection and holds one unconsumed snapshot. Godot's readiness call returns the rig config, and GDScript then pulls the newest snapshot once per engine frame. Disconnect clears pending state and leaves the previous image visible under a status message. Reconnect consumes the current server snapshot. No application dependencies or server handlers were added. [Boot and adapter](../public/godot/main.js) · [Mailbox](../public/godot/bridge.js) · [Godot bridge](../godot/snapshot_bridge.gd)

The Godot scene derives object position, radius and color from the server and reconciles entities by ID. The scene includes the box faces, outline, square reference grid and moving spheres. The camera uses the shared X/Y sway and applies zoom before orienting toward the origin. The two renderers use their own materials and antialiasing. The Godot scene omits the Three.js fog effect. [Scene](../godot/aquarium.gd) · [Three.js reference](../public/3d/scene.js)

The build script pins the engine version and the Web export preset disables threads and extensions. Build products live in the ignored `public/godot/build/` directory. The README covers template installation, builds, and testing. [Export preset](../godot/export_presets.cfg) · [Build script](../scripts/build-godot.mjs) · [README](../README.md#godot-web-aquarium)

## Development environment

- Windows, Node.js 24.22.1, local Godot `4.7.2.stable.official.ed1daf0bf` and Chrome `158.0.8127.109`.
- The local Godot editor was present without matching export templates. The official release archive was downloaded with network permission and checked against the published SHA-256. Only `web_nothreads_release.zip` was installed into an ignored workspace-local portable editor directory. The Windows console wrapper returned `CreateProcess failed, error 193` in this setup. Running the main executable through Node worked.
- The release build produced `aquarium.wasm` (39,514,754 bytes) and the game pack. Godot printed a `user://` directory error from the editor profiler under restricted filesystem permissions. Export still completed. The native projection test ran with a workspace log path.
- Chrome needed a permitted local run outside the managed shell to open its debugging port. The browser comparison used the exact Three.js r160 module cached locally from the existing CDN URL. The test bypasses the CDN request only when `THREE_MODULE` is set. [Godot release](https://github.com/godotengine/godot-builds/releases/tag/4.7.2-stable) · [Browser test](../scripts/test-godot-browser.mjs)

## Automated verification

- **JavaScript.** `npm test` passed all 21 tests, including the four existing utility cases. Added cases cover rig counts, invalid screen IDs, inconsistent dimensions, readiness, latest-only buffering and reconnect.
- **Godot.** The headless projection test passed all nine tiles across one, three and five screens. It checked frustum bounds, adjacent edges, the portrait aspect and the camera pose. It also confirmed that the aquarium scene has the bridge script attached. [Projection tests](../godot/tests/test_projection.gd)
- **Repository checks.** `npm run check-types` and targeted ESLint for newly added JavaScript passed. Repository-wide ESLint still reported Prettier line-ending errors in pre-existing CRLF files. Generated Godot files and coverage are excluded from lint and type-check scanning.

### Live browser checks

The test runs the real Express server and actual Godot Web export. It uses no fixture transport for the live checks. Each display starts with one entity, receives a new entity and zoom value from the existing controller, and returns to one entity after reset. It verifies a 1080 × 1920 backing canvas and a 180 × 320 fitted canvas in a 500 × 320 browser viewport.

On the three-screen rig, the test closed one browser's WebSocket while offline, reset the simulation from the controller, then restored networking. The returning display applied the current one-entity snapshot. Offline emulation alone left the established WebSocket open on this Chrome version.

In a separate color check using the one-screen rig, the existing controller set the ball to red and reset the simulation. Screenshots contained red sphere pixels in Godot, Canvas 2D and Three.js. The captures are under `.local-godot/browser/controller-color-*.png`.

### Frozen projection and seam crossing

The browser test supplies identical fixtures to the Godot and Three.js pages for panels 1 and 2 of a three-screen rig. It freezes the camera and moves a green sphere through three sampled positions. Both renderers showed it on panel 1 only, on both panels at the seam, and then on panel 2 only. All three positions passed the screenshot comparison. The live Socket.IO checks above exercise the server separately.

At the seam, the `270 × 480` screenshots showed the Godot sphere reaching column 269 on panel 1 and column 0 on panel 2. The Godot and Three.js sphere centroids differed by at most 0.030 CSS pixels on either axis in that frame. The match evaluates this fixture at the captured resolution. An earlier run detected a 1 px border on each Godot viewport from the browser focus outline. The final canvas CSS removes that outline from the render surface. [Canvas styles](../public/godot/screen.css) · [Browser comparison](../scripts/test-godot-browser.mjs)

### Browser rendering performance

Chrome used SwiftShader software rendering. Browser `requestAnimationFrame` deltas were sampled on one Godot display for approximately 2.2 seconds with the other windows open. These are browser frame intervals under the test workload. The sequential ready time covers every window in the rig and includes initialization and the first applied snapshot.

| Displays | Sequential ready time | Frame intervals sampled | p95 interval |
| --- | ---: | ---: | ---: |
| 1 | 3.4 s | 11 | 233 ms |
| 3 | 54.1 s | 7 | 400 ms |
| 5 | 183.2 s | 2 | 1433 ms |

Chrome reported WebGL readback stall warnings. The completed live and final projection checks showed no Godot script exceptions or WebGL context loss. The five-screen sample was especially sparse. These observations describe the software-rendered test host. An accelerated kiosk deployment needs a separate hardware benchmark.

## Limits and remaining work

The single-threaded local Web output is intended for a flat row of equal portrait panels. It has no physical bezel or angle calibration. The next physical run should verify display ordering, actual geometry, kiosk behavior, GPU memory and startup on each host. For a LAN deployment, route the app and Socket.IO through one HTTPS origin. Godot 4.7.2's loader checks for a secure context even with threads off.

The viewer presents the newest authoritative snapshot available to each browser. Independent refresh schedules, network jitter and dropped intermediate snapshots can produce temporal seam differences. The existing protocol carries no shared presentation tick or clock. Measure physical presentation skew before adding a shared clock, interpolation buffer and synchronized animation.
