# Galaxy Defenders implementation report

## Flight and combat

Galaxy Defenders runs at `/defenders/?screen=N`. Each display uses the same pitched perspective camera and the existing off-axis frustum calculation. The authoritative flight volume extends horizontally with the rig and has a 14-unit vertical span. Pilots can fly up, down, sideways, forward, and backward. Drones enter through all six faces of the volume and steer toward a living pilot. Asteroids have 3D collision volumes and block both flight and gunfire. A projectile tests the swept segment from its last position to its next position and resolves the first sphere contact in three dimensions. [Simulation](../server/defenders/simulation.js) · [Rig camera](../godot/rig_camera.gd) · [Arena renderer](../godot/defenders/arena.gd)

One or two pilots share the match. Health, hits, shots, personal score, team score, wave and survival time come from the server. Waves add drones and later introduce tougher variants. The lowest occupied pilot number can start, pause, resume, or restart. A valid reconnect token restores the controller's seat for 15 seconds. With no controlling players connected, a running match pauses. [Socket.IO namespace](../server/defenders/namespace.js) · [Controls and setup](../README.md#galaxy-defenders)

Godot renders low-poly spacecraft, asteroids, gateposts, a station floor, and a fixed star field. Animated engine trails respond to boosting, and hit and destruction events drive timed 3D particle bursts and synthesized audio. Pulse and trail timing derive from the interpolated game clock. The Web build uses the Compatibility renderer, an unshadowed directional light, and ambient fill. Sound is opt-in per display.

## Distributed presentation

~~~mermaid
flowchart LR
    Pilot["Desktop or touch pilot"] -->|"Flight intent"| Sim["Node authority<br/>30 Hz simulation"]
    Sim -->|"30 Hz display snapshots"| Network["Socket.IO<br/>Defenders namespace"]
    Network --> D1["Display 1"]
    Network --> D2["Display 2"]
    Network --> DN["Display N"]
    subgraph PerDisplay["Each display"]
        Clock["Clock probes and bounded buffer"] --> Frame["Shared presentation time"]
        Frame --> Scene["Godot replica and local Camera3D frustum"]
    end
    D1 --> Clock
    D2 --> Clock
    DN --> Clock
~~~

Every snapshot carries a process session ID, round epoch, authoritative tick, and monotonic server timestamp. The browser estimates the server offset from round-trip clock probes, favors the lowest RTT of its last 12 probes, and slews corrections. Displays target the estimated server time minus 220 ms. The 48-entry buffer sorts late arrivals, ignores duplicates and old epochs, interpolates across short gaps, and holds position across gaps longer than 350 ms. A disconnect starts a fresh clock and buffer, while a round change expires old actors and particle events. This keeps visual motion and hit effects on the same timeline without running gameplay physics on the displays. [Reusable timeline](../public/common/snapshot-timeline.js) · [Browser bridge](../public/common/timed-display.js) · [Defenders interpolation](../public/defenders/presentation.js)

Displays receive up to one snapshot per 30 Hz simulation tick. Controllers continue to receive 15 Hz status updates. Godot batches projectiles and spark effects by material, using the same authoritative poses and particle trajectories with fewer scene nodes and draw submissions. [Snapshot delivery](../server/defenders/namespace.js) · [Godot mesh batches](../godot/defenders/mesh_batch.gd)

The Godot aquarium also uses the buffered timeline. Its existing Socket.IO updates gained additive timing fields. The Canvas 2D viewer, Three.js viewer, and aquarium controller retain their standard routes and event payload fields. A small Godot boot scene selects the correct mode from the browser bridge, so both modes share one single-threaded Web export. [Aquarium adapter](../public/godot/bridge.js) · [Web startup](../godot/boot.gd) · [Export preset](../godot/export_presets.cfg)

## Verification methodology

- All 30 tests in `npm test` passed. They cover 3D movement and boosting, altitude misses, pitched shots, asteroid cover, wave progression, damage, pause, defeat, reset, clock correction, late and missing samples, and bounded history. The native Camera3D test passed all nine tiles across one, three and five screens and checked the shared seam for three points at different heights and depths.
- The browser harness starts the actual Express server and opens the exported Godot viewer in separate Chromium windows. It drives the public keyboard, mouse and controller surfaces, reads back scored hits and match state, and saves gameplay captures.
- Each multi-display run delays incoming snapshots independently by 12–168 ms and periodically drops packets. Some arrivals overtake earlier packets. The clock probes use the underlying localhost connection. Controller inputs stay on that connection.
- For skew, the harness samples common local wall-clock instants 33 ms apart and compares the server presentation times submitted to Godot in the most recent frame from each display. For seam offsets it compares the adjacent cameras' projected actor centers, including temporal skew, in backing pixels. These software measurements describe engine frame submission. They do not measure monitor scanout or optical presentation.

## Phase 2 browser results

