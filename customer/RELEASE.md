# INTA customer experience — release record

This source creates the customer-facing INTA website: the original business's warm identity, a page-roaming ACS companion, guided troubleshooting, a usable virtual workstation, an optional vintage emulator, three companion-aware games, Discovery activities and a hosted private request account. The technician Hub remains a separate surface.

The source package version at this checkpoint is **1.2.0**. Current-turn live publication is **pending**. Implementation and preview checks do not establish publication of the same source. Complete the final publication receipt with the released version, commit, URLs and live evidence. The 1.1.0 browser acceptance below remains historical evidence, including its actual KolibriOS and FreeDOS boots; those boots and hosted-account behavior have not been reverified for 1.2.0.

## Changes in 1.2.0

- Refreshed the home page, header, navigation and responsive layout around the original INTA colors and imagery.
- Integrated the companion hit-testing fix: invisible overlay containers pass clicks through, while the visible actor and its controls remain interactive.
- Integrated adaptive appearance, Internet and Personalize into the existing workstation. Browser tabs, navigation history, bookmarks, a downloadable checklist and a notification practice page are usable; appearance changes preserve open work.
- Expanded guided help to ten exact printer destinations and seven named browsers, with separate Android/iPhone instructions, copyable desktop notification addresses and corrected edited-draft handoff.
- Clarified the difference between saving to My space and preparing an email. Neither notifies a technician automatically or confirms an appointment. Added protections against stale route/album updates and changes to a form during its save; arcade pause also stops shared audio.

## Feature matrix

