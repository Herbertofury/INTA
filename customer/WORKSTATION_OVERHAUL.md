# Interactive PC acceptance checklist

The owner’s P0 direction supersedes the approximate adaptive desktop as the default in issues #130, #118 and #113. The selected desktop is the upstream daedalOS runtime from [revision ed9c7a5](https://github.com/DustinBrett/daedalOS/tree/ed9c7a54cc50a6e9125333743164830ad56779a5). The existing INTA repair desktop and genuine guest launchers remain available from the shelf or their existing deep links. Live repair requirements in [#120](https://github.com/Herbertofury/INTA/issues/120) and the media acceptance requirements in [#125](https://github.com/Herbertofury/INTA/issues/125) retain their separate gates.

- [ ] Open Interactive PC from the normal navigation and see the monitor, actual PC Anatomy model, keyboard and mouse together at desktop and narrow widths.
- [ ] Compare the genuine upstream desktop, Galaxy wallpaper, taskbar and File Explorer on the live reference and the integrated monitor.
- [ ] Operate the active desktop with both physical keyboard input and the virtual peripherals, including window interaction, scrolling and context menu.
- [ ] Open Time Capsule from the native desktop, open a collection and launch a verified title. Verify the shelf uses the same player and the prior desktop session returns on Stop.
- [ ] Open the tower, inspect parts, disconnect power or memory, observe the modeled monitor response, and repair without changing the saved PC Builder configuration.
- [ ] Verify native and fallback fullscreen preserve the iframe, running apps and unsaved work. Verify monitor power, tower power and guest switching.
- [ ] Verify the settings shelf, accessibility, keyboard focus order, existing repair desktop, museum and service flows.
- [ ] Leave Free Roam idle after entering and verify that the landmark stays in its assembled pose. Drive into the landmark and verify real motion.
- [ ] Verify Discover is absent from navigation and its existing links open the Technology Museum.
- [ ] Compare initial requests and idle activity, verify actual browser console and network results, and qualify physical devices before release.
- [ ] Build and deploy the owner-only runtime and staging revisions, check the hosted browser experience and record the verified source revisions. Promote the production Site only after owner approval.

The asset runtime is served on a separate origin. Only the workstation frame accepts validated input and Time Capsule messages from its parent. No account or repair data is sent to the desktop. The runtime build adds native `.url` files from the canonical Time Capsule catalog to the pinned source, then keeps the original upstream Next.js export. The asset worker streams larger originals as fixed-size, content-addressed chunks with byte-range support. Run `node scripts/build-daedalos.mjs` from the INTA checkout with its existing pinned source and dependencies. The upstream MIT notice is part of the export.

Set `INTA_DESKTOP_ORIGIN` to the dedicated HTTPS runtime origin when building the customer Site. Sites can serve the static HTML before invoking the Worker, so the built page includes the origin. Set the same value in the Site environment for responses handled by the Worker. A preview runtime and its customer Site must use compatible access policies.
