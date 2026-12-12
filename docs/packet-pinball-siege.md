# Packet Pinball

## Relay Fleet

Choose **Launch fleet run** in the Arcade to start at Lantern. Hold Space for a strong plunge and release. Use A and D or the arrows to work all three pairs of flippers. Use the tracking camera to follow the ball between decks or the table view to plan a route. Hold X to fire automatically or drag on the table for directional fire and recoil. Space slows time in play, Shift nudges and C uses a charged Nova. F toggles fullscreen when the table has focus.

Each main ship has a continuous 1,668-unit playfield from the upper rail to the drain. The centre channel leads into two more flipper stations. A complete bank of four drops restores 15 hull. Shoot through both spinners, ride the kickers and light all three crown switches for a 5,000-point jackpot before multipliers, a full Nova and multiball. Completing both orbital ramps also awards multiball.

- **Crossing space.** When the cannon opens, hold Fire to lift the ball into it. Release Fire, select a route with the flipper controls, charge Fire or Space and release in the gold band. Steer through the rings. A weak hit on a tender's shield will bounce back for another attempt. Hold Fire continuously through capture for automatic launch.
- **Recruiting ships.** Pick a side route or start with **Raid a ship**. Land four bumper hits on Solace or clear Kestrel's four clamps. Fly back to collect the reward. Solace repairs your hull and sends periodic repair pulses. Kestrel grants an escort upgrade and fires into the main fight. Every two waves, allies gain a rank up to III. Early captures unlock enhanced saves, Nova charging, crossfire and chain hits.
- **Leaving the ball.** Fuel missions precede waves two and six even if you never raid. **Fuel run** lets you tackle the first mission immediately. Collect all three cells and return to the amber hatch. Use WASD, Q/E or drag to turn, X for auto-fire, Space to dash and V to switch perspective. On touch, drag on the left to move and on the right to aim and fire. Table motion and nudges stay frozen until re-entry.
- **Progress.** Choose between Pulse coil, Arc spreader, Ion lance, Prism driver and Storm link before launch. Draft upgrades between waves, fight through Copperwake and defeat the final carrier at Nightglass. Browser checkpoints at ship arrivals preserve fuel missions, support and upgrades. They do not save every instant of play.

## Other modes

Signal Siege is an original pinball combat mode on the existing INTA table. Classic keeps its own session, three-ball rules and records. The shared table now uses bounded physics substeps to resolve collisions at high speed. Signal Siege adds aimed fire, recoil and ramming, an integrity meter, five combat waves, four upgrade drafts and a carrier that changes its attack at low health. The Arcade sends companion reactions for table events, wave clears and the outcome. It saves records for each mode independently.

Use Space to launch, the flippers to control the ball and the pointer to aim and fire. X and the touch Fire button aim automatically. The game pauses during upgrade selection and while the tab is hidden. Sound is opt-in. On-screen controls cover keyboard, pointer and touch gameplay.

Daily Relay gives everyone the same starting seed until midnight UTC. Paused runs keep their original date. Starting a new run uses the current date. Each day's best is local to the browser, with up to 14 dates retained separately from Classic and Signal Siege.

Endless Relay keeps the same cabinet and weapons through successive waves. Enemy groups grow and arrive sooner. Every fifth wave fields a carrier with an upgraded hull and a faster firing cycle. At the end of its upgrade pool, the relay can still be repaired between waves. Best score and furthest wave are saved separately in the browser.