| Feature | Implemented behavior | Practical boundary |
| --- | --- | --- |
| Original INTA identity | Original cream `#eee4d8`, terracotta `#d44d20`, wood/laptop backdrop, typefaces, owner photos, service images and real contact information. | Original material is distinguished from new UI. The illustrated archive flyer contains historical pricing. |
| Original-site archive | **17 original images**: 16 unique content images and one social preview; 15 smaller published display variants; three exact WOFF fonts; five attributed customer stories. | Source URLs, hashes, notices and rights categories are preserved. Third-party art is not claimed as INTA's own work. |
| Customer navigation | Home, services, Computer corner, Discovery, About, arcade, My space, direct contact and interactive scene shortcuts. | No invented online-technician status or available appointment slots. |
| Guided troubleshooting | **12 topics** accept free-text symptoms and device details; three first actions, individual steps, expected results, recorded outcomes and a persistent Message INTA / Request a time strip. The chosen companion appears in the help header. | Reviewed local playbooks, not an unrestricted AI diagnosis. No device inspection or repair execution. “Fixed” records the visitor’s report. |
| Printer help | **Ten exact model destinations** across HP, Brother, Epson and Canon; suffix-aware matching, OS-specific queue steps, connection checks and official clickable driver pages. | Unknown/ambiguous models use the manufacturer’s official lookup. The vendor selects current OS/architecture-compatible downloads; no invented binary URLs or universal printer coverage. |
| Contextual requests | Selected parts, typed symptoms, model/OS and attempted checks travel from the workstation through help into the reviewable service request. Household/business and remote/on-site choices remain available. | Requests can be prepared anytime; a draft is not sent and a requested time is not booked. No passwords or private recovery codes belong in these notes. |
| Appearance and access | INTA Original is the only website theme; original desk, prism, hills or plain backgrounds; saved movement, roaming, companion, hints, size, voice, sound, screensaver and game settings. | Preferences stay in this browser. Device reduced motion takes precedence, and audio is opt-in. |
| Expanded companions | **20 characters, 976 animations and 25,367 source-derived frames**, preserving original geometry, transparency, branches and sound references. | This is the shipped roster, not every community upload, beta variant or Actor-format character. |
| Character studio | Character chooser, complete animation list, synchronized preview, play/stop, show/hide, size, speech/thought bubbles and sequence controls. | A chooser/player and website adapter; it does not edit or compile ACS artwork. |
| Page-roaming companion | The actor moves across the visible website, follows contextual destinations, can be dragged, accepts a typed problem, and retains keyboard/touch menus, finite reactions, bounded queues and cancellation. | Confined to the page viewport, with controlled overlays and a roaming toggle. No other-window control or repair execution. Disabling the companion stops its optional activity. |
| Local ACS import | A same-origin module Worker parses an explicitly selected local ACS file up to 16 MB. Ten provenance-listed original ACS files are downloadable samples. | Data-only, no upload, held in memory until reload. ACF/ACA streaming and ACT formats are unsupported. |
| Character audio and voice | Original effects, PCM/MP3 playback, Microsoft ADPCM-to-PCM conversion, and opt-in browser speech when a suitable local voice exists. | No original SAPI4/TruVoice identity, phoneme-accurate lip sync, microphone recognition or remote voice service. |
| Shared Rust behavior | Genuine 507-byte WebAssembly for animation eligibility, frame guards, context/actions and request-state decisions; matching JavaScript compatibility fallback. | DOM, ACS parsing, sprites, audio conversion and browser speech use JavaScript. This is not a complete native Microsoft Agent implementation. |
| Discovery: computer explorer | Seven selectable components, explanations and a three-question challenge. | Educational illustration, with no actual hardware inspection. |
| Discovery: network navigator | Three evidence-gathering cases: one-device Wi-Fi, a loose onward cable and a provider outage. | Fictional exercises, no network probes; correct answers require the relevant clues. |
| Discovery: message detective | Three fictional messages, selectable clues, feedback and independent-verification choices. | No inbox, credentials or personal messages are accessed. Appearance does not authenticate a sender. |
| Learning progress | Three resettable completion stamps saved in this browser. | Not synchronized account XP, paid rewards, verified qualifications or access permissions. |
| Virtual workstation | Start menu, taskbar, movable/minimized/maximized windows and **eleven apps**: Internet, Help & support, My printer, My email, Notepad, Paint, Calculator, Personalize, Screensavers, Games and Vintage computer. Expand the screen or the whole workstation. | The familiar desktop is a browser recreation; its email/printer apps collect support context rather than operating the visitor’s accounts or hardware. |
| Adaptive environment | Browser/OS presentation hints, selectable Windows XP/7/8/10/11, macOS, Linux, ChromeOS, Android, iOS/iPadOS and generic appearances; browser/device choices, local tabs/history/bookmarks and timezone-based regional clock with override/off controls. | These are interface recreations, not complete OS replicas. Modern Windows detection does not claim to distinguish 10 from 11. External addresses require an explicit new-tab link; no GPS or IP-location lookup. |
| PC exploration and build sketch | Eight selectable parts, component choices, classic/everyday/gaming presets, beige/glass towers and CRT/wide monitor styles; copy the sketch or ask INTA about a part/build. | Illustrative component classes. This is not a retail-parts database or a verifier of exact sockets, BIOS support, dimensions, power, price or actual installed hardware. |
| Idle screensavers | **Four original browser recreations**: Pipes, Starfield, Mystify and Flying words. Idle delay, manual preview and wake controls apply to the virtual screen; the original home monitor also has a scoped preview. | Not Microsoft’s original XP executables or a claim to every XP screensaver. Motion/hidden/inactive controls stop optional rendering; no whole-site takeover. |
| Optional real emulation | Explicit Start loads the local v86 runtime with KolibriOS and FreeDOS guest choices, keyboard release, pause, fullscreen and a local disk-image picker. | KolibriOS desktop and FreeDOS prompt/commands were verified at the 1.1.0 checkpoint; 1.2.0 boot readback remains pending. The guests are separate from the illustrated desktop and the visitor’s computer. No bundled Windows XP; changes are session-local and selected images are bounded to 128 MB. |
| Shared arcade companions | All **20 catalog characters** are selectable: the choice becomes the playable Cyber Survivors avatar and the reacting companion in Packet Pinball and Packet Duel. | Original source artwork and semantic animation reactions; no promise of arbitrary imported ACS game support or native GameSync engine parity. |
| Packet Pinball | Plunger, two flippers, bumpers, rollover lanes, multiplier, bounded ball save, nudge/tilt, pause and local personal best. | Deliberate launch; frame loop pauses when the activity is inactive. |
| Cyber Survivors | Real-time movement, defensive attacks, threat waves, upgrades and bosses using the shared threat catalog. | Browser game implementation; no native Rust game-engine parity is claimed. |
| Packet Duel | Card strategy with complete factions and 20 canonical defensive-tool records. | Cards link to tools; they do not install or execute them. |
| Guest help request | Issue/contact/timing form, consent, validation, reviewable email draft and copy fallback. Preferred dates use America/Denver. | Preparing/opening a draft does not send it, save a service request or confirm an appointment. |
| Hosted account | Sites-managed Sign in with ChatGPT, current-user requests, receipts and deletion. | Private configured audience. Direct Google, Microsoft and GitHub OAuth is not connected. |
| Private request storage | D1 persistence, ownership, CSRF/origin checks, input bounds, transaction retry protection and deletion of submitted personal details. | **Saved to My space** means stored for the visitor; no technician notification or appointment confirmation. My space is not a staff inbox. |
| Lite page | Core contact and services without scripts, games or animation. | Actual Windows XP browser/device, TLS and hosted-access compatibility remain unverified. |

