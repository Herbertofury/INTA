# Customer arcade

The customer website offers three optional games. `arcade.js` owns the browser adapter and the original Packet Pinball simulation. Cyber Survivors and Packet Duel use the existing canonical implementations in `portal/`; the customer build copies their required files into `game-engines/`. Game code does not call service-request or account APIs.

## Integration

```js
import { mountArcade } from './arcade.js';
const arcade = mountArcade(element, {
  onExit: closeArcade,
  settings: { sound: false, motion: true, games: true },
  initialGame: 'pinball'
});
arcade.selectGame('survivors');
arcade.pause();
arcade.setSettings({ motion: false });
arcade.destroy();
```

Load `arcade.css` on the customer page. The available game IDs are `pinball`, `survivors`, and `cards`. `engineBase` optionally overrides the default `./game-engines/` URL. The build provides `threat-catalog.js`, `cyber-survivors.js`, `card-game.js`, `card-game.css`, and `card-tools.json` (the 20 participating canonical tool records).

Changing game tabs pauses the outgoing game and retains its state in a hidden, inert pane. Opening a service dialog or losing window focus pauses running action games. Returning to a game requires an explicit Resume action. Destroying the arcade cancels all its animation frames and listeners. Personal bests are stored under `inta.customer.arcade.v1`; no customer identity is stored with them. If local storage is unavailable, the current session remains playable.

## Controls

| Game | Controls |
| --- | --- |
| Packet Pinball | Left/right arrows or A/D operate flippers. Hold Space and release to charge/launch. P pauses. Shift nudges. Touch uses held flipper buttons and the Launch button. |
| Cyber Survivors | WASD/arrow keys move. Touch and drag on the arena. Space/P pauses. Defenses attack automatically. Level-up choices use ordinary accessible buttons. |
| Packet Duel | Choose a faction and difficulty, select any opening cards to swap, then deploy cards and select targets. All controls are ordinary keyboard-accessible buttons. |

Pinball has three balls, one eight-second ball save per ball, three rollover lights, up to 5× circuit multipliers, and a three-second tilt penalty after three quick nudges. Its physical simulation uses a fixed 120 Hz step and a bounded catch-up window. Cyber Survivors retains the shared 60 Hz simulation and documented threat catalog. All scores, health, damage, and timing are game mechanics.

Sound is opt-in synthesized audio; it does not fetch music or audio files. Reduced motion removes nonessential trails, beam effects, transitions, and card animations while preserving the controls and essential action gameplay. Neither action game schedules animation frames while paused. The shared `createFrameLoop` invalidates stale callbacks after pause/resume and cancels on disposal.

The card adapter rewrites the shared engine's Hub fragments into literal HTTPS anchors after each synchronous render: Field checklist opens the canonical technician Hub checklist, and tool cards open the official publisher route from the canonical catalog. Copy-link and open-in-new-tab work without relying on intercepted clicks. Threat and observed-rating references retain their original HTTPS sources.

## Verification

Run `node --test customer/tests/arcade.test.mjs`. The tests exercise deterministic two-minute physics, shooter-lane exit, bounded velocity, ball progression, ball-save limits, rollover scoring, bumper response, tilt, invalid timesteps, dormant/paused/disposed frame scheduling, stale callbacks, render failure, and actual shared card-engine dealing from the canonical catalog.

These Node checks verify simulation and lifecycle behavior. Browser verification additionally needs real pointer and keyboard operation, responsive canvas/touch mapping, card play, visual layout, pause on visibility/focus changes, and zero console errors. Browser evidence is recorded by the owning website release task; Node tests are not a substitute for that evidence.
