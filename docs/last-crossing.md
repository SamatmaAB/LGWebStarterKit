# The Last Crossing

The Last Crossing replaces the space-game mode with a single playable swordsman. One authored 2.5D route leads from the lookout to the courtyard, shrine, bridge, and captain's gate. The rules run on Node. The browser export uses the existing Godot boot scene, clock synchronization, snapshot buffer, and per-panel Camera3D projection.

## Combat and route

Light and heavy strikes resolve at different moments and consume stamina. The shield guard can deflect frontal light strikes. A heavy attack opens a counterattack window. Blocking is useful when facing an attacker, and dodging can carry the swordsman through a swing. The captain alternates a wide sweep with a faster attack at low health. Telegraphed windups, hit sparks, guard sounds, and body poses use the presented server tick.

The courtyard gate opens after both guards fall. The shrine restores health, grants one flask, and serves as the retry checkpoint. The final gate unlocks after the captain falls. The run ends when the player crosses it. Checkpoint and run data live in memory on the server.

## Display and controller

The same authoritative camera follows the swordsman on every tile. Display clients use a 150 ms presentation delay and receive snapshots at up to 30 Hz. The separate browser controller receives 15 Hz status updates. The server reserves the control seat for 15 seconds after a disconnect and pauses the active attempt until it is resumed. The original aquarium and its controller still have their own routes. [Setup and controls](../README.md#the-last-crossing)

## Art and audio

Stonework, banners, shrubs, lamps, gates, character parts, and combat cues are built in Godot with low-poly meshes. The scene batches static stone surfaces and sparks, uses two directional lights, and plays synthesized ambience and combat effects on the display whose sound is enabled.

The original [gorge backdrop](../godot/crossing/gorge.png) was made with built-in ImageGen and imported into the game as a distant world-space plane so adjoining tiles see the same landscape.

<details>
<summary>Backdrop prompt</summary>

Wide cinematic landscape painting to be used as an unlabelled in-game sky and scenery plane behind a 2.5D sword RPG, original stylized painterly fantasy art with grounded proportions. A sweeping layered mountain gorge inspired by Himalayan foothills, dark slate distant ridges dissolving into deep turquoise fog, a delicate distant waterfall at far right, gentle golden late afternoon sunlight on pale peach clouds, dark teal forest below, gentle atmospheric perspective. Horizon arranged around 45 percent height so the lower half can sit behind the rendered fortress walkway. Details subdued to preserve legibility of foreground gameplay. Landscape aspect as wide as possible. Environment only, no architecture or bridges (foreground fortress will be modeled separately), no characters, no typography, no borders, no UI.

</details>

## Verification

- The Godot 4.7.2 Web export built successfully. All 29 JavaScript tests passed, along with type checking, lint on the new modules, and nine native Camera3D projection cases.
- On hardware-accelerated Chrome with Intel Iris Xe, browser playthroughs reached the victory screen on one, three, and five displays at `scale=0.5`. The walkthrough defeated both courtyard guards, activated the shrine, defeated the captain, and crossed the opened gate. It also paused and resumed the game.
- The multi-display runs injected independent snapshot delay and packet loss. The paused swordsman's projection agreed across adjacent tiles within 0.001 tile units. Live debug timestamp spot checks included Windows and browser scheduling delays, with occasional large offsets in the five-window run. Physical display timing still needs a rig trial.
- The separate controller passed emulated touch checks for movement, a sword slash, and pause. Audio effects are implemented in the Web export. A physical listening and mobile-device playtest remains open.
- The existing aquarium controller passed its live browser regression, updating the Godot, Canvas 2D, and Three.js views.