Original material is documented in [ORIGINAL_SITE.md](../ORIGINAL_SITE.md) and the [asset manifest](assets/original/manifest.json). Companion sources and precise boundaries are in the [companion guide](assets/mascots/README.md), [capability matrix](assets/mascots/CAPABILITIES.md) and [provenance](assets/mascots/provenance.json). [Guided help](HELP.md) records its exact printer catalog, primary sources and request contract. The [workstation](workstation.js), [emulator](emulator.js), [Rust crate](../native/inta-companion-core/README.md) and [request API](server/README.md) document their separate responsibilities.

## Shipped roster

| Group | Characters |
| --- | --- |
| Original Agent quartet | Genie, Merlin, Peedy, Robby |
| Office assistants | Clippy, Dot, F1, Genius, Links, Mother Nature, Office Logo, Rocky |
| Regional Office assistants | Kairu, Saeko, Monkey King |
| Additional XP Search companions | Rover, Earl, Courtney; Merlin is already counted above |
| Other requested archive characters | Bonzi, Einstein |

Genius and the five-animation Einstein asset are distinct. Earl is the surfing XP Search character. Office 97 Actor-only characters and arbitrary community packs are not substituted with unrelated artwork. Character art, names, voices and sounds retain their original ownership; code licenses do not relicense them.

## Runtime packaging

Build and preview share an explicit public-file policy. The ACS Worker, converter, WAV/PCM adapter and four vendored parser modules are seven allowed JavaScript modules. The build checks their relative import graph and fails when a dependency is missing. Agent JSON, PNG atlases, sound JSON, WebAssembly, licenses and provenance remain public.

Only `source.acs` paths declared in character provenance are published as binary samples. Preview uses `application/octet-stream`, download filenames and `nosniff`; standalone `.wav` and `.pcm` resources have explicit MIME handling. Current character sound is in `sounds.json` as MP3 or PCM-WAV data URIs, so there are no required separate WAV files.

Server code, tests, private directories, converter/validator CLI `.mjs`, original vendor `.ts`, and companion `.md` documents stay outside the public runtime. The production Worker is a separate server artifact. Its explicit `worker-src 'self'` permits the local module Worker; existing image/media `data:` and `blob:` allowances cover decoded images and sound. Verify the final hosted MIME and CSP headers.

Guided help and the workstation load as browser modules. The optional emulator has its own runtime, firmware, guest images and source notices under `assets/emulator/`; opening an unrelated service page must not boot a guest. Verify the final published WebAssembly/firmware/image routes and CSP against a real guest start, not just a successful asset copy.

## Delivery surfaces and remaining integrations

**Public GitHub Pages:** the Hub remains at its existing root. The customer build generates `site/customer/`, intended for `https://herbertofury.github.io/INTA/customer/` after the Pages workflow succeeds. It includes the site, companions, local ACS import, guided help, workstation/emulator assets, games, Discovery, archive, Lite page and phone/email handoff. Static Pages does not host the private database or invent a signed-in session.