The full-resolution run used Chrome 158 with ANGLE D3D11 on an Intel Iris Xe GPU. Each engine rendered at 1080 × 1920 while the test windows fit the canvases to 270 × 480. The one-screen run used a single pilot. The multi-screen runs used two pilots and independent incoming snapshot delays and loss. The three-screen run also reclaimed a disconnected pilot's seat and rejoined a disconnected display. The runs verified flight controls, scored drone hits, pause, and reset. The one-screen run also lost all health and deployed a new round.

| Displays | Sequential startup | Frame interval p95 | Median / p95 presentation skew | Pilot / drone / shot crossings observed |
| --- | ---: | ---: | ---: | ---: |
| 1 | 21.1 s | 17.0 ms | Single display | — |
| 3 | 9.7 s | 33.4 ms | 29.3 / 170.7 ms | 1 / 3 / 33 |
| 5 | 23.1 s | 50.0 ms | 66.7 / 157.7 ms | 1 / 5 / 33 |

| Displays | Pilot seam offset p95 | Drone seam offset p95 | Shot seam offset p95 |
| --- | ---: | ---: | ---: |
| 3 | 16.4 px | 6.3 px | 78.9 px |
| 5 | 23.0 px | 9.3 px | 107.2 px |

Fast projectiles made presentation lag most visible. Averages would hide these offsets. The test measures concurrent browser windows on one machine with diagnostic sampling enabled. It does not establish the performance of one accelerated browser per physical display.

At `scale=0.5`, the five-window rerun used 540 × 960 backing canvases. Frame interval p95 was **17.0 ms** and presentation skew was **23.6 ms median / 98.8 ms p95**. In this run the harness transferred new diagnostic samples only. Both reduced rendering cost and lower test overhead can affect the difference from the full-resolution run.

The desktop test exercised the game canvas with actual Chromium input events. It verified pointer lock, mouse pitch and firing, keyboard flight, boost, Ctrl descent, and Escape pause. A mobile-sized Chromium window passed touch-event checks for movement, ascent, and simultaneous pitch and fire. The rebuilt aquarium passed its live control regression, and its frozen, adjacent-screen projection test matched the Three.js reference. Captures and browser-profile output are under the directory selected by `GODOT_TEST_OUTPUT`.

## Remaining limits

The prototype uses one in-memory match per Node process, a flat calibrated-by-layout display row, and one shared tilted camera. Screen ordering and optical alignment on a physically angled or bezel-spaced rig still need measurement. The browser applies incoming motion and effects on its rendering schedule, so slow renderers and gaps larger than the buffer can leave a temporary visible delay at a seam. More presentation delay can absorb some network variance at the cost of slower control feedback. Pilot input expires server-side if packets stop arriving.

## Seam optimization results

Fresh before-and-after runs used the same three- and five-screen gameplay tests, independent delay, jitter and loss profiles, 1080 × 1920 backing canvases, and hardware-accelerated Chrome 158 on Intel Iris Xe. The before run used 15 Hz display snapshots and individual projectile and spark nodes. The after run used 30 Hz display snapshots and batched instances. Both used the 220 ms presentation delay. The changes are confined to snapshot delivery and presentation.

| Displays | Median skew before → after | p95 skew before → after | Median projectile offset before → after | p95 projectile offset before → after |
| --- | ---: | ---: | ---: | ---: |
| 3 | 34.70 → 15.73 ms | 178.06 → 68.20 ms | 14.08 → 8.91 px | 75.24 → 23.62 px |
| 5 | 56.87 → 31.65 ms | 154.91 → 88.55 ms | 18.92 → 10.86 px | 100.39 → 40.08 px |

The three-screen comparison used 243 before and 160 after wall-clock samples. The five-screen comparison used 196 and 175. Offsets are adjacent projected projectile centers in backing pixels at the same wall-clock instant. They capture browser presentation differences. The five-screen run still saw visible projectile offsets under stress. A physical rig trial is needed to measure monitor presentation directly.

Browser frame interval p95 was about 34 ms in both layouts and both runs. Sequential startup took 19.3 → 35.3 s for three displays and 43.6 → 58.9 s for five in this pair of runs. The denser snapshot stream sends up to twice as many display packets during play. The test does not isolate a cause for the startup difference.

Both jitter scenarios passed their gameplay checks, including the three-screen reconnect, and the captured histories contained seam crossings by pilots, drones, and projectiles. The 30 JavaScript tests, native camera projection checks, type checking, and lint on the changed JavaScript passed.

To verify the optimized build on Windows, build the Web export and point `CHROME_BIN` at your Chrome executable. Run the same two scenarios in sequence for comparable local measurements. [Build and test setup](../README.md#galaxy-defenders)

```powershell
$env:GODOT_TEST_GPU = 'hardware'
$env:GODOT_TEST_SCALE = '1'
node scripts/test-godot-browser.mjs defenders 3
node scripts/test-godot-browser.mjs defenders 5
```
