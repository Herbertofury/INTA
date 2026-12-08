# INTA guided help — 1.2.0

The customer website’s assistant can open a browser-local, source-backed troubleshooting conversation. Typed descriptions select a reviewed guide; the visitor can correct the topic, printer model, operating system, browser and symptom. The module does not call an AI service, inspect the device, execute repairs or send messages on its own.

## Integration

Load `help.css` and mount `help.js` into the site’s help dialog:

```js
import {mountHelp} from './help.js';
const help = mountHelp(container, {
  onRequest: context => openRequestWithContext(context),
  onSpeak: text => companion.speak(text),
  onClose: () => dialog.close(),
  settings: {hints: true},
});
help.open('My Brother HL-L2350DW is offline on Windows 11');
help.open({category: 'hardware', part: 'RAM', issue: 'My computer freezes'});
help.getContext();
help.setSettings({hints: false});
help.destroy();
```

The [help module](help.js) owns its controls. The host owns the enclosing dialog, companion speech preferences and the actual contact/request flow. Calling `open()` without new input preserves the current issue; a supplied input starts a fresh case. No timers, animation frames, network calls or browser storage are used.

`onRequest` receives `issue`, `category`, `part`, `model`, `os`, `browser`, `popup`, `connection`, `app`, `buildSummary`, `service`, `intent`, `attemptedSteps`, `resolved` and `summary`. `intent` is `message` or `schedule`. `attemptedSteps` contains `{title, outcome}` records, where outcome is `done`, `still`, `skip` or `solved`. `summary` is plain text ready for the existing request form. “Solved” records the visitor’s report; it does not claim an automated verification.

## Coverage

There are twelve topics: pop-ups, suspicious software, printers, Wi-Fi, email, slow PCs/software, memory, storage/recovery, displays, power/startup, hardware upgrades and a general description route. Each topic has three immediate actions, individual steps with expected results, recorded outcomes and a human handoff. Contact actions remain in a sticky strip inside the help dialogue.

