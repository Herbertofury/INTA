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

## Connected desk hardware

The Computer Lab uses one original desk scene: a lit wall, an oak surface,
a flat-panel monitor, the touchable tower, and the 104-key keyboard and
optical mouse. Their geometry shares the monitor footing and desk surface
instead of approximating room placement with separate cards. Hardware styles
and PC build controls are available in small disclosures. A fresh desk uses
the modern setup; explicit saved setups, the classic CRT and both input
profiles remain available. On the INTA desktop the keyboard types into
the active app; the virtual mouse moves the monitor cursor, left/right-clicks
local controls, scrolls app content and drags virtual window title bars. The
hardware never routes events to the visitor's real OS, desktop or other sites.
Lift the mouse to reposition it without sending movement.

The toolbar’s **Input practice** opens optional exercises below the hardware.
It reroutes the same hardware to the sample controls and clearly labels the
exercise mode; **Back to computer** reconnects it to the monitor. Existing
Notepad text is preserved. Practice settings and text never leave the browser
on their own.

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

### Keyboard and mouse practice

The home desk peripherals open the local keyboard and mouse practice bench. The
104-key layouts use original browser controls inspired by the Unicomp-style
full-size classic keyboard and HyperX-style gaming keyboards. The default
optical mouse uses an original illustration based on Microsoft's wired
IntelliMouse Explorer shape, gray wheel and red underside; the second profile
uses a lightweight gaming silhouette. No vendor logo, supplied photograph or
third-party hardware artwork is packaged. [Microsoft's IntelliMouse history](https://ukstories.microsoft.com/features/iconic-mouse-that-changed-how-we-use-the-internet-is-relaunched-by-microsoft/).

The simulated keyboard can type into a sandbox or, by choice, the existing
virtual Notepad, with a live local preview. The mouse controls the practice
screen, including holding and dragging a sample file, right-click menu,
middle-click auto-scroll and wheel scrolling. Lifting it repositions the mouse
without affecting the pointer. Styles save locally; typed practice text and
pointer actions do not enter a service request. A visitor must choose an
example and explicitly open Help or prepare a request. It does not read,
diagnose or change actual hardware, send input to the operating system or an
emulated guest, or trigger payments, downloads or external links.

In mouse practice, focus the mouse palm, aim with the arrow keys, and press Space
or Enter to hold or release the left button. Escape or leaving the control
cancels an unfinished drag. These keys do not change the real device.

The input lab passes only the selected example to Quick Help or a request draft. Quick Help opens its specific keyboard/mouse guide; selecting the affected Windows device adds the official Microsoft input troubleshooting link without guessing the visitor’s device. Typed practice content remains out of both paths.

A brief tap sends one normal character. Holding a text, editing, or
navigation key repeats locally until release or interruption; lock and
function keys do not repeat. The intentional repeat-key problem is different:
a brief tap can produce three characters even when the key was not held.

### The screen-first Computer lab

The toolbar leaves the practice display and tower in view. Boot an OS opens the existing emulator interface; the native **Tools** disclosure holds expansion, computer personalization, Screensaver Studio, help, and the external OS links. Keyboard & mouse opens the local input bench below the computer. **Back to computer** closes the bench without erasing the current practice text and returns focus to the toolbar.

The stock input bench recreates the white [Unicomp Classic 104](https://www.pckeyboard.com/page/product/UNI044A) layout and [Microsoft IntelliMouse Optical](https://download.microsoft.com/download/B/9/C/B9C8C2A2-7580-4EE7-B62F-021589DEC09F/TDS_IntelliMouseOptical_0906A.pdf) from original CSS and SVG. It also has gaming variants referenced against [HyperX Alloy Origins](https://hyperx.com/products/hyperx-alloy-origins-mechanical-gaming-keyboard) and [Logitech G502 HERO](https://www.logitechg.com/en-us/shop/p/g502-hero-gaming-mouse). These are interactive browser recreations, not photos, drivers, or tests of a visitor’s real hardware. The mouse works with left, right and middle presses, movement and wheel scrolling; lifting it exposes the underside and pauses the practice pointer. The extra side buttons are shown for appearance only.

## Genuine guest acceptance and private issue screenshots

The computer lab distinguishes a practice layout from a running guest. **Boot
an OS** starts a real v86 instance in the workstation monitor only after the
visitor selects Start. Bundled FreeDOS and KolibriOS are verified guests; the
Windows and other appearance presets are not running copies of those products.
Elsewhere links clearly identify separate external labs.

After a guest starts, **Connect desk controls** routes the same on-page keyboard
and mouse into that guest only. Disconnect or Escape returns control to the
workstation. Switching apps or leaving the route releases pressed controls.
There is no host-desktop input capture from these on-page devices.

In the guest, **Show an issue** can capture the emulated display, not the visitor's
desktop. The visitor reviews the image before separately choosing **Download
PNG**. No image is attached or sent automatically. **Open help with this
description** uses only the text the visitor entered and the guest name.

The release acceptance uses both original guest images, exercise switching,
keyboard and mouse interactions, and actual guest screenshots. Arbitrary
visitor disk images and proprietary operating systems require separate
build-specific validation and suitable rights; the ISO picker is not a
compatibility or licensing guarantee.
