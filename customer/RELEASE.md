# INTA customer experience 1.0.0

This release source creates a compact customer website with animated companions, practical service and contact flows, an optional arcade, and a private hosted service-request account. It preserves the existing technician Hub.

This document records implementation and local verification. A successful build is not evidence that either deployment has been published; the release process must separately verify the exact hosted URLs and source commit.

## What is included

| Feature | Implemented behavior | Important boundary |
| --- | --- | --- |
| Customer homepage | Compact service navigation, direct contact, remote/on-site choices, household/business pricing context, settings and a visible interactive desktop scene. | The page does not claim a technician is currently online or an appointment slot is available. |
| Animated companions | Clippy, Merlin, Rover, Links, Peedy, Bonzi, F1, Genie, Genius and Rocky; original sprite-frame animations, speech bubbles, context guidance, drag/position handling and accessible action menus. | Converted character asset playback; no raw `.acs` import or full native Microsoft Agent replacement is claimed. |
| Companion actions | Help requests, service explanations, call/email, website guidance and game navigation. Keyboard/touch controls complement right-click actions. | Navigation and explanations never authorize device control or repair commands. |
| Shared Rust behavior | A real 507-byte WebAssembly module handles animation gates and typed companion decisions. Equivalent browser fallback preserves behavior where WebAssembly is unavailable. | DOM, sprite drawing and browser speech use JavaScript adapters. Native INTA Desktop/Mobile/Rescue integration is not proved by this website. |
| Appearance and access | Exactly two palettes: the original warm INTA cream/terracotta look and an OLED-friendly near-black dark look. Optional prism/hills backgrounds, motion choices, companion/voice/hints/game controls and saved browser preferences. | Legacy light preferences migrate to the warm INTA palette; legacy system-following preferences migrate to dark. Device reduced-motion settings override decorative motion; sound and speech are opt-in. |
| Packet Pinball | Playable pinball with a plunger, two flippers, bumpers, rollover lanes, multiplier, limited ball save, nudge/tilt, pause and local personal best. | Entertainment only; it cannot change service requests or run tools. |
| Cyber Survivors | Real-time movement, automatic defensive attacks, threat waves, upgrades and boss encounters using the shared threat catalog. | Shared browser game implementation; native Rust game-engine parity is outside this release. |
| Packet Duel | Shared card strategy game with complete factions and 20 canonical defensive tool records. | Cards refer to tools; they do not install or execute them. |
| Guest help request | Guided issue, contact and timing form; reviewable email draft and copy fallback. | Opening a draft does not send email or create a confirmed booking. |
| Hosted account | Sites-managed Sign in with ChatGPT, owner-scoped request list, saved receipts and deletion. | The test deployment is private to its configured audience. Direct Google/Microsoft/GitHub sign-in is not connected. |
| Private request storage | D1 persistence, ownership enforcement, CSRF/origin checks, input bounds, transactional retry protection and deletion of submitted personal details. | A receipt means **request received**, never appointment confirmed. No technician email/SMS/calendar notification is sent. |
| Lite page | Contact, services and clear next steps without scripts, games or animations. | Real Windows XP browser/device compatibility remains unverified. |

Character speech now has per-character pacing, pitch and local-voice preferences. It uses only voices already installed on the visitor’s device; it does not send dialogue to a remote speech service. These are character-specific delivery profiles, not a claim of recreating the original Microsoft Agent TTS runtime. The companion assets retain their source/provenance records and license in [the asset directory](assets/mascots/README.md). The shared behavior core and native CLI are documented in [the Rust crate](../native/inta-companion-core/README.md). The service storage contract is documented in [the request API](server/README.md).

## Two delivery surfaces

**Public GitHub Pages build:** the existing Hub stays at its current root. The customer source generates `site/customer/` and is intended to appear at `https://herbertofury.github.io/INTA/customer/` after the Pages workflow succeeds. This static distribution provides the interactive website, companions, games, Lite page, direct phone/email and email-request handoff. It does not host a database or invent a signed-in customer session.

**Private Sites build:** `dist/client/` and `dist/server/` add the real private request API and Sites-managed identity. The actual Site URL and deployment status must come from the publishing tools. My space uses the current authenticated visitor; it does not reveal every customer record or act as a technician inbox.

Direct provider sign-in, technician notifications, public audience expansion and company-domain replacement require their own configured integration and verification. They are not satisfied by buttons or local browser storage.

## Suggested test walkthrough

1. Open the customer page on desktop and phone. Check that services, help request and contact are immediately available. Try the monitor/scene interactions and the site's short tour.
2. Open the companion's menu by mouse, keyboard and touch. Try guidance, a service shortcut, call/email and the arcade. Choose another character, disable the companion, and bring it back.
3. Change theme and background. Turn movement off and test the device's reduced-motion setting. Reload to confirm preferences persist. Verify that sound and spoken dialogue do not begin without opting in.
4. Open Packet Pinball, launch a ball, use both flippers, pause and resume. Switch game or open a help request while playing and verify the game stops consuming frames in the background. Try Cyber Survivors movement/upgrades and a Packet Duel match.
5. Complete the guest request form, including phone callback and a preferred Mountain-time date. Review the resulting email text and copy fallback. The page must explicitly say that the draft has not been sent or booked.
6. On the private hosted build, sign in and save a clearly labeled test request. Refresh My space and check the same receipt. Retry a submission after an interrupted connection and confirm no duplicate. Delete the test request when finished.
7. Test validation: too-short issue text, an invalid email, phone callback without a number and a past preferred date. Check keyboard focus, small-screen dialogs, Escape/close behavior and form preservation after an error.
8. Open the Lite page with scripts disabled. Confirm that contact routes and essential information remain usable. Do not treat this as proof from an actual XP machine.

No test requires sending an email, placing a call, creating a calendar event or involving a real customer.

## Verification and publication gates

At the implementation checkpoint, the complete customer suite passed **34 tests**: 15 API/SQL boundary tests, 14 arcade behavior/lifecycle tests and five preference/form-text tests. The asset validator checked ten characters, 570 animations and 12,796 frames; it also executed **430 Rust/WASM-to-browser compatibility checks**. The Rust core separately passed six native tests.

The customer workflow reruns the Node suite, asset/compiled-runtime validator, source-to-WASM provenance checks and native Rust core tests. It builds both the Sites artifact and the Pages customer directory. The existing Hub workflow retains all technician checks and runs the customer gate before uploading Pages content. A failing customer check therefore blocks that Pages publication.

Run locally from the repository root:

```sh
node --test customer/tests/*.test.mjs customer/server/*.test.mjs
node customer/assets/mascots/validate.mjs
node scripts/build-customer.mjs --pages
```

[Node.js](https://nodejs.org/api/test.html) runs the tests and build; the backend tests exercise actual SQLite transactions. The Sites packaging helper has accepted the Worker/client/migration format locally. Final release evidence must additionally include the live browser result, hosted identity/storage checks, CI outcome, source commit and the published release URL.