**Private Sites:** `dist/client/` and `dist/server/` add the request API and Sites-managed identity with D1 storage. My space uses the authenticated visitor and cannot enumerate other customers. Local development does not synthesize an account or trust injected identity headers. Hosted identity and persistence require checks on the actual private Site.

Direct Google/Microsoft/GitHub provider registrations, outgoing staff email/SMS, calendar scheduling, appointment confirmation, a staff dashboard, account-synchronized progress, public audience expansion and company-domain replacement are separate integrations. They are not satisfied by buttons, browser storage, an email draft or a saved receipt. **No outgoing staff notification is sent by this release.**

Native Desktop, Mobile and Rescue remain separate acceptance lanes. A browser screenshot or native CLI test does not prove a Windows desktop assistant, cross-device synchronization, an XP installation or Rescue operation. The native Rust CLI shares the documented decision core; it is not the complete website or a Microsoft Agent desktop replacement.

## Test walkthrough

1. Check desktop and phone layouts, the fixed INTA Original appearance. Follow service choices, contact, quick help and desktop-scene shortcuts. Visit About and the image album; confirm historical flyer pricing is presented as archival.
2. Open the companion menu by mouse, Shift+F10/keyboard and touch. Move between site sections, drag the roaming character and toggle roaming. Check viewport bounds and that the actor/dialogue does not block essential controls. Switch characters, open the studio, select an animation, watch the preview and stop it. Try speech/thought text, sequence, size and show/hide.
3. Download `assets/mascots/robby/source.acs` or choose another supported local ACS. Import through the picker, play an animation, choose a built-in character and reload. Confirm no upload or persistence. Reject an unsupported/oversized file without breaking the page.
4. Keep both sound controls off initially. Opt in to character effects and separately to browser voice. Change/hide a character during queued activity and confirm cancellation. Verify reduced motion, disabled companion and hidden-tab behavior.
5. Complete the computer challenge, three network cases and three message exercises. Try a network answer before collecting required clues, then recover. Reload to verify local stamps and clear them. No exercise should claim to inspect the real device or inbox.
6. Play all three games. Select a character and check the playable Survivors sprite and Pinball/Duel reactions. Launch Pinball deliberately, use both flippers, pause/resume, try nudge/tilt and finish the balls. Leave the game/open help and confirm pause. Try Survivors upgrades and a complete Duel match; check canonical tool destinations.
7. Prepare a guest request with callback and a preferred Mountain-time date. Review the email and copy fallback. Confirm the draft is unsent and time unconfirmed. Exercise invalid email, short issue, missing consent, callback without phone and past-date errors without losing the form.
8. On the actual private Site, sign in, save a clearly labeled test request, refresh, retry without duplication and delete it. Use two disposable authorized identities to verify hosted isolation; SQL isolation tests do not substitute for a live account check.
9. Open Lite with scripts disabled. Check keyboard navigation, focus, Escape/close, mobile overflow and reduced motion. Record actual browsers/devices; a modern-browser Lite test is not an XP-device test.
10. Type a printer model and OS, follow its official page, mark a check tried and inspect the prepared message. Test an unknown model and a similar suffix without an exact match. Test browser-notification, downloaded-file, remote-access and physical-damage cases. Reopen help without losing the case; verify max-length and earlier-note preservation in the request review.
11. In Computer corner, open all eleven apps; move, minimize and maximize windows. Use Notepad, Paint and Calculator, then select RAM/storage/graphics and change presets. Try Internet tabs/history/bookmarks and Personalize; switch appearances while keeping an unsaved note. Confirm the build sketch and part context reach help and a request. Expand/return from the screen and entire workstation.
12. Preview all four screensavers and test idle activation, click/key wake, motion off, reduced motion, hidden tab and leaving the workstation. The site’s contact controls remain usable and inactive animation stops.
13. Explicitly start each vintage guest, inspect the booted interface and issue a harmless input. Test pause/resume, keyboard release, fullscreen and leaving the activity. Reject invalid/oversized local images. Record exact guest/runtime/browser evidence before changing the pending boot-acceptance status.

