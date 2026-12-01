<a href="https://herbertofury.github.io/INTA/" title="Open INTA official download or service page" aria-label="Open INTA official download or service page" data-inta-brand="app-inta"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/70ad9f0981b05341142b.png" alt="INTA official page" width="18" height="18" valign="middle" /></a> [INTA](https://github.com/Herbertofury/INTA/wiki) / [Decision desk](https://github.com/Herbertofury/INTA/wiki/Decision-Desk) · [Service map](https://github.com/Herbertofury/INTA/wiki/Service-Map) · [Playbooks](https://github.com/Herbertofury/INTA/wiki/Playbooks) · [Tools](https://github.com/Herbertofury/INTA/wiki/Tool-Directory) · [Methods](https://github.com/Herbertofury/INTA/wiki/Methods) · [Open hub](https://herbertofury.github.io/INTA/)

# 🧠 Methods that turn symptoms into proof

[Home](https://github.com/Herbertofury/INTA/wiki) › **Methods**

**Choose a method by the question it answers.** A tool collects or changes something; a method explains why that action is useful and what evidence should change the next step. Open a linked method to reach its complete field guide.

The registry contains **45 named methods**: a method for each of the **22 job guides**, plus **18 reusable diagnostic concepts** and **five service-evidence methods**. These are <a href="https://herbertofury.github.io/INTA/" title="Open INTA official download or service page" aria-label="Open INTA official download or service page" data-inta-brand="app-inta"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/70ad9f0981b05341142b.png" alt="INTA official page" width="18" height="18" valign="middle" /></a> [INTA](https://herbertofury.github.io/INTA/) operating methods supported by the linked platform sources. They are not a claim that every technique was invented, standardized or independently benchmarked here.

## 🧭 Choose the right level

| Need | Go here |
| --- | --- |
| I know the symptom and want an ordered procedure. | [Decision Desk](https://github.com/Herbertofury/INTA/wiki/Decision-Desk) |
| I need to understand the next test or the proof it should produce. | Choose a method below. |
| I need a suitable application and its official download. | [Tool Directory](https://github.com/Herbertofury/INTA/wiki/Tool-Directory) |
| I need to preserve what happened for another technician. | [Technician Handoff](https://github.com/Herbertofury/INTA/wiki/Technician-Handoff) |

## 🛟 Protect and regain control

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Structured intake and triage](https://github.com/Herbertofury/INTA/wiki/Job-intake-triage) | Use at the beginning of a job or when ownership changes. | Exact failure, affected scope, protected data and next action are recorded. |
| [Incident containment](https://github.com/Herbertofury/INTA/wiki/Job-ransomware-response) | Use for active encryption, wider compromise or credible spreading-threat evidence. | Isolation, incident ownership, affected scope and controlled reconnection criteria are recorded. |
| [Image-first recovery](https://github.com/Herbertofury/INTA/wiki/Job-failing-drive) | Use for repeated I/O errors, disappearing drives or credible physical-failure evidence. | Source identity, image, mapfile, unreadable regions and recovered-file usability are recorded. |
| [Dependency-ordered outage recovery](https://github.com/Herbertofury/INTA/wiki/Job-outage-recovery) | Use after an office power failure or a multi-service interruption. | A client workstation completes the real business workflow and degraded dependencies have owners. |
| [Windows startup recovery](https://github.com/Herbertofury/INTA/wiki/Job-boot-recovery) | Use when the operating system will not start normally. | The intended installation boots repeatedly with data, encryption and applications intact. |

## 🔎 Diagnose the real failure

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Evidence-led performance diagnosis](https://github.com/Herbertofury/INTA/wiki/Job-slow-pc) | Use for slowness, freezes or hitching with an observable workload. | The same workload improves and required applications, protection and devices still work. |
| [Layered network diagnosis](https://github.com/Herbertofury/INTA/wiki/Job-network-dns) | Use when connectivity fails or behaves differently across devices or services. | The original application works through the intended path and adjacent services remain healthy. |
| [Directory trust diagnosis](https://github.com/Herbertofury/INTA/wiki/Job-ad-trust) | Use for a domain trust error on a member workstation. | Fresh sign-in and required resources work with a unique active computer identity. |
| [Mail-flow isolation](https://github.com/Herbertofury/INTA/wiki/Job-outlook-email) | Use when sending, receiving or a specific mailbox workflow fails. | A message arrives, a reply returns and required archives or shared-mailbox behavior still work. |
| [Print-path isolation](https://github.com/Herbertofury/INTA/wiki/Job-printer-repair) | Use when printing fails or output is wrong. | Internal and application test pages pass without breaking other users or queues. |
| [Crash and hardware isolation](https://github.com/Herbertofury/INTA/wiki/Job-hardware-bsod) | Use for stop errors, unexpected restarts, overheating or reproducible instability. | The original failure scenario and the relevant diagnostics have recorded outcomes. |

### Check whether Controlled Folder Access blocked a save

When a trusted app cannot save to a protected folder, record the time, app and destination. On that PC, open **<a href="https://support.microsoft.com/en-us/windows/experience/system-configuration-tools-in-windows" title="Open Event Viewer official download or service page" aria-label="Open Event Viewer official download or service page" data-inta-brand="app-event-viewer"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="Event Viewer official page" width="18" height="18" valign="middle" /></a> [Event Viewer](https://support.microsoft.com/en-us/windows/experience/system-configuration-tools-in-windows) → Applications and Services Logs → <a href="https://www.microsoft.com/" title="Open microsoft.com official download or service page" aria-label="Open microsoft.com official download or service page" data-inta-brand="site-www-microsoft-com"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="microsoft.com official page" width="18" height="18" valign="middle" /></a> [Microsoft](https://www.microsoft.com/) → [Windows](https://www.microsoft.com/windows) → [Windows](https://www.microsoft.com/windows) Defender → Operational**. Use **Filter Current Log** with event IDs `1123,1124`, then match the time, executable and target path in the event to the failed save.

- **1123 matches the attempted save:** Controlled Folder Access blocked that write. Keep protection on, record the matching event in the private case, and escalate a verified business app to the device or policy owner. A block is not proof that the app is malware.
- **Only 1124 matches:** this is an audit event, not an enforced block. Continue checking the save error, available space and folder permissions; do not disable protection to test.
- **No matching event, or the log is unavailable:** mark this cause unconfirmed. Do not use someone else's event or an older block for a different folder as proof.

This is a read-only check of the local log, not a change to Defender settings or a reason to add an exception. See <a href="https://www.microsoft.com/" title="Open microsoft.com official download or service page" aria-label="Open microsoft.com official download or service page" data-inta-brand="site-www-microsoft-com"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="microsoft.com official page" width="18" height="18" valign="middle" /></a> [Microsoft's event-ID reference](https://learn.microsoft.com/en-us/defender-endpoint/evaluate-controlled-folder-access#cfa-events-in-windows-event-viewer).

## 🛠 Repair, recover and prepare

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Layered malware assessment](https://github.com/Herbertofury/INTA/wiki/Job-malware-removal) | Use for suspected local malware when active spread has been addressed. | Detections, coverage, account exposure and the original user task have a documented outcome. |
| [Windows image and system-file repair](https://github.com/Herbertofury/INTA/wiki/Job-windows-repair) | Use after storage health and the intended online or offline installation are established. | Servicing results and the originally failing function both pass after restart. |
| [Controlled update repair](https://github.com/Herbertofury/INTA/wiki/Job-windows-update) | Use when an update fails repeatedly or cannot complete its restart phase. | Update history, installed build and the affected workload agree. |
| [Verified disk migration](https://github.com/Herbertofury/INTA/wiki/Job-disk-migration) | Use when replacing a healthy disk or moving to a new workstation. | The destination boots or opens the required data independently and the source remains available through acceptance. |
| [Backup and restore proof](https://github.com/Herbertofury/INTA/wiki/Job-backup-restore) | Use before relying on a backup and after a material backup configuration change. | Restored data opens with correct permissions and recorded recovery dependencies. |
| [Boot-media preparation](https://github.com/Herbertofury/INTA/wiki/Job-boot-usb) | Use before relying on a new image or refreshed technician USB. | Image identity, checksum result, intended USB and actual boot evidence are recorded separately. |

## 🤝 Support and deliver

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Attended remote support](https://github.com/Herbertofury/INTA/wiki/Job-remote-support) | Use for an agreed one-time support session. | Device identity, session outcome and access closure are documented. |
| [Baseline workstation deployment](https://github.com/Herbertofury/INTA/wiki/Job-new-pc) | Use for a new or replacement computer. | The employee completes agreed tasks and recovery, backup and remote-support arrangements are verified. |
| [Redacted AI-assisted triage](https://github.com/Herbertofury/INTA/wiki/Job-ai-triage) | Use when explaining a log or comparing possible next tests. | No unnecessary secrets were shared and executed actions match verified documentation and observed evidence. |
| [Evidence-led preventive maintenance](https://github.com/Herbertofury/INTA/wiki/Job-preventive-maintenance) | Use for a planned maintenance visit. | The normal workload passes and each failed or deferred item has an owner and next action. |
| [Verified client handoff](https://github.com/Herbertofury/INTA/wiki/Job-client-handoff) | Use after repair or when responsibility moves to another technician. | The user accepts the result or the remaining-work plan and the next action is unambiguous. |

## 🧩 Narrow the uncertainty

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Scope isolation](https://github.com/Herbertofury/INTA/wiki/Job-intake-triage) | Use when the symptom is vague or reported as affecting everything. | A failing and a working comparison establish the next investigation boundary. |
| [Known-good comparison](https://github.com/Herbertofury/INTA/wiki/Job-intake-triage) | Use when an interchangeable component can distinguish likely causes. | The compared conditions and the result for both paths are recorded. |
| [Single-change experiment](https://github.com/Herbertofury/INTA/wiki/Job-slow-pc) | Use when several explanations could fit the current evidence. | The predicted result, actual result and rollback are recorded before another variable changes. |
| [Reproducible baseline](https://github.com/Herbertofury/INTA/wiki/Job-slow-pc) | Use before claiming a repair or performance improvement. | Another technician can repeat the same workload and compare equivalent observations. |
| [Timestamp correlation](https://github.com/Herbertofury/INTA/wiki/Job-hardware-bsod) | Use for intermittent crashes, update failures or incidents. | Timezones, clock uncertainty and the supporting sequence are recorded. |
| [DNS-versus-connectivity isolation](https://github.com/Herbertofury/INTA/wiki/Job-network-dns) | Use when an address works but a name fails, or different resolvers give different results. | The failing layer is identified without replacing organization-specific DNS blindly. |

## 🗃 Preserve a way back

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Rollback rehearsal](https://github.com/Herbertofury/INTA/wiki/Job-new-pc) | Use for upgrades, migrations and other changes that can interrupt service. | The retained source, access method and restoration steps are usable. |
| [Restore verification](https://github.com/Herbertofury/INTA/wiki/Job-backup-restore) | Use when a backup report is the only existing assurance. | Content, permissions, application usability and recovery time are recorded. |
| [Source and destination verification](https://github.com/Herbertofury/INTA/wiki/Job-disk-migration) | Use before imaging, cloning, writing boot media or recovering files. | The source is preserved and the intended destination is the one that changed. |
| <a href="https://learn.microsoft.com/en-us/windows/security/operating-system-security/data-protection/bitlocker/" title="Open BitLocker official download or service page" aria-label="Open BitLocker official download or service page" data-inta-brand="app-bitlocker"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="BitLocker official page" width="18" height="18" valign="middle" /></a> [BitLocker recovery readiness](https://github.com/Herbertofury/INTA/wiki/Job-boot-recovery) | Use before boot, firmware, storage or recovery changes on an encrypted device. | The authorized recovery path is reachable from another device and the matching key reference is recorded privately. |
| [Read-only evidence collection](https://github.com/Herbertofury/INTA/wiki/Job-intake-triage) | Use when the next action could overwrite diagnostic or recovery evidence. | Original observations remain available and any gaps in coverage are visible. |
| [Application-profile isolation](https://github.com/Herbertofury/INTA/wiki/Job-outlook-email) | Use after service/account checks point toward local application state. | Required local data is preserved and the same task is compared in both profiles. |

## 🧪 Establish confidence

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Publisher and checksum verification](https://github.com/Herbertofury/INTA/wiki/Job-boot-usb) | Use before introducing an installer, executable or boot image into the technician kit. | The exact file, publisher/check result, expected digest and source are recorded; a mismatch remains unresolved. |
| [Cold and warm comparison](https://github.com/Herbertofury/INTA/wiki/Job-slow-pc) | Use when caches or initialization could explain a claimed speed improvement. | Input and configuration match and both first-run and repeated-run outcomes are retained. |
| [Least-privilege remote access](https://github.com/Herbertofury/INTA/wiki/Job-remote-support) | Use when selecting a remote-support access model. | Access ownership, scope, duration and removal or continuing-management decision are documented. |
| [Post-change acceptance](https://github.com/Herbertofury/INTA/wiki/Job-client-handoff) | Use before calling a repair complete or promoting a new kit component. | Observed results meet the agreed success criteria and remaining issues have owners. |
| [Manual freshness review](https://github.com/Herbertofury/INTA/wiki/Job-preventive-maintenance) | Use when a checker reports a new release, changed URL or outdated review. | Release identity, applicable changes, compatibility and a dated editorial decision are recorded. |
| [Stable-release promotion](https://github.com/Herbertofury/INTA/wiki/Job-preventive-maintenance) | Use when evaluating a new tool version or a research candidate. | Equivalent work, relevant behavior, resource cost and rollback evidence support the promotion. |

## 🧾 Close the [service evidence](https://github.com/Herbertofury/INTA/wiki/Service-Evidence) gap

| Method | When it helps | What proves progress |
| --- | --- | --- |
| [Remote capability preflight](https://github.com/Herbertofury/INTA/wiki/Job-remote-support) | Before choosing or starting a one-time or managed support connection. | Both platforms, user presence, permissions, transfer route and reconnect plan are recorded and the required capabilities are exercised. |
| [Temporary access revocation](https://github.com/Herbertofury/INTA/wiki/Job-remote-support) | At the end of remote work or when ownership and scope change. | Session end, closed channels and removed credentials/enrollments are recorded, or continuing access has a named owner and review date. |
| [Scan coverage reconciliation](https://github.com/Herbertofury/INTA/wiki/Job-malware-removal) | After each malware scan and before a cleanup or escalation decision. | The case has scan mode, version, scope, completion, exclusions or errors, findings and disposition with the product report. |
| [Clean rebuild acceptance](https://github.com/Herbertofury/INTA/wiki/Job-malware-removal) | When the trusted endpoint baseline cannot be established or the incident owner requires rebuilding. | Pre-wipe target and data decisions, media provenance, patch/protection state, restore checks, account-response ownership and customer-task evidence are recorded. |
| [Image and mapfile reconciliation](https://github.com/Herbertofury/INTA/wiki/Job-failing-drive) | At an imaging checkpoint and before filesystem repair or extraction from a working copy. | Saved mapfile states, remaining unreadable ranges, matching image/mapfile checkpoint and healthy-storage copy checks are recorded separately from file usability. |

Use [Service Evidence](https://github.com/Herbertofury/INTA/wiki/Service-Evidence) for the concrete acceptance records and [Tool Selection](https://github.com/Herbertofury/INTA/wiki/Tool-Selection) for diagnostic and remote-support choices.

## 📚 Sources and evidence boundaries

Each method record retains its exact destination, aliases, purpose, use conditions, proof and original sources in [the method registry](https://github.com/Herbertofury/INTA/blob/main/data/methods.json). The full field guides retain their own source lists and escalation boundaries.

- <a href="https://www.microsoft.com/" title="Open microsoft.com official download or service page" aria-label="Open microsoft.com official download or service page" data-inta-brand="site-www-microsoft-com"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="microsoft.com official page" width="18" height="18" valign="middle" /></a> [Microsoft: recovery options](https://support.microsoft.com/en-us/windows/experience/backup-recovery/recovery-options-in-windows) supports the documented recovery choices.
- <a href="https://ftp.gnu.org/gnu/ddrescue/" title="Open GNU ddrescue official download or service page" aria-label="Open GNU ddrescue official download or service page" data-inta-brand="ddrescue"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/5599e1400b179d1550a0.png" alt="GNU ddrescue official page" width="18" height="18" valign="middle" /></a> [GNU ddrescue manual](https://www.gnu.org/software/ddrescue/manual/ddrescue_manual.html) supports the imaging and mapfile workflow used in [image-first recovery](https://github.com/Herbertofury/INTA/wiki/Job-failing-drive).
- <a href="https://github.com/restic/restic/releases/latest" title="Open restic official download or service page" aria-label="Open restic official download or service page" data-inta-brand="restic"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/27a4763daf6150b02711.png" alt="restic official page" width="18" height="18" valign="middle" /></a> [restic restore documentation](https://restic.readthedocs.io/en/stable/050_restore.html) supports the recovery mechanics used in [restore verification](https://github.com/Herbertofury/INTA/wiki/Job-backup-restore).
- <a href="https://www.microsoft.com/" title="Open microsoft.com official download or service page" aria-label="Open microsoft.com official download or service page" data-inta-brand="site-www-microsoft-com"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="microsoft.com official page" width="18" height="18" valign="middle" /></a> [Microsoft: Get-FileHash](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/get-filehash) and <a href="https://github.com/PowerShell/PowerShell/releases/latest" title="Open PowerShell official download or service page" aria-label="Open PowerShell official download or service page" data-inta-brand="powershell"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="PowerShell official page" width="18" height="18" valign="middle" /></a> [Get-AuthenticodeSignature](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.security/get-authenticodesignature) support the local checks used in [publisher and checksum verification](https://github.com/Herbertofury/INTA/wiki/Job-boot-usb). A matching digest by itself does not establish an independent trust root.
- <a href="https://www.microsoft.com/" title="Open microsoft.com official download or service page" aria-label="Open microsoft.com official download or service page" data-inta-brand="site-www-microsoft-com"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="microsoft.com official page" width="18" height="18" valign="middle" /></a> [Microsoft: recovery-key lookup](https://support.microsoft.com/en-us/windows/security/encryption/find-your-bitlocker-recovery-key) supports <a href="https://learn.microsoft.com/en-us/windows/security/operating-system-security/data-protection/bitlocker/" title="Open BitLocker official download or service page" aria-label="Open BitLocker official download or service page" data-inta-brand="app-bitlocker"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="BitLocker official page" width="18" height="18" valign="middle" /></a> [BitLocker recovery readiness](https://github.com/Herbertofury/INTA/wiki/Job-boot-recovery).
- <a href="https://www.microsoft.com/" title="Open microsoft.com official download or service page" aria-label="Open microsoft.com official download or service page" data-inta-brand="site-www-microsoft-com"><img src="https://raw.githubusercontent.com/Herbertofury/INTA/main/assets/brand-icons/4538691198fe0ea7526e.png" alt="microsoft.com official page" width="18" height="18" valign="middle" /></a> [Microsoft: DNS client troubleshooting](https://learn.microsoft.com/en-us/troubleshoot/windows-client/networking/troubleshoot-dns-client-resolution-issues) supports [DNS-versus-connectivity isolation](https://github.com/Herbertofury/INTA/wiki/Job-network-dns).

Editorial review: **November 26, 2026**. A method tells you how to seek evidence; completion still requires the real job outcome. Use [the contribution guide](https://github.com/Herbertofury/INTA/wiki/Contribute) to improve a method when new field evidence reveals a gap.

**➜ Continue:** [Decision Desk](https://github.com/Herbertofury/INTA/wiki/Decision-Desk) · [Playbooks](https://github.com/Herbertofury/INTA/wiki/Playbooks) · [Knowledge Standards](https://github.com/Herbertofury/INTA/wiki/Knowledge-Standards)

---

Editorial review: **2026-11-27** · [Review standard](https://github.com/Herbertofury/INTA/wiki/Knowledge-Standards) · [Suggest a correction](https://github.com/Herbertofury/INTA/issues/new/choose)
