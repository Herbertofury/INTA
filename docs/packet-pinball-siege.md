# Packet Pinball and Signal Siege

Signal Siege is an original pinball combat mode on the existing INTA table. Classic keeps its own session, three-ball rules and records. The shared table now uses bounded physics substeps to resolve collisions at high speed. Signal Siege adds aimed fire, recoil and ramming, an integrity meter, five combat waves, four upgrade drafts and a carrier that changes its attack at low health. The Arcade sends companion reactions for table events, wave clears and the outcome. It saves records for each mode independently.

Use Space to launch, the flippers to control the ball and the pointer to aim and fire. X and the touch Fire button aim automatically. The game pauses during upgrade selection and while the tab is hidden. Sound is opt-in. On-screen controls cover keyboard, pointer and touch gameplay.

Daily Relay gives everyone the same starting seed until midnight UTC. Paused runs keep their original date. Starting a new run uses the current date. Each day's best is local to the browser, with up to 14 dates retained separately from Classic and Signal Siege.

Endless Relay keeps the same cabinet and weapons through successive waves. Enemy groups grow and arrive sooner. Every fifth wave fields a carrier with an upgraded hull and a faster firing cycle. At the end of its upgrade pool, the relay can still be repaired between waves. Best score and furthest wave are saved separately in the browser.

A standard-mapped controller can operate the flippers with its shoulders or triggers, charge and launch with the bottom face button, and nudge and fire with the right and left face buttons. The right stick aims. Start pauses, and the D-pad and bottom face button select upgrades. Controller menus only listen while pinball has focus. Fullscreen uses the browser API when available and an in-page expanded cabinet otherwise. Both display modes keep the in-progress game. [W3C Gamepad mapping](https://www.w3.org/TR/gamepad/#remapping), [WHATWG Fullscreen API](https://fullscreen.spec.whatwg.org/)

## Redesigned playfield

The four modes share one set of rail, gate, sling and flipper dimensions. The lower deck has open inlanes that feed the flippers, separate outlanes that run to the return trough, and a center drain wide enough for the ball to pass between the lowered flippers. Slings fire on physical contact, with an independent cooldown on each side. The shooter lane has a return gate and cannot fire combat weapons before the ball exits. A drain feeds the current or replacement ball back to the shooter in 0.72 seconds. The launch control then becomes available again. Press and release Space, use the Launch button, or hold and release the on-table plunger. F toggles fullscreen with the playfield focused.

Combat aiming fires at live targets, and a draft choice arms an eight-second ball save for the start of the next wave. Manual aim keeps its directional recoil.

## Verification and remaining scope

- [x] Preserve Classic and give the combat mode its own runs and records.
- [x] Implement projectile impacts, recoil, enemies, damage, a boss with two attack patterns, upgrades and victory and defeat.
- [x] Integrate original machine-part geometry and real pinball recordings alongside openly licensed combat art and audio.
- [x] Play the browser build through the first wave and upgrade draft with keyboard controls, switch modes and verify the saved Classic session returns, test pause and fullscreen, and launch and fire at a 390 px touch viewport.
- [x] Run a seeded simulation through all five waves, all four upgrade drafts and victory. The browser run verifies the initial progression and the simulation verifies the ending.
- [x] Verify Daily Relay rollover and isolated records in Edge, including an in-progress run across midnight and a record after reload. Verify the 390 px touch launch and fire controls in the expanded cabinet when native fullscreen is unavailable. Verify controller launch, flipper, aim, fire, pause, D-pad upgrade selection and entry into wave two via browser-injected Standard Gamepad input. Physical controller and phone verification remain open.
- [x] Play Endless Relay into wave two in the browser and verify that its score and furthest wave are saved separately. Simulation tests verify continuation past wave five, stronger later carriers and relay repair after the permanent upgrades cap.
- [x] Check all four mode buttons at 320 px. At 844×390, native fullscreen keeps the playfield and controls side by side and returns to the same active run when closed.
- [x] Reproduce the old side and flipper traps and verify 925 descending trajectories reach the new return and finish at the shooter without a nudge. Isolated tests cover low and high launches, flipper strikes, the center drain, and the one-save-per-ball rule in Classic. In Edge, pause during an actual return, resume, launch from the on-table plunger, and repeat the drain and relaunch using touch at 390 px.
- [ ] Multi-sector campaign, expanded fleet and weapon roster, long-term progression, additional challenge modes and broader input, accessibility and real-device testing.
- [ ] Live 3D view with visual parity across both renderers, a table editor and sharing, and the remaining scenarios in the requested benchmark.

The public Appulse reference describes a pinball shooter with recoil, enemy waves, upgrades and progression. Those are genre references for the comparison. INTA uses its own table, enemies, wave patterns and scoring. [Developer storefront](https://store.steampowered.com/app/3498700/Appulse_Pinball_Shooter/), [Raw Fury announcement](https://rawfury.com/raw-fury-reveals-pinball-roguelite-shooter-appulse/)

## Art and audio sources

The game uses five original Retina sprites from Kenney Simple Space and three unedited Ogg effects from Kenney Sci-fi Sounds. The source archives have SHA-256 `a599dc29e9f9718844cc93eb02db34b19553903edb2e79a59d8fc067e6775bac` and `119340f351a5098ad814f78719438c0da355a9ce8a4c8a3af6a8d48aa3d49e04` respectively. Both packs are CC0. [Simple Space](https://kenney.nl/assets/simple-space), [Sci-fi Sounds](https://kenney.nl/assets/sci-fi-sounds)

The flipper uses a 0.32-second excerpt starting at 0.32 seconds in BigSoundBank recording 3607. The bumper uses a 0.30-second mechanical impact starting at 8.60 seconds in recording 3615. The original WAVE files are CC0 and have SHA-256 `f82f1ed4cd7d7579f617e903d64a01ce315059c208b500257fb3de0095331b46` and `8c4d62e50e1d9791b86b3709aff28407f3ad68aa8b1d4e8ae8720e561e8f4510` respectively. [Flipper recording](https://bigsoundbank.com/lord-of-the-rings-pinball-flipper-without-glass-6-hits-s3607.html), [Cabinet recording](https://bigsoundbank.com/theater-of-magic-pinball-without-glass-gameplay-sounds-2-s3615.html)

The flipper and bumper sprites use the original Visual Pinball Flipper Bat 3.0 and WPC B-9414 Pop Bumper FBX assemblies at commit `b855e06eef118b74b4b05b0ea985c3f0a7b7faf7`. `scripts/bake-pinball-parts.py` verifies the source checksums and renders the geometry with an orthographic camera and INTA table materials in Blender 4.3. The two derived PNGs are licensed CC BY-SA 4.0. Credits and licenses accompany the files in `customer/assets/pinball`. [Visual Pinball asset library](https://github.com/VisualPinball/VisualPinball.Unity.AssetLibrary/tree/b855e06eef118b74b4b05b0ea985c3f0a7b7faf7), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
