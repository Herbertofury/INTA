# INTA living-computer source review

Reviewed 2026-11-30 for the customer Site lane. These are primary project sources,
with implementation choices distinguished from reference material. Existing
INTA ACS conversion, character assets, Rust/WASM behavior core and game engines
remain canonical; this review does not propose replacing them with a second
parallel mascot or game runtime.

## Best component matches

| Source | Verified capability / license | INTA use |
| --- | --- | --- |
| [vivify](https://github.com/kbennett2000/vivify) | MIT engine; raw ACS parser and `acs2bundle`; queued show/play/speak/moveTo/gestureAt/stop; browser voice by default. Character and authentic-voice files are separate assets. | Preserve the existing parser integration and converted catalog. Put the same character renderer on the whole-page interaction layer and reuse its frames in the games. Authentic TruVoice requires a separate helper and is not browser-only. |
| [MSAgentJS](https://github.com/azayrahmad/ms-agent-js) / [asset documentation](https://github.com/azayrahmad/ms-agent-js/blob/main/docs/assets.md) | MIT code; draggable/right-click agents; text input, lists, checkboxes and buttons inside balloons; Shadow DOM; optimized WebP atlas/WebM sound. Its README still lists more advanced 2.1 behavior as future work. | Reference for accessible interactive balloons and optimized assets; do not add another runtime. Attach step lists, source links, Message INTA and Schedule actions to the current dialogue. |
| [ClippyJS](https://github.com/pithings/clippy) | MIT code; modern ESM, moveTo/gestureAt, pause/dispose, streamed speech; ten built-in characters. Character artwork retains its original ownership. | API reference for movement and interrupted animation queues; existing INTA catalog is broader. |
| [TMAFE](https://tmafe.com/) / [UCSH](https://tmafe.com/ucsh) / [BonziBUDDY](https://tmafe.com/bonzibuddy/) | Primary archive/community: ACS characters, animation previews, speech, gestures, idle behavior, character scripting, screen effects and tours. Desktop utilities have their own requirements and are not web libraries. | Character provenance and behavior reference. Do not imply a Windows executable is a browser component. |
| [v86](https://github.com/copy/v86) / [embedding example](https://github.com/copy/v86/blob/master/examples/basic.html) | BSD-2-Clause x86 emulator with a Rust/WebAssembly core and JS browser adapters. BIOS and guest programs retain separate licenses. | Actual optional PC emulation, loaded only when launched; small FreeDOS guest. This is distinct from the recreated XP-style web desktop. |
| [XP.css](https://github.com/botoxparty/XP.css) | MIT semantic-HTML CSS; no JS runtime. | Faithful window/control details, scoped to the computer screen; preserve readable customer-site typography outside it. |
| [WinXP](https://github.com/ShizukuIchi/winXP) | MIT code; draggable/resizable windows, taskbar, app launcher, Paint, Notepad, Minesweeper and Webamp integrations. Windows artwork is separate. | Desktop interaction reference. It is a browser recreation, not Windows emulation. |
| [daedalOS](https://github.com/DustinBrett/daedalOS) | MIT code; file explorer, persistent windows, taskbar, app/OS integrations, worker-based optional wallpapers. | Reference for per-app lifecycle, persistence and fullscreen; avoid replacing the compact customer site with the entire desktop stack. |
| [3D Pipes](https://github.com/1j01/pipes) | MIT; Three.js recreation with collision avoidance, dissolve and period easter eggs. | Strongest directly reusable classic screensaver. Lazy mount, pause when hidden, dispose its renderer when closed. |
| [JS Paint](https://github.com/1j01/jspaint) / [Webamp](https://github.com/captbaritone/webamp) | MIT code; detailed Paint recreation and Winamp 2 player with skins. | Optional substantial desktop applications. Load only on opening an app; keep sound opt-in and source credits. |
| [PC Configurator](https://github.com/CoolZero21/pc-configurator) | MIT; React/Three.js component selection, specification comparisons, local build save/export. | Reference for selecting and inspecting hardware. Preserve one INTA build model shared by the visible parts and the support request. |
| [PC Builder Simulator](https://github.com/TOR50/pc-builder-simulator) | MIT; socket, memory-type, form-factor and power checks; SVG case view. | Reference for compatibility explanations. Its synthetic benchmark and price figures are not measured performance or live quotes. |

## Encarta and educational-world direction

[Encartopedia '95](https://github.com/t3hprofit/encartopedia) is a particularly close
visual reference: atlas, timeline, linked articles, multimedia gallery, guided
search and MindMaze. No repository license was visible in the reviewed tree or
README, so it is a design reference rather than a code dependency.

[Modern Encarta / World Explorer](https://github.com/mqfarooqi1/encyclo) has
Apache-2.0 code, separately licensed article text and explicit source records.
Its useful pattern is a discoverable learning world with short explanations,
related topics and visible evidence. INTA's own subject is the customer's
computer: a component opens its role, common symptoms, applicable first checks
and a service handoff containing the selected part.

[PC Digital Twin](https://github.com/hajaralhadaris/PC-Digital-Twin) and
[Inside the PC](https://github.com/ddaehling/pc-hardware-explorer) demonstrate
exploded assemblies, component inspection, isolation and guided disassembly.
No repository license was visible for either reviewed tree. They are interaction
references, not copied implementations. Likewise [98.js](https://github.com/1j01/98)
explicitly calls itself source-available and not yet licensed; its separately
licensed [Pipes](https://github.com/1j01/pipes) project is reusable.

## Actual emulator acquisition evidence

The upstream [v86 demo](https://copy.sh/v86/) identifies FreeDOS as an open-source
floppy guest and lists its compressed transfer around 0.6 MB. A HEAD request from
this workspace returned HTTP 200 and an uncompressed Content-Length of 737,280
bytes for [the supplied image](https://i.copy.sh/freedos722.img). The archived
[image-source repository](https://github.com/copy/images) identifies
[FreeDOS](https://www.freedos.org/) as its origin. Review the bundled guest
programs' licenses before redistributing a complete disk; the emulator's BSD
license does not cover them.

These upstream runtime URLs also returned HTTP 200 during the review:

- [Browser adapter](https://copy.sh/v86/build/libv86.js)
- [WebAssembly CPU](https://copy.sh/v86/build/v86.wasm)
- [SeaBIOS](https://copy.sh/v86/bios/seabios.bin)
- [VGA BIOS](https://copy.sh/v86/bios/vgabios.bin)

No cross-origin allow header was observed for those upstream hosts, so local,
versioned assets are preferable to cross-origin fetch at visitor runtime. Pin
the exact source revision, binaries and license notices; HEAD success is not
proof that the guest booted. The [upstream minimal example](https://github.com/copy/v86/blob/master/examples/basic.html)
sets a text/canvas screen container, BIOS paths, WASM path, 32 MiB guest RAM and
2 MiB VGA RAM. For the floppy guest use its `fda` image setting. Boot only after
an explicit action, support stop/resume/reset, release resources on disposal,
and keep keyboard capture inside the focused emulated screen.

## Integration and quality boundaries

- The normal desktop, component explorer and support actions should work before
  any emulator download. Label the XP-style interface as a web desktop and the
  FreeDOS app as actual emulation; do not claim it boots Windows XP.
- One current character selection feeds the page assistant, Survivors avatar,
  Pinball guide and card-game coach. Decode only that character, and draw game
  frames from the game's own clock rather than starting another animation loop.
- Idle screensavers stay inside the monitor, dismiss immediately on input, and
  never interrupt a form, active game, open help dialogue or real service work.
- Hidden/paused modules schedule no animation frames; motion and audio choices
  remain independent, with keyboard, touch and reduced-motion support.
- A successful UI demonstration cannot diagnose the visitor's actual PC. The
  selected simulated component, app and typed symptoms form a support brief;
  users retain visible Message INTA and Schedule actions throughout help.

## Firmware and source verification

Both local firmware files match v86 commit
[`b8a39b11dd2076870699e6cac053556271b9bfab`](https://github.com/copy/v86/tree/b8a39b11dd2076870699e6cac053556271b9bfab/bios).
That commit’s build script pins **SeaBIOS 1.16.2**, source commit
[`ea1b7a0733906b8425d948ae94fba63c32b1d425`](https://github.com/coreboot/seabios/tree/ea1b7a0733906b8425d948ae94fba63c32b1d425).
The guest boot banner independently identifies the same system-BIOS version.
The VGA file is **SeaVGABIOS**, compiled from the same tree; it is not the
separate Bochs VGA BIOS distributed elsewhere in v86’s repository. Both use
LGPLv3, with individual file notices retained. The website includes the full
LGPLv3 and incorporated GPLv3 texts, the complete pinned source archive, and
v86’s matching firmware build config and script beside the binaries. Their
byte counts and SHA-256 digests are in `assets/emulator/provenance.json`.

The sole local v86 runtime patch moves its scheduler’s worker body from a blob
URL into `v86-scheduler.js`, served from the same origin. This keeps the existing
`worker-src 'self'` policy and preserves the actual CPU implementation. The
original and modified runtime hashes are recorded separately.

## Final guest selection and validation

The final FreeDOS guest is a **minimal INTA-assembled FAT12 disk**, not the mixed
historical demo disk. It contains only the official [kernel 2046 release](https://github.com/FDOS/kernel/releases/tag/ke2046)
and [FreeCOM 0.86 release](https://github.com/FDOS/freecom/releases/tag/com086),
plus original startup/help text and a license copy. Matching complete source
archives are served beside the disk; its boot sector was installed by the
matching official SYS utility. Actual x86 boot reached the INTA welcome and
`A:\>` prompt. Component/archive/file hashes and assembly instructions are
recorded in the emulator asset directory. This avoids redistributing unrelated
games and demos whose exact source bundle was unavailable in the old image.

The unchanged KolibriOS image identifies SVN revision 9913 (13 Apr 2023).
That maps to the official [source commit d23a080c9905e806ba2998de4d2bbd3d6369498b](https://github.com/KolibriOS/kolibrios/tree/d23a080c9905e806ba2998de4d2bbd3d6369498b).
A direct complete source-archive link, local GPL2 text and original build/readme
files accompany the guest. Individual programs retain their source-tree terms.
The full archive is an on-demand upstream source download, not a page-load
runtime dependency. The root integration reviewer independently observed the
actual 1024×768 graphical desktop in the browser after correcting the v86
scheduler's worker URL for the site's existing CSP.

### Shared activity portraits
`assets/activity/portrait-atlas.webp` is an original generated macro
still-life sheet made for INTA: a translucent violet plus key, a cyan-lit
envelope, a socket wrench and an amber desk lamp. The four quadrants are
displayed as circular portraits using CSS, with separate glass effects.
It carries no visitor images or content and no ModHold code or artwork.

### Windows 11 and Outlook practice

This is an independent browser exercise, not Windows, Outlook, or a signed-in
mail client. Microsoft names identify the real UI discussed in the training;
the shell does not use Microsoft product marks, official wallpaper, or
redistributed support screenshots.

- [Microsoft’s taskbar and Quick Settings guide](https://support.microsoft.com/en-us/windows/experience/personalization/customize-the-taskbar-in-windows) grounds the centered taskbar, Start and the right-side Quick Settings affordance.
- [Microsoft’s Outlook version guide and screenshots](https://support.microsoft.com/en-us/outlook/getstarted/what-version-of-outlook-do-i-have) and [Getting Started with new Outlook](https://support.microsoft.com/en-us/outlook/getstarted/getting-started-with-the-new-outlook-for-windows) ground the folder list, sample inbox and reading pane. The official imagery stays on its source site and is linked for comparison.
- [Microsoft Fluent System Icons, MIT](https://github.com/microsoft/fluentui-system-icons/tree/a3de63245b4fa49c30e20d9838593a105affe774) provides the actual unmodified generic SVG icon assets, not branded product icons. The vendored directory contains the upstream Microsoft copyright/license and exact per-file source URLs.
- All Inbox/Outbox records and File Explorer items are synthetic. The exercise does not open a real account, send mail, inspect files, or change network settings.
- The blue folded desktop wallpaper is original INTA artwork, generated as a right-weighted blue sculpture with a dark left side for legible shortcuts, then optimized to a 1280×720 WebP.