No step requires sending email, placing a call, creating a calendar event or involving a real customer.

## Local verification checkpoint

The **1.2.0 customer/API suite passes 105 tests**, with zero failures, skips or cancellations. This includes 21 guided-help tests covering all 1,080 topic/OS/browser combinations, exact model matching, mobile notification paths, copied-address restrictions and current-draft request context. Environment/browser tests cover conservative detection, manual overrides, timezone/off settings, bounded tabs/history/bookmarks and real help classification; request tests retain ownership, retry, deletion and truthful receipt checks. These automated results do not establish live sign-in, hosted persistence or guest boot acceptance.

The earlier 1.0.0 checkpoint passed **45 tests**: 15 API/SQL, 14 arcade, 11 Discovery and five settings/form-text tests. The companion validator reported **20 characters, 976 animations, 25,367 frames**, the 507-byte Rust/WASM module and **430 cross-runtime decision checks**. It reconverts ten original ACS inputs and checks animation data, atlas pixels and emitted sound bytes. The Rust core separately passed six native tests at that checkpoint. The [companion audio report](assets/mascots/audio-verification.json) records 176 source sounds, including 78 ADPCM sounds checked against the reference decoder.

The historical 1.1.0 guided-help lane passed **16 tests**, including all 576 then-supported topic/OS/browser combinations, exact model/suffix matching, URL restrictions, hazard prioritization, actual workstation build-context transfer and preservation of all attempted checks at maximum field lengths within the 3,000-character request. Syntax checks passed. The combined 1.1.0 customer/API suite passed **88 tests**. The three canonical game suites passed **16 tests**. Rust source and shipped WASM hashes matched that recorded build; the unchanged native tests remain a CI gate.

Asset integration checks cover seven runtime modules, ten ACS samples, HEAD/GET, binary hashes in both targets, 15 private/source route denials, six traversal/hidden-path denials, the parser license and a real ACS conversion through the built parser. All 17 original-image records and display paths are present. These checks use the real response handler in process without starting another preview listener or simulating authentication.

The customer workflow runs Node tests, companion/compiled-core validation and native Rust tests, then builds Sites and Pages output. The Hub workflow retains technician checks and runs the customer gate before Pages upload. Live browser execution, published headers, CI and hosted account/storage behavior remain release-specific proof.

Run from the repository root with Node 24:

```sh
node --test customer/tests/*.test.mjs customer/server/*.test.mjs
node customer/assets/mascots/validate.mjs
node scripts/build-customer.mjs --pages
```

The managed Sites preview starts `scripts/customer-dev-server.mjs` with `--host`, `--port` and `--strictPort`. Build outputs are task-owned and reproducible; rebuilding preserves unrelated native tools under `dist/tools`.

## Browser acceptance — 1.2.0 preview

Current preview checks exercised the actual page modules:

- Home had no horizontal document overflow at 320, 390, 768, 1440 and 1920 CSS pixels.
- Computer corner was checked at 390 pixels and in its expanded desktop view.
- Companion right-click and Shift+F10 controls remained usable, and website navigation remained clickable through the overlay.
- Opera GX / Windows 11 notification help exposed the correct guide and copyable settings address; copying and the completed-check-to-request handoff passed.
- Switching the workstation from Windows XP to macOS preserved an unsaved Notepad note.

These are preview checks. Current live publication, hosted-account flows and actual guest boots remain pending; no outgoing message was sent.

## Historical browser acceptance — 1.1.0, 2026-11-30, America/Denver

Tested in the managed Chrome preview at 1348 CSS pixels and a 390 × 844 embedded viewport (375-pixel content width after its scrollbar). These checks exercise the real page modules and shipped assets:

