# Cannonball Express — Extreme Launches

A single-player, browser-based 3D stunt game. Launch a gyroscopic capsule across a canyon, steer through suspended rings and catch the next machine. Race up to seven computer pilots or design a route of your own.

## First run

The game opens on the launch deck in Canyon Express with the Scout equipped. Press **Space** to start the Grand Prix. The initial aim takes you through the gold rings. The cyan marker shows the next receiver. The clock keeps running after you dock, so fire again when the launcher is ready.

Use **T** to realign after experimenting. The dots predict free flight up to first contact. Changing wind, steering, boosts, moving obstacles and pickups can move the landing point. A light tap on the brake is usually enough to correct a small overshoot. **R** restores the last station in multi-launch events and ends single-launch attempts.

Use **Menu → Events → Free play** to access all worlds, launchers, events and parts immediately. Otherwise, earn XP for linking launches, scoring tricks and completing events. **Auto-chain launches** uses the receiving channel to relaunch a moving capsule automatically. Short or slow approaches may still require the cradle to settle.

## Controls

| Input | On the launch deck | In motion |
| --- | --- | --- |
| W / S | Elevation | Pitch or drive forward / reverse |
| A / D | Heading | Steer |
| ↑ / ↓ or wheel | Power | Zoom in Orbit view with the wheel |
| Q / E | Initial spin | Roll |
| Space | Fire | Fire again after docking |
| Shift | | Correction boost |
| Ctrl | | Air or ground brake |
| F | Extend or retract airfoils | Glide or float |
| T | Align to next receiver | |
| R | Reset aim before starting | Recover or end a single attempt |
| C / M | Cycle cameras / course map | Same |
| H / V | Telemetry / replay | Same |
| Esc | Menu | Pause and open menu |

Drag to aim, right-drag to orbit. Rebind keys under **Controls**. A standard gamepad uses the left stick for steering, right stick for roll and power, A to fire, B to recover, X for airfoils, Y for cameras, triggers to brake and boost, and Start to pause.

## Events

| Event | Goal |
| --- | --- |
| Cannonball Grand Prix | Race to the fifth receiver. Try lower angles for a faster flight. |
| Maximum Distance | Get as far as possible from one launch. |
| Precision Landing | Land gently and upright near the moving target. |
| Bounce Chain | Keep the chain alive with bounces and transfers. |
| Capsule Golf | Reach the last cup in the fewest launches. Shoot again from rest. Water and out-of-bounds shots cost a penalty. |
| Cannonball Bowling | Strike the rack and let the pins collide. Change the world seed for another arrangement. |
| Aerial Ring Rush | Score through five gold hoops per leg. Look for alternate blue boost gates. |
| Destruction Express | Smash through stacked glass, wood and metal cargo. |
| Escape Velocity | Climb the rising chain of elevated launchers. |
| Water Skip Championship | Try the Skipper, near-horizontal aim and high power. |
| Endless Adventure | Keep linking generated stations. End a run from the overview to bank the result. |
| Creative Sandbox | Choose your own machines and test course edits. |

**Settings** includes Relaxed, Arcade, Realistic and Extreme Sandbox physics. Extreme exposes gravity, launch work and wind multipliers. Changes to the course, vehicle or physics take effect when starting or restarting an event. You can cancel an edit by resuming the current run.

**Course editor** uses a top-down map. Click to place objects from left to right. Heights are relative to the terrain except for pool levels. Place receivers close enough for your chosen hardware to reach. Save a named layout, then use **Test in sandbox**. Custom courses can intentionally be impossible.

**Replay** keeps a rolling buffer of up to 4,800 simulation samples. Step through frames, jump to highlights, change angles, drag to orbit or toggle the trajectory. Export a HUD-free PNG or a silent VP8 WebM on browsers with a compatible WebCodecs encoder. Recording renders at 24 frames per second of output. Encoding can take longer than playback.

## Hosting and storage

The site is ready to serve from the root of the main branch. For GitHub Pages use **Settings → Pages → Deploy from a branch → main → / (root)**. The owner controls publication. No build step, server-side program, remote API or package installation is required to play. Serve the files together over HTTP or HTTPS, since the game imports ES modules.

Progress, settings, records, capsule designs and courses use IndexedDB. The most recent replay uses the origin-private file system when available with IndexedDB as fallback. Data stays in the browser profile and can be lost if site storage is cleared. Private browsing or blocked storage may prevent saving.

## Performance and scope

Start with **Medium** and adaptive resolution. For slower machines, use **Low**, reduce view distance and select fewer pilots. WebGL 2 draws the game. When available, WebGPU runs a separate worker to compute long-range terrain shading with shadows enabled above Low. The normal WebGL lighting path works independently.

The worlds, machine meshes, surface maps, lighting probe and Web Audio sounds are generated locally. Physics uses fixed timesteps, speed-dependent substeps, contact impulses and simplified collision shapes. Hydrodynamics, shadows, reflections and structural damage are approximations. Vegetation, loose stones and fine architectural details are scenery. Replays reconstruct recorded movement and selected world states and may differ in transient effects. Competition and records are local.

## Developer checks and dependencies

The optional simulation checks run with `node tests/flight.mjs` on Node 22.7 or later. They exercise the trajectory solver, mass and drag, high-speed collision, guided routes across 14 worlds, 12 event types, automatic transfer, AI competitors, replay samples and custom objects. The browser never loads the test file.

The bundled Three.js r180 modules use the [MIT license](vendor/THREE-LICENSE.txt). Barlow and Barlow Condensed use the [SIL Open Font License](vendor/BARLOW-LICENSE.txt).
