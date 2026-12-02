# INTA Discovery room

An optional, event-driven illustrated learning room. It makes no network probes,
reads no inbox or device information, and runs no animation frame loop, timer,
audio, or background task. The scenarios are explicitly fictional exercises.

## Integration

Load `discover.css` and mount the browser ES module into a dedicated element:

```js
import { mountDiscovery } from './discover.js';
const discovery = mountDiscovery(container, {
  onAction: action => handleAction(action), // only 'schedule' is requested
  onSpeak: text => companion?.speak(text, 'Explain'),
  settings: { motion: true, hints: true },
});
discovery.selectActivity('computer'); // computer | network | messages
discovery.setSettings({ motion: 'off', hints: false });
discovery.pause();
discovery.destroy();
```

`pause()` is intentionally a no-op: there is no background work to suspend.
`destroy()` removes delegated handlers and the mounted section. All state belongs
to that instance. `setSettings()` accepts Boolean motion or the customer site's
`off` / `calm` / `full` values. Reduced motion is also honored through CSS. There
are no ongoing animations, and hints can suppress the companion callback.

The host owns speech output and its voice preferences. No speech or audio is
started by this module. Companion cues occur only after deliberate interaction.

## The three activities

- **Inside a computer:** seven selectable parts in a hand-authored desktop
  cutaway, plain-language descriptions, and three find-the-part questions. The
  diagram explicitly omits CPU cooling to expose the CPU and is illustrative,
  not a disassembly guide. Memory and persistent storage are distinguished.
- **Follow the signal:** three point-and-click cases. Learners collect device,
  router and internet-service evidence before choosing an action. Wrong choices
  explain the issue and allow another attempt. The scenarios cover one-device
  Wi-Fi settings, a loose WAN cable, and a confirmed provider outage. No actual
  connection is inspected or altered, and a factory reset is never required.
- **Message detective:** three fictional messages with inspectable passages.
  Choices teach independent verification, keeping secrets private, and avoiding
  certainty based only on appearance. Reserved `.example` addresses are plain
  text; they do not navigate anywhere. A plausible reminder is deliberately
  included to avoid teaching that every message is necessarily fraudulent.

Learning stamps use `inta.customer.discovery.v1` in localStorage. Only three
Boolean completion fields are stored; no names, messages, device details,
answers or identifiers are retained. Storage failures do not block play. Clear
stamps resets the current exercises so every stamp can be earned again.

## Access and controls

Every interaction is a native button, usable by keyboard, pointer and touch.
The chapter tablist supports Left/Right, Home and End; Enter/Space activates
buttons. Feedback appears on screen and in a polite live region. Every part and
network node has an accessible text name. The diagram is decorative to screen
readers because the native controls and explanations convey its information.
Focus is restored after a state update. No activity has a timer or penalty.

The CSS is scoped under `.inta-discovery`, uses no external font or image
request, and switches to one-column reading at narrow widths.

## Source notes

All illustration, scenarios and wording are original. General technical facts
were checked against primary sources on 2026-12-01:

- [IBM: Computer hardware](https://www.ibm.com/think/topics/hardware)
- [Intel: RAM and temporary program data](https://www.intel.com/content/www/us/en/gaming/resources/how-much-ram-gaming.html)
- [Microsoft: Fix Wi-Fi connection issues](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/fix-wi-fi-connection-issues-in-windows)
- [FTC: Recognize and avoid phishing scams](https://consumer.ftc.gov/articles/how-recognize-avoid-phishing-scams)

Each activity includes its relevant external source link with an announced new
tab. This is a small learning guide, not a diagnosis of the visitor's device.

## Verification scope

`node --test customer/tests/discover.test.mjs` checks evidence gates, valid and
invalid choices, recovery after mistakes, repeated actions, clue-order
independence, safe message responses, the ambiguous reminder, and strict
non-personal progress serialization. It imports the module without browser
globals using the same data-URL approach as arcade tests.

These are state tests, not browser proof. Root release QA owns rendered desktop
and 360px checks, keyboard/touch interaction, focus, host routes and companion
integration.
