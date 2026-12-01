# INTA computer corner

`workstation.js` and `workstation.css` provide the interactive browser desktop and
PC builder on the customer site's **My computer** route. The original homepage
monitor opens the same room. Its idle screensaver uses the shared painter.

## What works

- Nine desktop apps and a Start menu: help, printer, email, Notepad, Paint,
  calculator, display settings, games, and the separately implemented Vintage
  computer. Click once to open. Windows move by dragging their title, or with
  arrow keys when their title is focused; minimize, restore, maximize and close
  work without recreating the app state.
- Notepad supports an explicit local save, clearing and a `.txt` download. Paint
  supports pointer/touch strokes, color and brush size, twelve undo snapshots,
  clearing and PNG download. Keyboard painting uses arrow keys and Space.
  Calculator uses a bounded arithmetic parser with no `eval`, code execution or
  function/property access.
- The desktop and complete workstation each have fullscreen controls. A browser
  without the Fullscreen API uses an in-page expansion with Escape to return.
- Eight selectable components explain their purpose, offer alternatives and
  carry the selected part plus the build into troubleshooting or a service
  request: processor, RAM, storage, graphics, motherboard, power, cooling and
  monitor. Classic, everyday and gaming presets update component classes
  together. Beige/glass towers and CRT/flat-panel monitors change visibly.
- Printer/email/help apps collect a model and problem description. The host's
  troubleshooting module owns official links and actual guidance. These forms
  keep the conversation in memory and do not submit or send messages themselves.
- Pipes, starfield, mystify and flying words are original browser recreations of
  familiar screensaver ideas. The desktop has 30/60/90/120-second idle choices,
  Never automatically and Preview. Its default is 90 seconds; the homepage
  monitor defaults to 45 seconds. Input wakes the screen.

The ordinary desktop is a browser recreation, not Windows. The separately
loaded [v86](https://github.com/copy/v86)-based Vintage computer is real emulation;
its implementation, guest images and provenance belong to `emulator.js` and
`assets/emulator/`. Opening its window does not boot a guest. The visitor must
choose Start computer.

The PC builder is an illustrative plan using component classes. It does not
claim to validate every retail model, motherboard BIOS, connector, cooler
clearance, case dimension or power budget. Its copyable summary and request
explicitly preserve the need for those checks before a purchase. It does not
inspect, configure, disassemble or change the visitor's real computer.

## Host contract

```js
import {mountWorkstation, mountScreenSaverPreview} from './workstation.js';

const computer = mountWorkstation(container, {
  settings: {motion: true, games: true, hints: true, screensavers: true},
  onHelp: context => openHelp(context),
  onRequest: context => prepareRequest(context),
  onAction: name => route(name), // games or discover
  onSpeak: text => companion.speak(text),
});

computer.openApp('printer');
computer.selectPart('ram');
computer.pause();
computer.resume();
computer.setSettings({motion: false});
computer.getState();
computer.destroy();

const idleMonitor = mountScreenSaverPreview(homeScreenContainer, {
  settings: {motion: true}, delay: 45000, saver: 'pipes',
});
```

The mount owns and replaces its container contents. Context contains `category`
and `topic` (both one of `printer`, `email`, `wifi`, `malware`, `slow`, `hardware`,
`data`, `other`), `part`, `model`, `message`, and a normalized `build` description.
Model and message bounds are 120 and 3,000 characters. Request fields should be
reviewed by the visitor before any external action. Part names never become
arbitrary HTML. The host owns request persistence, confirmations and delivery.

The preview returns `pause`, `resume`, `setSettings`, `preview`, `getState` and
`destroy`. It can mount into a canvas or a container above the illustrated screen.
It never captures input or prevents the existing monitor button from opening.

## Lifecycle and storage

There are no polling intervals. A single idle timeout is armed from interaction
and visibility events. An active saver owns at most one animation-frame loop,
with painting capped around 30 frames per second and a bounded canvas. The
shared painter itself owns no timers. Reduced motion and motion-off preferences
disable automatic screensavers; a deliberate Preview gives a still image.

Hidden documents, offscreen monitors, route pauses, disabled screensavers and
destroy cancel timers and animation frames. The guest emulator pauses when its
window is minimized, another app is selected, a saver covers it, a help handoff
opens, the route pauses, or the document/monitor becomes hidden. Closing its
window destroys its instance. Guest resume remains an explicit choice in the
emulator UI.

Only the normalized build/display preferences and an explicitly saved note use
browser storage (`inta.customer.workstation.v1` and
`inta.customer.workstation.notes.v1`). Storage failures leave the room usable.
Clear saved computer removes those two keys; open work remains until closed.
Paint remains in memory unless the visitor downloads it. No analytics, device
inventory, microphone, network scan or repair execution is involved.

Notepad's **Clear page** clears the current editor; saving that empty page
replaces the stored note. **Clear saved computer** removes the stored note and
computer preferences immediately and changes an open Notepad's status to make
its remaining in-memory text explicit. Saving again is a deliberate action.
The build-copy fallback has its own readonly area and never replaces an open
note. Download URLs and their bounded release timers are disposed with the room.

## Verification

`node --test customer/tests/workstation.test.mjs` passes six tests covering
untrusted saved-state normalization, platform changes, build/context handoff,
arithmetic correctness and rejection of malformed/code-like input, and bounded
timer-free rendering for each screensaver mode. Syntax validation passes.

Browser acceptance must exercise desktop and phone layout, drag/keyboard window
movement, every app, canvas downloads, help/request handoff, component changes,
fullscreen/fallback, idle/wake, all motion/visibility states, and guest lifecycle.
Unit tests do not establish pixel fidelity, real browser downloads, OS behavior
or emulator boot results. Root release evidence records those separate checks.
