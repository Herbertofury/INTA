# Customer website overhaul

## Feature traceability

| Priority | Requirement | Status | Evidence or current dependency |
| --- | --- | --- | --- |
| P0 | Inventory original Petz 1–6 and mods | Tested | Read-only scan of 12,193 files. The collection contains 717 toy files representing 424 distinct byte sequences, 721 clothing files, 84 Catz and 76 Dogz breed files, and 77 environment files across editions, copies and mods. Standalone player files, resource DLLs, archives, sounds and graphics are present. These counts do not measure per-game parity. |
| P0 | Native engine in Play with Petz | Published | INTA opens the 1996 Catz engine in a transparent layer over the customer page. Play with Petz is inline between Feedback and Tech toolbox. The original Desktop mode routes clicks and drags to the original engine and starts without registration. |
| P0 | Enhanced supply shelf and Classic UI | Published | The shelf's original bitmap and enhanced controls sit behind the native cat and loose toys. The engine receives pointer presses on foreground sprites even over the caption. Published browser QA dragged the original food dish across the caption, maximized and minimized the shelf, and switched to Classic UI. |
| P0 | Native Dogz 1995 runtime | In progress | The four original modules reach the normal game loop in Chrome. Clicking the original blue ball plays the stock narrated fetch tutorial. The supplied media currently starts in Adoption Kit mode, so retail adoption, physical toy interactions and saves still require verification. |
| P0 | Native Catz II and Dogz II runtime | In progress | Both installations share the 8,662-address WebAssembly engine. Chrome ran the original Brown Water Bowl DLL entry point and reached the next Toyz library. All 20 original Catz II toy modules and 10 breed modules match the retail installer and translate with zero errors. Dogz II media is inventoried. Full play, rendering and saves still require verification. |
| P0 | Native Petz 3 and 4 runtime | In progress | Chrome executed original allele routines from Petz 3, 4 and 4.2. The verified retail Petz 3 and 4 images now translate 16,575 and 17,763 entry points respectively. Main-image startup and gameplay remain open. |
| P0 | Native Oddballz runtime | In progress | Chrome ran the original retail engine, drew its stock splash, loaded 14 resource modules across seven creatures and accepted clicks through all five original introductory screens. The original registration dialog gates hatching. Playpen rendering, audio and saves remain unverified. |
| P0 | All-in-One mode and generation switching | Not started | Launch each verified engine with its own original media and save data. Combining content requires verified compatibility for each file format, behavior, and gameplay interaction before it can be exposed in a combined mode. |
| P0 | Native Catz runtime | Tested | [Catz recompilation](https://github.com/sp00nznet/catz-recomp) and pcrecomp translate the original executable and libraries ahead of time to WebAssembly. Chromium ran the original adoption flow, original animations, and the original red yarn interaction. The active website overlay used the original renderer's desktop backdrop capture with transparency. |
| P0 | Native Petz 5 runtime | In progress | The supplied retail revision has been qualified for [Catz 5 recompilation](https://github.com/syleront/catz5-mac). The strict native build reached the original Adoption Center and played original audio in Chrome. After the coordinate fix, both Pick a Pet buttons received browser pointer input at the expected game positions, and the breed menu still failed to open. Adoption, toy interactions, saves and the full media library remain open. |
| P0 | All original behavior and content | In progress | Chromium verified original adoption, sound playback, General Options, and manual camera export of the engine's BMP. The 15 retail shelf objects are listed below. Full original toy behavior, care, menus, automatic photo export and playpen backgrounds remain open. The supplied Petz 5 ISO contains the original installer. Its flattened extraction includes 157 toys, 187 clothing files, 16 environments and 58 WAV files. |
| P0 | Saves and custom content | In progress | Chromium verified that the original engine adopted a Sophisto named Juniper and restored the same guest profile after a reload. The site stores Catz guest profile writes in IndexedDB. Import and export of custom pets, breeds, toys and scenes remain pending. |
| P0 | True companion overlay and shared Petz state | Published | The original browser runtime draws transparent desktop frames over the live INTA site. Navigation continues during play, and Clippy remains available. Chromium also tested switching the live engine from the site into its playpen, entering browser fullscreen, and bringing the same Catz back onto the site. |
| P1 | Screensaver browsing, filter, favorites, preview and fullscreen | Tested | Browser QA loaded 3D Pipes in its preview, entered fullscreen, removed the frame on Stop, and retained a favorite. INTA's existing idle previews are authored canvas recreations. The lab accepts visitor-owned Windows guest disks for running original executables and their settings. |
| P1 | Complete original collections and configurations | Technically blocked | Original Windows and After Dark executables require compatible guests and distribution rights. [RetroSavers](https://github.com/andrakis/RetroSavers) is a native Windows recreation. [Windows NT SDK samples](https://github.com/ecumber/winnt4sdk-screensavers) require native execution. [After Dark CSS](https://github.com/bryanbraun/after-dark-css) is a separate recreation. Playlist, random rotation, multi-monitor, wallpaper and diagnostics remain open. |
| P2 | Genuine operating system execution in the browser | Implemented | FreeDOS and KolibriOS use bundled v86. The browser can boot compatible raw images and optional ISOs. JSLinux, DistroSea and Infinite Mac open their own environments on their own sites. The INTA practice desk remains labeled as a browser recreation. |
| P2 | Windows XP, 7, 10, 11 and broad OS coverage | Technically blocked | No approved Windows guest images or streamed Windows desktops were available. Recent desktop Windows requires a separately provisioned VM host. OS discovery, persistent snapshots beyond local disk export, comparisons, and broader editions and recovery environments remain open. |
| P3 | Consistent customer site and both deployments | Published | The ChatGPT site and GitHub Pages both report customer build `1.4.5` and source revision `6bd7175ddfd1d20da923005245ce71a2394b7922`. Chrome launched original Catz on both hosts. The 145 customer tests passed. |
| P3 | Character-specific ACS speech | Tested | [Issue #112](https://github.com/Herbertofury/INTA/issues/112) tracks original SAPI4/TruVoice and lip-sync parity. Companion Studio has 20 character profiles, per-character device voice settings, previews and captions. Clippy and Merlin were verified with available installed voices. |
| P4 | Customer problem recording and technician reopen | Not started | Existing support forms and guide handoffs remain available. Real-device sharing, recording, annotations, case evidence, consent and technician access are pending. |
| P5 | Repair labs and further virtualization | Not started | Desktop and Rescue integration, fault injection, mounting, session sharing, technician workflows, automation, Wiki integration and additional platform coverage remain pending. |

## Original installation inputs

- Petz 5 uses the original x86 v5.00.01 disc installer. The two ISO copies are identical. The disc specifies Windows 98, ME, 2000 or XP, with DirectX 8.1, and can require the disc while running.
- The collection includes an installed Petz 3 tree. The Petz 4 mods folder includes a staged v4.2 tree with both current and backup executables. Those variants differ and require separate verification.
- The original media stays in the read-only collection. Toolchain work consumes selected copies as local build inputs.

## Original 1996 retail supply shelf

The original CATZDLL registers fifteen retail objects. The camera and adoption-kit basket are separate controls. Help omits Flea Spray and Mouse Hole, both of which are present in the original shelf.

- Paint Brush and Bucket, Spray Bottle, Flea Spray, Catnip.
- Cat Dancer, Ball of Yarn, Jingle Ball.
- Cheese, Squeaky Toy, Hair Brush, Fish Treats.
- Food Dish, Water Dish, Mouse Hole, Milk Bottle.

Browser tests dragged fourteen objects out of the shelf and confirmed the Mouse Hole cover setting. The drag test measures the original objects appearing at their destinations. Their individual effects on the pet still need separate testing.