Pop-up guidance separates browser notification permission, a web page, downloaded/installed software and an unwanted remote session. Browser-specific permission steps cover [Chrome](https://support.google.com/chrome/answer/3220216), [Edge](https://support.microsoft.com/en-us/edge/manage-website-notifications-in-microsoft-edge), [Firefox](https://support.mozilla.org/en-US/kb/push-notifications-firefox), [Safari](https://support.apple.com/guide/safari/customize-website-notifications-sfri40734/mac), [Brave](https://support.brave.app/hc/en-us/articles/360018205431-How-do-I-change-site-permissions), [Opera / Opera GX](https://help.opera.com/en/latest/web-preferences/) and [Vivaldi](https://help.vivaldi.com/desktop/privacy/website-permissions/). Android and iPhone/iPad have separate instructions. Windows scanners are offered only after Windows is selected. The guide does not treat the alert itself as proof of infection.

For desktop Chrome, Edge, Brave and Opera, a fixed settings address can be copied and pasted into the real browser. Copying it does not open a page or change a permission. If clipboard access fails, the address remains selected for manual copying. The virtual browser's notification exercise changes only its fictional example; its real-help action opens this reviewed guide.

Printer instructions distinguish USB/network checks and the [Windows queue](https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-job-stuck-in-queue-errors-in-windows) from [Mac Print Center](https://support.apple.com/en-euro/guide/mac-help/mh14002/mac). The current catalog has **ten reviewed exact-model destinations**:

| Model | Official model-specific destination |
| --- | --- |
| HP OfficeJet Pro 9015e | [Software and drivers](https://support.hp.com/us-en/drivers/hp-officejet-pro-9010e-al-in-one-printer-series/model/37934143) |
| HP ENVY 6055e | [Software and drivers](https://support.hp.com/us-en/product/drivers/hp-envy-6000e-all-in-one-printer-series/2100187510) |
| HP LaserJet Pro MFP M428fdw | [Software and drivers](https://support.hp.com/us-en/drivers/hp-laserjet-pro-mfp-m428-m429-f-series/model/19204098) |
| Brother HL-L2350DW | [Downloads and OS selector](https://support.brother.com/g/b/downloadtop.aspx?c=us&lang=en&prod=hll2350dw_us_eu_as) |
| Brother MFC-L2750DW / XL | [Downloads and OS selector](https://support.brother.com/g/b/downloadtop.aspx?c=us&lang=en&prod=mfcl2750dw_us_eu_as) |
| Brother HL-L2460DW / XL | [Downloads and OS selector](https://support.brother.com/g/b/downloadtop.aspx?c=us&lang=en&prod=hll2460dw_us_as) |
| Epson EcoTank ET-2850 | [Support and downloads](https://support.epson.com/Support/Printers/All-In-Ones/ET-Series/Epson-ET-2850/s/SPT_C11CJ63202) |
| Epson EcoTank ET-3850 | [Support and downloads](https://epson.com/Support/Printers/All-In-Ones/ET-Series/Epson-ET-3850/s/SPT_C11CJ61201) |
| Canon PIXMA TR8620a | [Support and downloads](https://www.usa.canon.com/support/p/pixma-tr8620a) |
| Canon PIXMA TS6420a | [Support and downloads](https://www.usa.canon.com/support/p/pixma-ts6420a) |

These are HTML download pages, not binary installer URLs or promises that every OS is supported. The vendor controls version, platform, architecture and availability. Visitors must select the actual target OS on that page; detection from a different browsing device can be wrong. Complete model tokens are required: `9015` does not match `9015e`, and `ET-2850U` does not match `ET-2850`. Ambiguous or conflicting names get no exact-match claim.

Unknown models use the manufacturer’s official lookup. A description such as “My Epson ET-4850 will not print on Windows 11” keeps the visitor’s model text and directs them to [Epson’s model lookup](https://epson.com/Support/Printers/sh/s1), with an explicit instruction to confirm the complete model on the printer label. This is an unverified model mention, not an exact-match claim. The original description, model and OS travel into the request.

One clearly named HP, Brother, Epson or Canon can narrow the lookup even when no model can be safely extracted. Conservative model patterns preserve suffixes; multiple models or conflicting manufacturers require clarification. An explicit correction in the model field takes precedence over the original description, and a changed manufacturer invalidates incompatible recorded checks. Other manufacturers retain the general handoff rather than receiving a guessed route. The guide does not perform a live general search or synthesize installer filenames. Add new catalog entries only after checking the exact manufacturer page and preserving model suffixes.

## Safety, data and access

All user content is bounded and escaped. External guidance links must use HTTPS on explicit reviewed hosts; user input never becomes a download destination. A new issue starts a clean case, and model/OS/browser/category changes invalidate incompatible recorded checks. Contacting INTA immediately after editing the description uses the latest draft, even without pressing “Find my next step” again; previous-device checks are not attached to a different case. Physical damage and potential file loss route toward preservation before routine fixes. No passwords, serial numbers, files or account access are requested by this module.

All controls are native keyboard/touch controls. Step results use visible text, expected outcomes and a polite status message. The UI inherits the site’s theme tokens and reflows into one column below 620px. No speech starts here: the host’s callback controls whether the selected companion speaks.

## Verification

Run `node --test customer/tests/help.test.mjs` and `node --check customer/help.js` from the repository root. The **21 passing help tests** in the 1.2.0 checkpoint cover exact model matching, ambiguous and suffix cases, official URL restrictions, platform-specific printer steps, mobile and browser-specific pop-up branches, fixed settings-address copies, hazard prioritization, context resets, edited-draft handoff, request summaries, untrusted text and all **1,080 topic/OS/browser combinations**. Model-only descriptions are recognized without misclassifying words such as “thinking” or “blinking” as printer ink. Current preview acceptance also covers an Opera GX / Windows 11 notification case, settings-address copying and a completed check carried into the request. Browser evidence and publication status are recorded separately in [RELEASE.md](RELEASE.md).

The remaining source links are kept alongside the corresponding steps in [help-data.mjs](help-data.mjs), including [Windows Security](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/virus-and-threat-protection-in-the-windows-security-app), [Wi-Fi](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/fix-wi-fi-connection-issues-in-windows), [Outlook](https://support.microsoft.com/en-us/outlook/i-can-t-send-or-receive-messages-in-outlook), [storage failure clues](https://www.seagate.com/support/kb/internal-hard-drive-troubleshooter-006183en/), [memory compatibility](https://www.intel.com/content/www/us/en/gaming/resources/how-much-ram-gaming.html) and [processor upgrades](https://www.intel.com/content/www/us/en/support/articles/000005682/processors.html).

## Contextual tool links

Quick Help, the request form’s live hint, and the companion bubble share the same curated [tool selector](help-picks.mjs). It ranks the least invasive useful check first for the affected platform and symptom. For example, a browser permission fix does not suggest installing antivirus; an offline printer starts with the built-in check while retaining the exact model’s page; persistent adware and scan-to-PDF have distinct specialist tools. Pages are labeled as built-in instructions, exact-model lookup, web tool, or publisher download page, never as a direct installer unless the publisher supplies one.

Physical hazards, an unwanted remote session, suspected data loss, and a failing drive suppress tool recommendations until the existing preservation steps are addressed. Unknown device or app details do not default to Windows-only suggestions. Exact driver choice remains with the publisher. This local selection does not transmit issue text, install anything, or grant remote access.

Run `node --test customer/tests/help-picks.test.mjs` for first-pick ordering, cross-surface parity, reviewed HTTPS routes, and preservation-first behavior. Recurring maintenance should recheck destinations and free/OS limits against publisher sources; replace a route only with a verified equivalent.

For input problems, Windows retains Microsoft’s device checks. Mac distinguishes Mouse, Trackpad, held-key repeat and unresponsive keys. Chromebook distinguishes keyboard and built-in touchpad; an unspecified platform or external Chromebook mouse does not receive a guessed tool link.

When the issue describes unexpected remote control, the guide leads with stopping the session and securing exposed accounts, not downloads. Routine use of a remote-support app and a prompt to install one do not by themselves imply someone already connected. The current remote incident step links to Microsoft and U.S. FTC recovery guidance.
