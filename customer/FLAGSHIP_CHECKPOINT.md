# INTA flagship checkpoint

This development checkpoint advances [#130](https://github.com/Herbertofury/INTA/issues/130), the [Virtual Computer Museum](https://github.com/Herbertofury/INTA/issues/113), [customer hardware and parts](https://github.com/Herbertofury/INTA/issues/118), and [Time Capsule](https://github.com/Herbertofury/INTA/issues/125). The full acceptance checklist remains open.

## Replay the checkpoint

Run `npm run test:customer` for customer and Worker tests. Run `node scripts/build-free-roam.mjs` to prepare the pinned, checksum-verified optional world. The source, file inventory, and original-art provenance are described in [Flagship sources](FLAGSHIP_SOURCES.md). Run `npm run dev` for the Worker-backed local browser preview and `node scripts/build-customer.mjs --pages` to produce both host packages. The Free Roam link is enabled in builds that contain the verified world inventory. Ordinary launch never downloads it.

The existing GitHub Pages release prior to this checkpoint serves deployment 8224797419 from commit `58a9b102cd18d50f7a68e1ab643bfca252349a8e`. The live ChatGPT Site reports commit `d7cbf8993bc864036ea97b4a28beeba127b9128b`. Saved version 59 is also present. Use the live deployment history to match the correct rollback artifact immediately before any release.

## Browser verification

- The existing homepage and service intake opened in Windows Chromium. The responsive navigation and the customer viewport were exercised at 320, 390, 768, 1440, and 1920 CSS pixels. Discover opened the Technology Museum, and its lab started the existing FreeDOS guest. Startup did not fetch the Free Roam runtime.
- At 1440×900 and 390×844 with touch, PC Builder saved and restored a seven-part selection, found the exact Samsung 990 PRO 2 TB product listing, explained an RX 7800 XT clearance conflict, and carried the model into a reviewable request. The Windows import was verified with a real 7.7 MB MSInfo32 export. Preview and cancel saved nothing. Only user-selected fields reached local storage. The browser sent no request or order.
- An opt-in experiment paused the simulated monitor during a fault and restored the same underlying desktop. Desktop keyboard and mobile touch checks covered repair, undo, reset, focus restoration, and saved-build isolation.
- Infinite Mac System 1.0 reached the provider's loaded event and rendered a guest canvas. Viewport fullscreen filled 1280×800 and retained the same iframe on return. Cross-reload guest persistence, native Safari fullscreen and real-device performance remain open.
- The original Free Roam renderer initialized through the customer route with the Worker CSP enabled. On a 1440×900 Windows Chromium viewport the canvas filled its 1310×722 container. The direct station controls use the existing INTA routes. The verified check covers the original world bootstrap and rendering. Keyboard entry and ArrowUp driving worked in the original world. The world map opened with pointer input, clear of the homepage companion. This run completed 148 resource requests with no request failures or console errors. Full gameplay parity, hardware placement, and device benchmarking remain open.
- Interactive PC uses browser OS detection for a fresh profile. The pinned original daedalOS Galaxy wallpaper animated in Chromium, held one frame in reduced-motion mode, and paused on route exit. Verified genuine OS wallpaper selection and opt-in local wallpaper import across reload. The homepage screen kept its existing presentation.
- Both monitors retained all four animated screensavers. The workstation folder and picker opened the same catalog. Pause, replay, previous, next, stop, idle wake, saved preferences, modal exclusions and unsaved Notepad restoration were tested. [Media acquisition ledger](TIME_CAPSULE.md)

## Acceptance status

- **G001 acquisition.** Pinned public sources and local archive hashes are recorded. BuildCores still needs the private model/catalog and staging credentials. PCPartPicker still needs its permitted source or feed. Desktop98 blocks cross-origin framing and needs the private creator package or approved embedding. The complete asset inventory and self-hosted guest package remain open.
- **G002 first slice.** A saved parts list drives the fault experiment. Exact matching 3D hardware geometry, the daedalOS default runtime and shared 3D placement remain open.
- **G003 parity.** Full upstream functionality, exact hardware/firmware rules, catalog data, and customer/technician integration remain open.
- **G004 performance and release.** Local package and browser evidence cover the current checkpoint. Full gameplay and live two-host release evidence, an integrated-GPU comparison and real phone/tablet/Safari performance remain open.
- **G005 professional homepage.** Direct navigation, legacy workstation deep link, service access, and lightweight home load have Chromium evidence. Final published regression checks remain open.
- **G006 shopping and procurement.** A small verified manufacturer catalog, compatibility and two exact listing links are available. Live pricing, stock, shipping/pickup, seller data, cart and basket optimization are open. The existing Worker saves an account-owned request. Technician quote approval, purchase and work-order/invoice reconciliation remain open.
- **G007 upgrade inventory.** Browser hints and the English MSInfo32 text import preserve a local original inventory and a separate plan. Native signed scanner, device pairing and real laptop verification remain open.
- **G008 Time Capsule.** Both original monitor surfaces and the shared manual/idle system are exercised. The three original video collections still need masters and qualified browser renditions. No video entries are advertised before playable media is verified.
- **G009 desktop fidelity.** Three optional Macintosh profiles share the monitor, and the System 1.0 browser test passed. The existing adaptive desktop remains the default, with detected OS branding and the original animated daedalOS wallpaper available through its normal settings. The daedalOS engine, Desktop98, complete OS-specific shell behavior, settings and persistence still need implementation and comparison against real systems.
- **G010 original assets.** The world runtime rebuild uses the pinned originals and the existing Windows 11 stock wallpaper was verified byte-for-byte. Full hardware, operating-system, software and video provenance and runtime fidelity remain open.

No production deployment was initiated from this checkpoint. The authentic media sources, full commerce integrations and adaptive desktop parity remain release requirements from [#130](https://github.com/Herbertofury/INTA/issues/130).
