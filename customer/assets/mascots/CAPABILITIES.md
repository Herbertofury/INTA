# Classic companions: sources and actual browser capabilities

Reviewed 2026-12-01. This is an INTA website adapter, not Microsoft Agent's COM
server, a Windows shell assistant, or a native GameSync client.

## What was examined

The requested [TMAFE home](https://tmafe.com/) links original character ACS data,
Microsoft Agent Character Editor (MACE), Microsoft Agent Scripting Helper (MASH),
Universal Character Scripting Helper (UCSH), AgentPatch, and desktop rewrites.
[BonziBUDDY's page](https://tmafe.com/bonzibuddy/) and its
[download description](https://tmafe.com/bonzibuddy/download) describe a Windows
desktop application with animation, speech, appointments, browser/download
integration, and MSH script execution. These applications are reference products;
INTA does not install their executables or imply their entire behavior is present.

[UCSH](https://tmafe.com/ucsh) describes character/animation previews, speech,
movement, gestures, balloons, sizing, idle/sound controls, presentation scripts,
and a desktop IDE. Its system requirements include Windows/.NET/Microsoft Agent.
[TMAFE packs](https://tmafe.com/packs) list hundreds or thousands of archival
characters, including an Office pack. INTA's 20-character selection covers the
canonical Agent/Office/XP roster below plus Bonzi and archived Einstein; it does
not claim to contain every community upload or beta/Actor-only variant.

The behavioral reference is Microsoft's
[Character Object Methods](https://learn.microsoft.com/en-us/windows/win32/lwef/character-object-methods),
[Animating a Character](https://learn.microsoft.com/en-us/windows/win32/lwef/animating-a-character),
and [Agent States](https://learn.microsoft.com/en-us/windows/win32/lwef/agent-states).
Those describe authored Show/Hide states, directional gestures/movement,
asynchronous requests, animation queues and idle states. INTA implements the
website-safe subset explicitly listed below.

## Shipped roster

| Group | Characters | Data provenance |
| --- | --- | --- |
| Original Microsoft Agent quartet | Genie, Merlin, Peedy, Robby | First three pinned Clippy.JS; Robby original ACS from TMAFE |
| Office assistants | Clippy, Dot, F1, Genius, Links, Mother Nature, Office Logo, Rocky | Clippy.JS plus original Office ACS |
| Regional Office assistants | Kairu, Saeko, Monkey King | Original ACS, including canonical Kairu GUID D63AAF4C-119C-11D2-8727-0000F8759339 |
| Windows XP Search | Rover, Earl, Courtney; Merlin also selectable | Rover Clippy.JS; Earl/Courtney original ACS |
| Other requested archive characters | Bonzi, Einstein | Bonzi Clippy.JS; Einstein archive ACS with five authored animations |

Genius and Einstein are distinct supplied assets. Earl is the surfing XP Search
character, not Office 97's turtle Actor. Microsoft Actor `.ACT` is a different
format. Office 97-only characters such as Hoverbot, PowerPup, Scribble, and Will
are not presented as ACS characters or approximated with unrelated artwork.

The Office ACS files contain names in multiple languages; the parser preserves
the first recorded source name, while the built-in chooser uses a consistent
English label. GUIDs, source URLs, hashes and conversion outputs are recorded in
`provenance.json`. Original frame geometry/pixels are used, not recreated sprites.

## Capability matrix

| Capability | INTA website status | Exact boundary |
| --- | --- | --- |
| Original frames and transparency | Implemented | Source images, offsets, palette and transparency composited into local PNGs |
| Authored animation list | Implemented | All animations in each shipped source are selectable in the studio |
| Frame durations, weighted branches, exits | Implemented with finite guard | Durations bounded 16–2,500 ms; loops bounded 400 steps / 12 seconds |
| Named states and return animations | Implemented for ACS imports | Showing/Hiding, gesture/movement and idle states; return chain bounded |
| Sequential animation requests | Implemented | Bounded 24-request queue; immediate cancellation; opted-in speech completes before next action |
| Show / Hide | Implemented | Authored entrance/exit where available; immediate resting/hiding with reduced motion |
| MoveTo / GestureAt | Implemented inside site scene | Character cannot move outside the website or control other windows |
| Speak / Think balloons | Implemented | Local text, separate bubble appearance; plain text only |
| Character sound effects | Implemented, opt-in | Source PCM/MP3 plus real Microsoft ADPCM→PCM conversion, user interaction required |
| Character voice profiles | Device-dependent, opt-in | 20 character profiles, ACS locale and tuning where available, and browser-local settings for installed voice, language, speed, pitch, volume, and captions |
| Original SAPI4/TruVoice voice identity | Not implemented | Requires separately licensed desktop components or a voice service |
| Phoneme-accurate mouth lip-sync | Not implemented | Mouth metadata retained, but browser speech has no reliable phoneme timeline |
| Finite idle reactions | Implemented, optional | Two scheduled reactions per context/interaction; no endless idle polling |
| Right-click and keyboard menu | Implemented | Shift+F10, menu arrows, Escape, native select/input controls |
| Character switching and animation editor | Chooser/player implemented | Runtime selection and preview; no editing/compiling raw ACS art |
| Local ACS import | Implemented | Web Worker required; up to 16 MB; aggregate work/memory bounds; no upload; in-memory until reload |
| Remote arbitrary ACS URLs | Not exposed | Shipped same-origin files or explicit local picker only |
| MASH / UCSH / VBScript execution | Not implemented | Website never executes arbitrary desktop scripts or downloaded EXEs |
| ACF / ACA streaming character format | Not implemented | Local ACS version 2 format only |
| Microsoft Actor ACT / office beta formats | Not implemented | Distinct formats, no false ACS equivalence |
| OS speech recognition, global input | Not implemented | No microphone, global key hooks, desktop search or COM automation |
| Email / call / appointment help | Implemented as site actions | Real mailto/tel and INTA scheduling flow; no automatic messages |
| Native shared behavior core | Implemented | Rust/WASM and native CLI share eligibility/context/action/request decisions |
| Native client parity / ACS compiler in Rust | Not claimed | Public JS binary parser plus original browser adapter; no private source copied |

## Parser and conversion tool

The selected public source is [vivify](https://github.com/kbennett2000/vivify),
pinned `e55dfbf429be3c40cf9860d96741c6a5c884d4c4` (repository last push June 2026).
Its `packages/acs` implements a browser-safe ACS reader and `acs2bundle` CLI.
INTA vendors only the four MIT parser modules required for binary data decoding,
retains their original TypeScript and license, erases types to browser JavaScript,
and adds bounds for imported data. INTA's converter emits the existing local
animation-data contract so the renderer and genuine Rust behavior core remain
shared. A Node Buffer/view issue was prevented by converting inputs into an
owned Uint8Array before parsing. No Windows EXE/installer was run.

Other tooling reviewed included MACE and MASH (Windows authoring/scripting),
Double Agent (native runtime/editor reference), and UCSH (modern desktop script
and presentation tooling). Their complete application behavior is not copied.

Microsoft's [WAVEFORMATEX documentation](https://learn.microsoft.com/en-us/windows/win32/api/mmeapi/ns-mmeapi-waveformatex)
describes Microsoft ADPCM's coefficient data. The original INTA PCM decoder
preserves sample rate/channel count; decoded samples are compared against FFmpeg
for the shipped compressed sounds. The original compressed bytes remain in ACS.

The optional reference test report `audio-verification.json` records 176 matching
sounds across the ten ACS conversions, including 78 Microsoft ADPCM tracks.
Decoded audio follows each source WAV's declared sample count, excluding codec
padding that is not part of the sound. The shipped validator also mutates valid
ACS data into excessive frame counts and duplicated large sound references and
confirms rejection before those data can expand without bounds.

## Rights and provenance

The parser's MIT license applies to its code. Clippy.JS's MIT notice likewise
does not relicense Microsoft/BONZI character art, names, voices or sounds. Archive
availability alone is not a copyright grant. Existing attribution remains and
every additional artifact has a source URL and SHA-256. INTA does not claim the
characters as original artwork or suggest Microsoft/BONZI endorsement.
