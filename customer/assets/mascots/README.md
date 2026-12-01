# INTA companion assets

These are the original frame maps and animation/sound records for ten classic
characters. They are fetched only after the visitor selects the character; sound
records load only when the visitor enables sounds and interacts.

Source: [Clippy.JS](https://github.com/clippyjs/clippy.js), pinned to commit
`8bfd1f92c725c6bc3a435d538a77c3302b327c08`. The `clippy.ready` and
`clippy.soundsReady` JavaScript wrappers were converted to inert JSON. PNG sprite
sheets and embedded MP3 audio are preserved. `provenance.json` records source
hashes and original byte counts.

The upstream MIT license covers the upstream JavaScript/CSS code only. Character
art, sounds, names, and trademarks remain property of Microsoft and their
respective owners; they are not represented as original INTA artwork or relicensed
under MIT. See `MIT-LICENSE.txt` for the original notice. INTA is not affiliated with
or endorsed by Microsoft. No external animation code executes in this website.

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
the same decision cases. No raw ACS parser or native desktop integration is
implied by this web adapter.

## Browser API

```js
import { mountMascot } from './mascot.js';
const companion = mountMascot({
  container: document.querySelector('#companion'),
  settings: { enabled: true, character: 'clippy', motion: true, voice: false, sounds: false, hints: true },
  onAction(action) { navigate(action); }
});
await companion.ready;
companion.setContext('schedule');
companion.speak('Choose a time that works for you.', 'Explain');
companion.play('Congratulate');
companion.setSettings({ character: 'merlin' });
companion.destroy();
```

Import `mascot.css` once. The mount is in document flow and does not create an
overlay across the page. Context keys: `home`, `services`, `schedule`, `contact`,
`games`, `account`, `success`, `remote`. `setContext(key, optionalText)` accepts a
specific accessible message. `setSettings` merges settings. `getSettings`,
`getState`, `animations`, `hasAnimation`, `play`, `stop`, `pause`, `resume`,
`moveTo`, and `destroy` complete the adapter API.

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
The host owns persistence and restoring a disabled companion.

Use `data-mascot-hint="A useful explanation"` on controls for optional hover hints.
All advice is local, deterministic text; the helper does not claim to be a remote
technician or generative AI service. Voice is opt-in and uses an available local
English browser voice only. No microphone permission is requested.

## Verification

Run `node customer/assets/mascots/validate.mjs` from the repository root to verify
the character records, PNG frame bounds, sound references, required idle frames,
branch selection, settings normalization, and source-sheet hashes. Exercise the
live browser for speech, menu focus, keyboard use, dragging, reduced motion,
character changes, tab/viewport visibility and unmount cleanup.
