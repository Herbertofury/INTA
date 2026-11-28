# INTA Cyber Survivors — product direction

A real-time survivors-like action roguelite, benchmarked against [Antivirus Survivors 2003 Professional](https://store.steampowered.com/app/3832490/Antivirus_Survivors_2003_Professional/). Keep Defense Circuit and Packet Duel as complementary tactical modes. Use real documented cyber threats, technologies, roles and controls, never invented attack names. Teach through distinct mechanics, counters, unlockable field reports and simulations, not exploit execution.

## Reference slice

Three environments, four roles, eight defensive abilities, 20 shared threat records, auto-targeting, telemetry pickup, choices, bosses every 45 simulated seconds, attack warnings, 2/5/15/30-minute and endless runs, local archive and paused resume. The card deck uses the same source catalog; legacy IDs stay internal. Balance values are fictional and do not represent CVSS or actual efficacy.

## Roadmap and acceptance

1. Move the deterministic simulation into [Athena's shared roguelite engine](https://github.com/Herbertofury/Athena/tree/main/engines/roguelite) in Rust, with WASM/browser and native adapters; reuse evidence-based content rather than forking engines. Current JS is a playable reference implementation, not the final production core.
2. Build distinct boss phases, evolutions (telemetry + detection + response), additional documented campaigns, AI/agent scenarios, accessibility and performance profiling. Add long-term upgradeable SOC base, unlockable roles, rare drops, and deep challenge/endless loops.
3. Extend Packet Duel with deck construction, real defense synergy, attack technique keywords, single-player campaigns and boss encounters. Retain deterministic seeded replays and transparent numerical balance.
4. Share INTA/Athena training XP, cosmetic badges and awards only through a verified account service; never change actual technician checklist or operational permissions. Offline operation remains supported.
5. Require deterministic rule tests, real browser input and resume tests, mobile touch play, verified native builds and release artifacts before calling a lane production-ready. Source incident facts to MITRE ATT&CK, ATLAS, OWASP, CISA or primary vendor advisories; distinguish historical incidents from abstract mechanics.
