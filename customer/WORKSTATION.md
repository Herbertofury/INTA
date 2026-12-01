# INTA computer corner

`workstation.js` and `workstation.css` provide the interactive browser desktop and
PC builder on the customer site's **My computer** route. The original homepage
monitor opens the same room. Its idle screensaver uses the shared painter.

## What works

- Eleven desktop apps and an era-appropriate launcher: Internet, help, printer,
  email, Notepad, Paint, calculator, Personalize, screensavers, games, and the separately implemented Vintage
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

## Adaptive computer and browser

`environment.mjs` preserves the device-hint engine authored on the INTA release
branch. `environment-workstation.js` integrates it into this newer workstation;
it does not replace the window manager or reconstruct open apps on an appearance
change. `environment.css` follows `workstation.css` in the page.

The default uses browser-local operating-system and browser hints. Windows 10
and 11 share common identifiers, so automatic detection reports **Windows** with
the exact-version limitation visible in Personalize. Desktop versus laptop is
not reliably detectable and remains an explicit choice. No GPS, IP-location
service, hardware scan or network lookup is used for the appearance.

Personalize provides Windows XP, 7, 8, 10 and 11; modern Windows with unknown
version; macOS, Linux, ChromeOS, Android, iOS, iPadOS and a generic fallback.
Chrome, Edge, Firefox, Safari, Opera, Brave, Vivaldi, Chromium, Internet Explorer
and generic browser styles are independent choices. Desktop, laptop, tablet and
phone casings are independent of the selected operating system.

The styles change desktop chrome and behavior as well as color: Windows 8 has a
tile launcher, modern Windows has a centered app launcher, macOS has a menu bar
and dock with traffic-light controls, Linux has a side panel, and mobile profiles
have touch-oriented app grids. Wallpaper graphics are original CSS illustrations.
These are recognizable, functional browser recreations; they are not proprietary
operating systems or pixel-identical OS/browser replicas. The separate Vintage
computer retains the real emulator and explicit boot flow.

The Internet app has up to eight independent tabs, thirty navigation entries per
tab, back/forward, reload, a local address bar, forty visit-history entries and up
to forty saved bookmarks. Internal pages use `inta://`. Real HTTP(S) addresses
become an explicit external link opened in a real browser tab, never an embedded
copy of a third-party website. Script, file and credential-bearing addresses are
rejected. A typed problem can be handed to the site's existing troubleshooting
flow without losing its description.

Notification practice is explicitly an example: selecting Block quiets a fictional
notification and offers a route to the real-browser guidance. It never claims to
have changed the visitor's actual permissions. Its real-steps handoff uses the
actual browser hint, never the chosen visual era. Free-text questions reach the
guide's symptom classifier without a forced generic category; explicit printer
models and part contexts remain intact. Downloads creates a real local
support-checklist text file when the visitor requests it. Browser settings expose
bookmarks, history and appearance, with an explicit history-clear action.

Regional atmosphere can follow the browser's time zone, use a validated manual
time zone and place label, or turn off. The clock updates on minute boundaries
only while this room is active and visible. The timer is cancelled on route
pause, offscreen/hidden state and destruction; there is no network polling.

The root website can use `resolveEnvironment(settings, localEnvironment())` for
its lightweight home illustration. Each workstation appearance change dispatches
`inta:environment-change` on `document` with `{settings, environment}`. The mounted
workstation also provides `getEnvironment()` and `setEnvironment(partialSettings)`.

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
computer.setEnvironment({os: 'windows-xp', browser: 'ie', device: 'desktop'});
computer.getEnvironment();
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

The normalized build/display preferences, an explicitly saved note, appearance
preferences and bookmarks use browser storage (`inta.customer.workstation.v1`,
`inta.customer.workstation.notes.v1`, `inta.customer.environment.v1`, and
`inta.customer.browser.bookmarks.v1`). Storage failures leave the room usable.
Clear saved computer removes those four keys; open work remains for the visit.
Local browser tabs, visit history, practice permissions and download history stay
in memory. They are never uploaded.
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

`node --test customer/tests/environment.test.mjs` passes eight additional tests
covering OS/browser hint precedence, honest Windows version uncertainty,
untrusted preference normalization, complete profile choices, regional opt-out,
local/external address boundaries, per-tab navigation and history, and bounded
tabs/history/bookmarks. The adapter regression exercises the real help engine for
Wi-Fi, slow computers, notifications and printer handoffs. These are model checks,
not browser screenshots.

Browser acceptance must exercise desktop and phone layout, drag/keyboard window
movement, every app, canvas downloads, help/request handoff, component changes,
fullscreen/fallback, idle/wake, all motion/visibility states, and guest lifecycle.
Unit tests do not establish pixel fidelity, real browser downloads, OS behavior
or emulator boot results. Root release evidence records those separate checks.