- Brother HL-L2350DW + Windows 11: exact official model page, step progression and completed check in the message draft.
- Epson ET-2850 entered in the mobile virtual-printer app: exact page, selected companion in the help header, sticky contact actions and no document horizontal overflow.
- Unknown Epson ET-4850: preserved model and Windows 11, Epson-only official lookup and explicit unverified-model language.
- Chrome/Windows 11 notification case: the exact Settings → Privacy and security → Site settings → Notifications route, with official sources and optional tools visible.
- Gaming preset + RAM: selected part, all build components and a completed check reached the requested-time draft. No request was submitted.
- Calculator `(128+64)*2` returned 384. Notepad saved/reopened text and its test note was cleared. Paint drew through keyboard controls.
- Pipes idle activation and Mystify preview were visibly rendered; keyboard wake, whole-workstation expansion and return were exercised. All four painters pass bounded-renderer tests.
- Clippy was rendered as the Cyber Survivors player; start/pause/resume and live threats worked. Pinball launched and reacted; Packet Duel opened the hand and playable board with the selected companion reaction. These were interaction checks, not full completed matches.
- The real KolibriOS r9913 graphical desktop booted. The minimal FreeDOS 2046/FreeCOM 0.86 guest booted; `VER` returned the shell version and the Type & Enter helper ran `DIR`, listing the seven-file disk. Pause, keyboard capture/release and the in-page fullscreen fallback worked.
- The emulator's initial blocked blob scheduler was replaced by a same-origin worker, retaining the existing `worker-src 'self'` policy. Its actual instruction and display counters then advanced.

The source also includes tested fixes for late lazy-mount lifecycle, stale emulator boots, note-preserving request merges and clipboard fallback, keyboard window/menu control, responsive bubble placement, reduced motion and inactive rendering. No new live two-account isolation, real XP-device, arbitrary local-guest, original voice, or complete game-run claim is made here.

## Final publication receipt

Fill from the actual final release. Pending entries do not imply successful publication.

| Evidence | Final value |
| --- | --- |
| Source release version | **1.2.0**; current-turn live publication remains pending. |
| Source commit | **Pending final commit** |
| Build timestamp and artifact hash/ID | **Pending final artifact** |
| Public customer URL and verified version | **Pending Pages publication/readback** |
| Private Site URL, audience and deployed version | **Pending Sites publication/readback** |
| CI run and result | **Pending final CI result** |
| Desktop and mobile browser/viewport results | 1.2.0 preview: home at 320/390/768/1440/1920, workstation at 390 and expanded desktop; live readback pending. |
| Studio, local ACS import and audio | **Pending final live browser proof** |
| Discovery, all three games and lifecycle | Historical 1.1.0 character/start/play/pause evidence retained; no new complete-match or Discovery completion claim. 1.2.0 automated suites pass. |
| Roaming companion and guided-help request handoff | 1.2.0 preview: right-click, Shift+F10, overlay navigation, Opera GX guide/address copy and completed-check handoff passed; no outgoing message sent. |
| Workstation apps, build context, fullscreen and four screensavers | 1.2.0 preview: mobile/expanded desktop and XP-to-macOS unsaved-note preservation passed. Earlier app/build/screensaver checks remain historical. |
| KolibriOS / FreeDOS boot, input, pause and keyboard release | **Pending 1.2.0 readback**; real desktop/DOS command, pause and keyboard-release evidence belongs to 1.1.0. |
| Hosted sign-in, persistence, deletion and two-account isolation | **Pending final hosted proof** |
| Published parser/ACS MIME and CSP | **Pending final hosted header check** |
| Actual Windows XP device/browser | **Not tested** |
| Native Desktop/Mobile/Rescue parity | **Not established by this release** |
| Remaining external integrations | Direct provider OAuth, staff notifications/calendar, staff inbox and company-domain transition remain unconfigured unless separately verified. |

Guest request drafts include a local text download. Longer encoded drafts keep their complete text available for copying and use a short email link with the recipient and subject only. Nothing is sent or booked by preparing, copying, saving, or editing the draft. Signed-in receipts and hosts are unchanged.

Saved requests keep their full copy or download available on long notes and
use a recipient/subject-only email link in that case. A receipt is still not
sent to staff. An observed account change clears the previous request view
and blocks a late receipt from the prior account. Temporary save failures
under the same account retain the existing draft and retry path. Account
switch checks here use synthetic browser sessions, not customer accounts.
