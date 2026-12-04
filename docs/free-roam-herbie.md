# Free Roam vehicle and perspective integration

This checklist tracks [INTA issue #132](https://github.com/Herbertofury/INTA/issues/132) and the Free Roam requirements of [issue #130](https://github.com/Herbertofury/INTA/issues/130). It covers the customer site. The mainland is the initial region, and Juniper Coast remains reachable from the world map.

## Source and reproducibility

- VW Type 1 by VertexStyle and MrX13415. The development archive is pinned to commit `d58489f4667c14415ad5d01ea0a3ea97c945c940`. The VW v28 packaged release is pinned to SHA-256 `5b0a3feaff6a0ab8379844cf52f6a6dae62c7d2c8d9680ad9ba5c2ccf3e1e78c`. The owner's original copies and permission for INTA use are recorded in #132. [Project source](https://github.com/MrX13415/beamng-bug-type1) · [Pinned release](https://github.com/MrX13415/beamng-bug-type1/releases/tag/v28) · [Original release thread](https://www.beamng.com/threads/1963-volkswagen-bug-feat-herbie-the-love-bug-dynamic-horsepowers.52497/)
- The [source matrix](free-roam-herbie-source.json) records 649 files, including 556 packaged files and 28 original configurations. It records release and development hashes, named meshes and materials, JBeam sections, configuration parts, interaction names, Lua dependencies, and conversion evidence. A file marked adapted can still contain behavior that remains open.
- The pinned release contains original static and mechanical audio. Its radio station definitions also reference desktop-only BeamNG events and music banks. Those files and the matching runtime exports were absent from the release and development archives. The browser build uses the original radio static, horns, wiper, window, fuel cap, and glovebox recordings. Local audio import stores files on the current device.
- Free Roam uses the existing [pinned Folio world](https://github.com/brunosimon/folio-2025/tree/70764a94756cc4de564e493c8ba46c4b5fe03ed1), Three.js renderer, and Rapier simulation. The first walking implementation uses the [Rapier kinematic character controller](https://rapier.rs/docs/user_guides/javascript/character_controller/).

Use the existing `outputs/flagship-upstream` workspace. The commands below take the owner's local release as input. Blender 4.3 imports the original COLLADA files and resolves the default JBeam part slots as well as the parts explicitly selected in the .pc. The [gltfpack 1.3 release](https://github.com/zeux/meshoptimizer/releases/tag/v1.3) packs each master with Meshopt and KTX2, preserving named parts and texture dimensions. On selection, the browser fetches the model in checksummed chunks of up to 16 MiB. The feature remains opt-in while #132 is open.

```powershell
$release = 'C:/Users/Owner/Downloads/Herbie/bug-VW-type1 Github.zip'
$localRuntime = 'outputs/flagship-upstream/herbie-runtime'
$blender = 'C:/Program Files/Blender Foundation/Blender 4.3/blender.exe'
& $blender --background --factory-startup --threads 2 --python-exit-code 1 --python scripts/convert-herbie.py -- $release $localRuntime
if ($LASTEXITCODE) { throw 'Could not convert 1969 Herbie.' }
$packTool = Get-ChildItem outputs/flagship-upstream/gltfpack-v1.3 -Recurse -Filter gltfpack.exe | Select-Object -First 1
python scripts/package-herbie.py $packTool.FullName $release $localRuntime
if ($LASTEXITCODE) { throw 'Could not package 1969 Herbie.' }
$editions = @('bug_hrb_1977', 'bug_hrb_1980_rusty', 'bug_hrb_1997', 'bug_hrb_2005')
$matrixArgs = @('--conversion', "$localRuntime/manifest.json", '--web', "$localRuntime/web-manifest.json")
foreach ($edition in $editions) {
    $editionPath = "$localRuntime/variants/$edition"
    & $blender --background --factory-startup --threads 2 --python-exit-code 1 --python scripts/convert-herbie.py -- $release $editionPath --configuration $edition
    if ($LASTEXITCODE) { throw "Could not convert $edition." }
    python scripts/package-herbie.py $packTool.FullName $release $editionPath
    if ($LASTEXITCODE) { throw "Could not package $edition." }
    $matrixArgs += @('--conversion', "$editionPath/manifest.json", '--web', "$editionPath/web-manifest.json")
}
python scripts/inspect-herbie-source.py outputs/flagship-upstream/beamng-bug-type1-d58489f.zip $release docs/free-roam-herbie-source.json @matrixArgs
$env:INTA_FREE_ROAM_HERBIE = '1'
$env:INTA_FREE_ROAM_HERBIE_VARIANTS = $editions -join ','
$env:RAYON_NUM_THREADS = '2'
npm run build:free-roam
npm run dev -- --host 127.0.0.1 --port 4211
```

The converter normalizes UV channel names to share identical materials across meshes, preserving each mesh's original texture coordinates. If the built-in glTF exporter fails on another vehicle, `--gltf-blender <path-to-blender>` can export from a temporary packed scene in a separate Blender process.

Use **Drive Herbie** to load the model. The **Herbie edition** selector appears in the world menu’s Options tab when the build includes additional editions. Change cameras with the camera button or C, or pick any view in Options. Free Roam remembers the last driving view. G exits and re-enters near the car. Hold the right stick button to exit or re-enter on a gamepad. U operates the ragtop, L changes the headlights, and the bracket keys select the indicators. Most controls also respond directly in the cockpit. In editions with the original radio, click the volume knob for power, the tuning knob to tune up, or Shift-click to tune down. Physical presets use click to recall and Shift-click to save. The accessible **Radio** panel also takes local tracks and compatible direct HTTPS streams.

Drag the dashboard knobs to tune or change the volume. Scrolling over a knob in the cockpit also adjusts it. On the 2005 edition, click the individual headlight lids or hold Shift while pressing the corresponding bracket key. Run `node scripts/test-herbie-browser.mjs` against the local preview with Playwright available. Set `INTA_PLAYWRIGHT_MODULE` to reuse an installed Playwright entry point in the shared cache. To include the live Radio Paradise test, set `INTA_HERBIE_TEST_INTERNET_RADIO=1`. The script writes screenshots and logs to the existing `outputs/flagship-execution` directory.

## Implementation checklist

- [ ] **A01–A02**. The two upstream snapshots and all file-level comparisons are recorded. Complete the dependency inventory for external engine, FMOD, and station assets as they become available, and reconcile each source behavior with actual runtime tests.
- [ ] **A03–A04**. Repeatable COLLADA, texture, JBeam and configuration conversion, packed runtime models and exact Ogg extraction work. The loader defers downloads until selection and releases the previous model when changing editions. A complete modular vehicle registry, 28-model validation, inter-edition GPU asset sharing, animation ingestion, and Lua runtime comparison remain open.
- [ ] **B01–B02**. The 1969 configuration selects original exterior, interior, dashboard, mechanical meshes, and livery. Rapier uses Herbie's original wheel centers and tire radius with rear drive. The source torque curves supply the trust multiplier, with a rolling RPM estimate from the original first gear and final drive. Complete JBeam weight distribution, automatic shifting, torque converter, deformable suspension, and damage require further work.
- [ ] **B03–B05**. Direct controls target the door, compartment, glovebox, wiper, fuel cap, window, and vent meshes. The drivetrain responds to the ignition key. Steering, the speedometer, pedals, and shifter animate. Five original odometer drums display accumulated mileage across sessions. The driver and interior mirrors render the live world. Headlights, indicators, and brake lights use the original glow-map textures. The 2005 edition’s retired tire and headlight IDs map to the matching current Goodyear and animated lid parts from the release. The ragtop animates its original mesh panels along an adapted rail path and plays the original motor sound. Exact latch mechanics, remaining cockpit actions, remaining mechanical sounds, and the BeamNG engine audio remain open.
- [ ] **B06–B08**. The first personality adapter has Classic and Herbie modes, the source clean-driving cadence and torque curves, the original enthusiasm threshold and front suspension pulse timing, and an on-foot call with a 10 Hz heading check on the live car. Paintworks saves each edition’s paint and glow choices. The BeamNG follower's pathfinding, damage-based trust events, anger, backfires, water abilities, regeneration, the other 23 Beetle configurations, and full feature parity remain open.
- [ ] **C01–C03**. The radio covers physical tuning and presets, an accessible panel, original static, local audio, named HTTPS streams, saved station files and preferences, spatial attenuation, ignition, and cabin filtering based on doors, windows, and the ragtop. Full upstream radio behavior, original default station audio, stream metadata, and uninterrupted cross-region playback remain open.
- [ ] **D01–D04**. The top-down, chase, driver, hood, bumper, cinematic, inspection, free, photo, and first-person walking modes use the same world and renderer. The cockpit uses the original driver's coordinates. The camera menu supports field of view and look sensitivity, and photo mode exports the rendered view. On foot, the Rapier capsule supports walking, running, crouching, jumping, stairs, swimming in deeper water, and optional pointer lock. Full control remapping, additional cabin and world interactions, and natural access to interiors remain open.
- [ ] **D05–D06**. Ground-level testing begins at mainland arrival and Juniper's opened Social Quay. The complete region-by-region art pass and the drive, exit, visit, recall, re-enter, and resume journey remain open.
- [ ] **E01–E04**. The compressed 1969 model is loaded on selection. Complete GPU and memory profiling, composed material verification, author-quality visual parity, active model/audio lifecycle, physical-device testing, and full automated coverage are required.
- [ ] **F01–F02**. Mod Workshop and the integrated map and vehicle editor remain open.

## Verification

On December 4, 2026, 196 customer tests passed. Edge WebGPU playthroughs on the development PC verified keyboard and emulated 390 px touch controls, all five movie editions, the 2005 tires and independently operated lids, the odometer, original dashboard controls, local audio import, and a live HTTPS radio station. The mainland-to-Juniper round trip retained the selected Herbie, saved paint and mileage. Social Quay passed daytime and nighttime drive-throughs. Home, How we help, Our Story and Arcade made zero Free Roam asset requests during the navigation smoke test.

With WebGPU disabled, Edge rendered both mirrors in the 1969 cockpit and preserved its driving session and camera through fullscreen entry and exit.

In the local Edge measurements, p95 frame intervals were 7.1 ms for the original car top-down, 20.9 ms for Herbie top-down and 27.8 ms in Herbie’s cockpit. The cockpit needs further work to sustain the 60 FPS target. The phone-width run used the desktop machine's GPU. All 1,015 Free Roam files in the prepared site build match the runtime manifest. Screenshots and browser logs are under `outputs/flagship-execution`.

The GitHub branch carries the code and checksummed source inventory. Local builds enable Herbie explicitly until the remaining milestones and release gates are satisfied.

The follow-up material pass preserved the original Goodyear tire geometry and added the supplied color, roughness, normal and occlusion maps where declared. Each axle uses its own JBeam radius across the five playable editions. Paintworks boost color now reaches both the original taillight glass and the boost trail. The trail clears across large position changes so recovery and travel cannot draw a streak across the map.

The walking camera now applies mouse look immediately and smooths only eye height. Keyboard exit can enter pointer lock in the same gesture, and the character checks both sides of the car for enough space to stand. Rapier handles the existing step and slope behavior alongside a short grace period and jump buffer. Desktop Edge verified pointer lock, aim, movement and return to the vehicle. The touch run used an emulated 390 px viewport. Mirror rendering now skips off-screen mirrors. One follow-up desktop run measured a 20.9 ms p95 frame interval in the cockpit at the same quality setting. That run used the development PC and leaves the real-device performance gate open.

Full desktop and emulated touch playthroughs passed with both WebGPU and forced WebGL. The desktop runs exercised all five editions, the Paintworks boost color on both lamps and trails, boost trail recovery after a position jump, and travel between the mainland and Juniper Coast. The forced-WebGL cockpit measured a 27.7 ms p95 frame interval on the same development PC. [Issue #132](https://github.com/Herbertofury/INTA/issues/132)

The earlier boost check verified color and activation. The source lamp nodes both have their origin at the center of the car. The corrected integration raycasts onto each actual red rear lens and sizes the trail to the lens. Folio now samples both emitters after Herbie's current-frame transform. The browser test compares the visible trails' world positions with their emitters during acceleration, checks the spacing of the two lenses, and verifies the original car's factory attachment points after switching back.
