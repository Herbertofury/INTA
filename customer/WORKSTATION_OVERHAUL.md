# Interactive PC acceptance checklist

The owner’s P0 direction supersedes the approximate adaptive desktop as the default in issues #130, #118 and #113. The selected desktop is the upstream daedalOS runtime from [revision ed9c7a5](https://github.com/DustinBrett/daedalOS/tree/ed9c7a54cc50a6e9125333743164830ad56779a5). The existing INTA repair desktop and genuine guest launchers remain available from the shelf or their existing deep links. Live repair requirements in [#120](https://github.com/Herbertofury/INTA/issues/120) and the media acceptance requirements in [#125](https://github.com/Herbertofury/INTA/issues/125) retain their separate gates.

- [x] The private preview loads the genuine daedalOS shell, taskbar and File Explorer. All four devices render on one surface in desktop Chrome and at a 390px Edge touch viewport.
- [ ] The original Galaxy canvas loads. The sampled hosted Chrome session showed a black canvas. Confirm visible animated output and reduced-motion behavior across representative browsers.
- [ ] Physical and virtual keypresses typed `sa` into the same native search field, and the virtual mouse moved its native cursor in Chrome. Verify right-click, dragging and scrolling across native apps and touch devices.
- [ ] The native folder launched DVD Video through the shared player on the owner-only Site. Chrome returned to the same File Explorer window on Stop. Verify the full film libraries and both monitors with approved hosted streams.
- [ ] Chrome verified tower power, the side panel and RAM fault/recovery. Unit tests verify saved-build isolation. Exact saved-build models and physical part installation remain open.
- [ ] Edge verified native monitor fullscreen. Chrome verified viewport fallback and monitor power using the same iframe and File Explorer session. Qualify unsaved work, operator input during fullscreen and each historical guest.
- [ ] Verify the settings shelf, accessibility, keyboard focus order, existing repair desktop, museum and service flows.
- [x] Edge verified all five Free Roam landmark pieces stayed fixed at entry. Steering into the T moved the struck piece by 0.219m and left the other pieces fixed.
- [x] Discover is absent from navigation. The homepage book and old `#discover` bookmarks open the Technology Museum.
- [ ] Edge verified that the homepage requests none of the workstation, PC Anatomy, daedalOS or Free Roam engines. Full idle profiling, relative performance and physical-device testing remain open.
- [x] The dedicated runtime and private customer preview are deployed and were exercised in a signed-in browser. Use `build-info.json` on the customer preview to read the deployed GitHub revision.
- [ ] Obtain owner approval before production promotion.

The asset runtime is served on a separate origin. Only the workstation frame accepts validated input and Time Capsule messages from its parent. No account or repair data is sent to the desktop. The runtime build adds native `.url` files from the canonical Time Capsule catalog to the pinned source, then keeps the original upstream Next.js export. The asset worker streams larger originals as fixed-size, content-addressed chunks with byte-range support. Run `node scripts/build-daedalos.mjs` from the INTA checkout with its existing pinned source and dependencies. The upstream MIT notice is part of the export.

Set `INTA_DESKTOP_ORIGIN` to the dedicated HTTPS runtime origin when building the customer Site. Sites can serve the static HTML before invoking the Worker, so the built page includes the origin. Set the same value in the Site environment for responses handled by the Worker. A preview runtime and its customer Site must use compatible access policies.
