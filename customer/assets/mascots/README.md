# INTA companion assets

These are source-derived frame maps and animation/sound records for twenty classic
characters. They are fetched only after the visitor selects the character; sound
records load only when the visitor enables sounds and interacts.

Source: [Clippy.JS](https://github.com/clippyjs/clippy.js), pinned to commit
`8bfd1f92c725c6bc3a435d538a77c3302b327c08`. The `clippy.ready` and
`clippy.soundsReady` JavaScript wrappers were converted to inert JSON. PNG sprite
sheets and embedded MP3 audio are preserved. `provenance.json` records source
hashes and original byte counts. Ten additional characters are decoded from
actual ACS files in the [TMAFE archive](https://tmafe.com/search). Their source ACS,
hashes, extracted animation tables, and sounds are retained here. The complete
inventory and limitations are in [CAPABILITIES.md](CAPABILITIES.md).

The upstream MIT license covers the upstream JavaScript/CSS code only. Character
art, sounds, names, and trademarks remain property of Microsoft and their
respective owners; they are not represented as original INTA artwork or relicensed
under MIT. See `MIT-LICENSE.txt` for the original notice. INTA is not affiliated with
or endorsed by Microsoft. TMAFE's Windows applications are not installed or
executed. The pinned MIT-licensed vivify binary reader runs locally as a data
parser; character files cannot run executable scripts in this adapter.

The INTA browser adapter in `../../mascot.js` is an original implementation. It
uses the same public animation-data contract as the GameSync Clippy adapter;
private extension code is not redistributed. This adapter preserves overlay
layers, authored frame durations, weighted branches, audio cues, and rest poses.
Persistent source loops are explicitly bounded and settle to a rest pose; hiding
the tab, disabling motion, scrolling out of view, or disposing the companion
clears its animation timers and stops audio.

Behavior decisions run in the real dependency-free Rust/WASM module built from
`native/inta-companion-core`. Its `companion-core.build.json` records the compiler,
source and binary hashes, native unit tests and CLI checks. The DOM adapter keeps
an equivalent JavaScript path for browsers without WebAssembly; `data-runtime`
and `getState().runtime` report the active path. The validator checks both against
the same decision cases. The Rust core remains the shared source of behavior
decisions. Binary ACS decoding is a separate, MIT-licensed public compatibility
adapter; it is not represented as a Rust parser or a port of private code.

## Browser API

```js
import { mountMascot } from './mascot.js';
const companion = mountMascot({
  container: document.querySelector('#companion'),
  settings: { enabled: true, character: 'clippy', motion: true, voice: false, sounds: true, hints: true, idleReactions: true, size: 'normal' },
  onAction(action) { navigate(action); }
});
await companion.ready;
companion.setContext('schedule');
companion.speak('Choose a time that works for you.', 'Explain');
companion.play('Congratulate');
companion.setSettings({ character: 'merlin' });
await companion.sequence([
  { type: 'show' },
  { type: 'play', animation: ['Greet', 'Greeting', 'Wave'] },
  { type: 'think', text: 'Let me think for a moment…' },
  { type: 'speak', text: 'Ready when you are.' },
]);
await companion.importCharacter(fileInput.files[0]); // local-only .ACS, up to 16 MB
companion.destroy();
```

Import `mascot.css` once. The mount is in document flow and does not create an
overlay across the page. Context keys: `home`, `services`, `schedule`, `contact`,
`games`, `account`, `success`, `remote`. `setContext(key, optionalText)` accepts a
specific accessible message. `setSettings` merges settings. `getSettings`,
`getState`, `animations`, `hasAnimation`, `play`, `stop`, `pause`, `resume`,
`moveTo(x,y,animate=true)`, `gestureAt(viewportX,viewportY)`, `think(text)`,
`show(emitSettings=true)`, `hide(emitSettings=true)`, `enqueue(action)`,
`sequence(actions)`, `openStudio()`, `importCharacter(File)`, and `destroy`
complete the adapter API. `play` respects active authored transitions; `enqueue` and `sequence` preserve
request order, with a maximum of 24 queued requests. Stop, pause, disable, view
changes and destruction cancel the queue. Movement is bounded inside the
companion's scene. Size is `small`, `normal` or `large`. Reset is keyboard
accessible. The studio and native file picker are also exposed through More.
The studio includes a synchronized preview of the same current sprite frame;
there is no second animation scheduler. Queued speech waits for the opted-in local
utterance to finish, with a 45-second upper bound and immediate cancellation.

Idle reactions use two finite, one-shot timers per context/interaction (16 and 28
seconds), then cease. They never run a polling loop or per-frame idle loop.
Disabling idle reactions or motion, reduced-motion preference, a hidden tab, or
pausing cancels them. Authored animation loops remain bounded to 400 steps and
12 seconds. Show/hide use the character's authored entrance/exit when motion is
allowed. Original character sounds are enabled by default after interaction; saved mute is preserved. Browser voice remains opt-in.

ACS frame layers are stored front-to-back and composited in reverse order, as specified by the [MSAgent file-format reference](https://uploads.s.zeid.me/ms-agent-format-spec.html). Named returns, exit branches, and no-return poses follow the [Microsoft Agent editor guidance](https://learn.microsoft.com/en-us/windows/win32/lwef/creating-animations#assigning-a-return-animation). The interruption boundary was compared with [Double Agent’s SequenceAnimationExit](https://sourceforge.net/p/doubleagent/code/HEAD/tree/source/trunk/Core/AgentStreamInfo.cpp).

`pause()`/`resume()` apply a transient activity pause and never change the visitor's
saved motion preference. `setRequestState('edit'|'review'|'open'|'confirm'|'fail'|'reset')`
updates the shared request state machine. Call `review` for a completed request
summary and `open` for a mail-client handoff. Only call `confirm` after an actual
host confirmation; opening a mail client does not confirm delivery. Entering the
schedule context automatically begins a draft.

Navigation calls `onAction(action)` or, when no callback is supplied, dispatches
`inta:action` with `{ action, source: 'companion' }`. Phone/email shortcuts are real
`tel:`/`mailto:` links, avoiding duplicate navigation. Visitor changes in the
companion menu dispatch `inta:companion-settings` with the complete settings.
The host owns persistence and restoring a disabled companion. Events additionally
carry `imported` and `importedName`; `getState()` reports them too. A local import
stays in memory and is never uploaded or persisted. While imported, ordinary host
settings changes should omit `character`; explicitly passing a built-in character
removes the import, even when it is the previous built-in selection.

Use `data-mascot-hint="A useful explanation"` on controls for optional hover hints.
All advice is local, deterministic text; the helper does not claim to be a remote
technician or generative AI service. Voice is opt-in and uses an available local
English browser voice only. No microphone permission is requested.

## Verification

Run `node customer/assets/mascots/validate.mjs` from the repository root to verify
the character records, PNG frame bounds, sound references, required idle frames,
branch selection, settings normalization, queue cancellation, and source hashes.
The same validator parses every retained ACS again and compares its complete
animation JSON, every composed pixel row, and each emitted sound byte. Exercise the
live browser for speech, menu focus, keyboard use, dragging, reduced motion,
character changes, tab/viewport visibility and unmount cleanup.

## Rebuild an ACS character

```sh
node customer/assets/mascots/convert-acs.mjs input.acs customer/assets/mascots/character-id
node customer/assets/mascots/validate.mjs
```

The converter uses Node >=22 with no npm dependencies. It composites the authored
indexed images into transparent PNG cells and preserves frame duration, branch,
exit, return-animation and named-state data. Embedded PCM WAV stays byte-for-byte
original. Microsoft ADPCM WAV is decoded to PCM at its original rate and channel
count for browser compatibility. Original sound bytes remain in `source.acs`.
The browser import uses the same pure converter in a worker, with a 20-second
timeout, aggregate parse/texture/audio/work bounds, and cancellation when another
character is chosen. Custom import requires Web Worker support; built-in
characters do not. Run `node customer/assets/mascots/verify-audio.mjs` with FFmpeg
installed for the optional decoded-sample reference test. The current report
covers 176 sounds, including 78 Microsoft ADPCM tracks, with exact declared PCM
samples preserved. Some original WAVs include padded final blocks; their `fact`
sample count is honored.
