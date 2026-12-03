# Time Capsule acquisition and playback

This checkpoint implements the shared monitor playback lifecycle for [#125](https://github.com/Herbertofury/INTA/issues/125) and [#130 T037](https://github.com/Herbertofury/INTA/issues/130). The four existing built-in monitor renderers are Pipes, Starfield, Mystify and Flying words. The existing Screensaver Studio remains available through its original entry point. No video entry is registered until an original source and a browser rendition pass qualification.

## Original source inventory

### The Mind’s Eye

The Museum of Arts and Design identified its screening of Jan Nickman’s original 1990 film as 40 minutes. Original commercial sources include the Miramar VHS and Image Entertainment LaserDisc ID8530MM. Director Jan Nickman identifies his YouTube upload as a full-length transfer from the digital master. The platform delivers its own rendition. Seek the director’s master file or the exhibition copy first, then a documented transfer of the original LaserDisc. No source file was visible in the owner’s INTA Site Assets folder. [Director’s upload](https://www.youtube.com/watch?v=M7bmz3iBRHc), [Exhibition listing](https://madmuseum.org/events/minds-eye-and-beyond-minds-eye), [original release announcement](https://www.worldradiohistory.com/Archive-All-Music/Billboard/90s/1992/Billboard-1992-01-04.pdf#page=46), [LaserDisc identification](https://ctlgs.org/c/homevideo/company/9363/image-entertainment/).

### Animusic HD

The creator confirms a 2010 Blu-ray edition. Its nine requested tracks are Pipe Dream, Starship Groove, Pogo Sticks, Resonant Chamber, Cathedral Pictures, Pipe Dream 2, Fiber Bundles, Gyro Drums and Heavy Light. The INTA Site Assets Animusic HD folder currently exposes a 1,271-byte description. Track durations, original picture cadence and the described MKV codecs remain unverified until the files or creator export are available. Seek the original renders and lossless masters, or the authorized 2010 Blu-ray digital transfer. [Creator channel](https://www.youtube.com/channel/UCZVCuKveehUdmu5PV2p59VA), [SIGGRAPH creator credit](https://history.siggraph.org/wp-content/uploads/2021/05/SVR-Issue-138-2001-Electronic-Theater.pdf#page=9), [disc track inventory](https://musicbrainz.org/release/1fd8cfb2-5d76-41d0-ad57-29a4f9455328/disc/1).

### DK Eyewitness

The 39-episode acquisition checklist is grouped by season. Confirm the original US and UK narrations and source cut against the media and original distribution documentation before selecting renditions. Preserve opening and closing credits in each episode and prepare a separately playable opening from a verified master. The listed 49-second official trailer has not been established as the requested opening.

- Season 1. Amphibian, Bird, Cat, Dinosaur, Dog, Elephant, Fish, Horse, Insect, Jungle, Reptile, Shark and Skeleton.
- Season 2. Ape, Arctic and Antarctic, Butterfly and Moth, Desert, Mammal, Pond and River, Prehistoric Life, Rock and Mineral, Seashore, Shell, Tree, Volcano and Weather.
- Season 3. Bear, Flight, Human Machine, Island, Life, Monster, Mountain, Natural Disasters, Ocean, Planets, Plant, Sight and Survival.

The official Dailymotion account API returned 26 episode-length listings and one trailer. Its public player metadata advertises HLS. Direct requests to the advertised playlists for Jungle, Horse and Planets returned HTTP 403, so the stream qualities were not measured. Thirteen episodes are absent from the channel’s listing: Amphibian, Dinosaur, Fish, Shark, Ape, Arctic and Antarctic, Desert, Seashore, Shell, Volcano, Weather, Bear and Island. Seek the original DK/BBC delivery package or original disc releases, reconcile all 39 titles, and record any different regional cuts. [Official Eyewitness channel](https://www.dailymotion.com/user/eyewitnesschannel), [publisher videotape bibliographic record](https://natlib.govt.nz/records/22049387?search%5Bpath%5D=items&search%5Btext%5D=Eyewitness+explorers), [DVD edition records](https://lib.psdschools.org/Library/SearchResult?action=simple&c=c&k=Eyewitness+DVD.&l=All&t=Series), [provisional episode checklist](https://thetvdb.com/series/eyewitness-1994/allseasons/official).

## Qualification and delivery

Record the source edition, file path and SHA-256, picture and audio stream metadata, full-decode result, original intro and credits, derivative checksum, caption provenance, and runtime URL for every published title. Retain the unmodified originals in approved private storage. Compare playback against the best original copy before selecting the browser derivative. Use a host that supports the verified media MIME types and byte-range reads for both customer surfaces. The deployed customer CSP currently permits same-origin media. If an approved external host is selected, add only its exact verified origin to the policy and confirm seek and header behavior on both deployments.

Acquisition and authentic video playback remain open. Browser validation of the classic screensaver path does not satisfy the video, emulation, or performance release gates.

## Browser evidence

Local Chrome verification exercised all four canvas renderers with changing pixels, the monitor dropdown and desktop folder, transport controls, return by pointer and Escape, and preservation of an unsaved Notepad draft. Homepage verification advanced the browser clock through the original idle delay, confirmed that a wake key was consumed without opening the desktop, and checked the dialog exclusion, disabled mode and saved timeout/CRT preferences after reload. The player and monitor controls passed at a 390 CSS-pixel viewport. No video, guest-desktop fidelity, physical-device performance or complete release gate is claimed by this run.