A standard-mapped controller can operate the flippers with its shoulders or triggers, charge and launch with the bottom face button, and nudge and fire with the right and left face buttons. The right stick aims. Start pauses, and the D-pad and bottom face button select upgrades. Controller menus only listen while pinball has focus. Fullscreen uses the browser API when available and an in-page expanded cabinet otherwise. Both display modes keep the in-progress game. [W3C Gamepad mapping](https://www.w3.org/TR/gamepad/#remapping), [WHATWG Fullscreen API](https://fullscreen.spec.whatwg.org/)

## Redesigned playfield

All five modes share one set of rail, gate, sling and flipper dimensions. The lower deck has open inlanes that feed the flippers, separate outlanes that run to the return trough, and a center drain wide enough for the ball to pass between the lowered flippers. Slings fire on physical contact, with an independent cooldown on each side. The shooter lane has a return gate and cannot fire combat weapons before the ball exits. A drain feeds the current or replacement ball back to the shooter in 0.72 seconds. The launch control then becomes available again. Press and release Space, use the Launch button, or hold and release the on-table plunger. F toggles fullscreen with the playfield focused.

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
- [x] Three main ships with six flippers each, two optional support ships, five loadouts, two on-foot missions and six waves. An automated Edge run on the Arcade route used accelerated game time to finish both raids, return home, refuel twice and win wave six. One run scored 130,120 with 66 kills.
- [x] Exercise the Three.js cameras and 2D mode, fullscreen, focus loss, tab switching, touch course selection, first-person switching and pause without losing the current game. Test portrait and landscape with browser touch emulation.
- [x] Check upper returns in both Rapier and the portable solver across 220 trajectories. Regression cases include a previously repeating scoop exchange, a short tap between simulation ticks and dismounting while nudge is available.
- [ ] Long-session performance on representative hardware, physical mobile and controller tests, accessibility review and full visual parity across renderers.
- [ ] Additional sectors, persistent unlocks across campaigns, editor and sharing, further challenges and full comparative quality testing.

Reproduce the simulation checks with `node --test customer/tests/orbital-pinball.test.mjs customer/tests/arcade.test.mjs`. For browser coverage, serve the site with `node scripts/customer-dev-server.mjs --host 127.0.0.1 --port 4893` and run `node scripts/test-pinball-browser.mjs` with Playwright installed or INTA_PLAYWRIGHT_MODULE pointing to its entry file. The runner saves checkpoints as screenshots under `outputs/packet-pinball` and asserts the outcome, both captures, refuelling and a short course-selection tap. The seed and score can vary.

The separate real-time Edge sample measured 100 animation intervals at 1312 × 762 on an RTX 4090 with a median of 6.9 ms and a 95th percentile of 7.1 ms. This is a short local frame pacing measurement. The accelerated playthrough is excluded from it.

Reference footage for the [wide playfield](https://www.youtube.com/watch?v=nR5h1p93SPg&t=527s), [approach and launch](https://www.youtube.com/watch?v=rmM3GC05Amg&t=1368s) and [upper and lower play](https://www.youtube.com/watch?v=rmM3GC05Amg&t=1742s) informed the camera and scale review. See also [Raw Fury's fleet notes](https://steamcommunity.com/groups/rawfurygames/announcements/detail/706647944382645205).

The public Appulse reference describes a pinball shooter with recoil, enemy waves, upgrades and progression. Those are genre references for the comparison. INTA uses its own table, enemies, wave patterns and scoring. [Developer storefront](https://store.steampowered.com/app/3498700/Appulse_Pinball_Shooter/), [Raw Fury announcement](https://rawfury.com/raw-fury-reveals-pinball-roguelite-shooter-appulse/)

## Art and audio sources

The game uses five original Retina sprites from Kenney Simple Space and three unedited Ogg effects from Kenney Sci-fi Sounds. The source archives have SHA-256 `a599dc29e9f9718844cc93eb02db34b19553903edb2e79a59d8fc067e6775bac` and `119340f351a5098ad814f78719438c0da355a9ce8a4c8a3af6a8d48aa3d49e04` respectively. Both packs are CC0. [Simple Space](https://kenney.nl/assets/simple-space), [Sci-fi Sounds](https://kenney.nl/assets/sci-fi-sounds)

The flipper uses a 0.32-second excerpt starting at 0.32 seconds in BigSoundBank recording 3607. The bumper uses a 0.30-second mechanical impact starting at 8.60 seconds in recording 3615. The original WAVE files are CC0 and have SHA-256 `f82f1ed4cd7d7579f617e903d64a01ce315059c208b500257fb3de0095331b46` and `8c4d62e50e1d9791b86b3709aff28407f3ad68aa8b1d4e8ae8720e561e8f4510` respectively. [Flipper recording](https://bigsoundbank.com/lord-of-the-rings-pinball-flipper-without-glass-6-hits-s3607.html), [Cabinet recording](https://bigsoundbank.com/theater-of-magic-pinball-without-glass-gameplay-sounds-2-s3615.html)

The flipper and bumper sprites use the original Visual Pinball Flipper Bat 3.0 and WPC B-9414 Pop Bumper FBX assemblies at commit `b855e06eef118b74b4b05b0ea985c3f0a7b7faf7`. `scripts/bake-pinball-parts.py` verifies the source checksums and renders the geometry with an orthographic camera and INTA table materials in Blender 4.3. The two derived PNGs are licensed CC BY-SA 4.0. Credits and licenses accompany the files in `customer/assets/pinball`. [Visual Pinball asset library](https://github.com/VisualPinball/VisualPinball.Unity.AssetLibrary/tree/b855e06eef118b74b4b05b0ea985c3f0a7b7faf7), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
