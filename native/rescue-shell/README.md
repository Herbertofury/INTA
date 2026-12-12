# INTA Rescue for Windows 11 PE x64

This private lab build runs a native Rust Win32 desktop with a console fallback. The application uses the shared INTA mark, field notes and offline News edition. It has no online account dependency, scheduled polling, web renderer or GPU runtime requirement. The ordinary Windows desktop app is separate.

## Protect the original first

Use a hardware write blocker **before attaching evidence or recovery media**. Windows may assign a disk signature during startup, before any app can ask for consent. The imager opens its source read-only. A readback match proves the output matches what the imager read, and cannot establish that the OS left an unprotected device unchanged. In the lab the unprotected snapshot differed at offsets 440–443. Use an independent, known-safe destination and protect the output as sensitive data. Do not use this build on production recovery jobs. It stops on the first read error and has no damaged-sector retry map, resumable salvage or restore support. A locked volume requires the owner's legitimate recovery key. Guides are reference material and never execute.

## Using the desktop

F1 opens Overview. F2 browses mounted drives and previews text. F3 shows hardware, storage and memory. F4 opens network diagnostics. F5 offers recovery checks, graphical tools and raw imaging. F6 shows dated news. F7 searches all bundled field notes as you type. Tab selects a control and Enter opens it. Number keys select the numbered tools in the current section. Esc returns or requests cancellation. F10 opens an administrator console. The independent file manager and console **can write data**. Close them to return to the desktop.

The raw imager requires different disk numbers and a resolvable single-extent destination with adequate free space. It uses a new file at the root of a volume addressed by GUID, flushes and checks SHA-256 by reading it back, then renames the verified file without replacing existing work. An interrupted transfer can leave an unverified .partial file. The comparison ledger in [tools](tools/comparison.tsv) distinguishes staged files, observed workflows and gaps. It does not assert full parity with [Hiren's BootCD PE 2.0](https://www.hirensbootcd.org/download/).

## Private build

Use a licensed, serviced Microsoft ADK deployment tree with the corresponding Windows 11 PE x64 add-on. Use only a disposable local working copy of that tree. Preserve the original outside the working copy. The packaging command updates the working boot.wim in place. Never target a live installation, shared distribution or a physical drive.

1. Set CARGO_TARGET_DIR to the canonical task area's rust-target. In this crate run `cargo test --locked` and `cargo rustc --release --locked -- -C target-feature=+crt-static` on x64 Windows MSVC.
2. In tools compile `rustc --edition=2024 stage.rs -o <task>/rescue-tools/stage.exe`. Populate rescue-tools/inputs with the pinned [7-Zip](https://www.7-zip.org/download.html) 26.06 x64 installer, [smartmontools](https://www.smartmontools.org/) 7.5 Windows installer and [CrystalDiskInfo](https://crystalmark.info/en/software/crystaldiskinfo/) 9.9.5 ZIP. Use the filenames in stage.rs. Run `stage.exe build <task>/rescue-tools <absolute-path-to-pinned-7z.exe>` from tools on an empty payload. Verify the complete tree with `stage.exe check <task>/rescue-tools`. Do not redistribute without reviewing all licenses and source provision obligations.
3. Generate INTA-News.txt in the same task directory from the Workbench CLI's `news rescue-edition` as UTF-8 without BOM and with CRLF. In a sibling lab directory provide media-udf with sources/boot.wim, the signed 2023 boot manager, and the corresponding etfsboot.com and efisys_noprompt_EX.bin in the lab root.
4. From PowerShell use `./package-private.ps1 -Lab <lab> -Author <Microsoft-oscdimg.exe> -InputWimSha256 <approved-hash>`. The existing INTA-Rescue-Builder WSL environment provides wimlib-imagex for packaging only. The ISO boots Windows directly. Check the resulting private manifest, verify the ISO hash and boot the exact build in disconnected disposable guests before any further qualification.

A current ADK servicing review, physical hardware, data recovery qualification and full comparison matrix are outstanding. No Windows files or vendor binaries belong in this source tree.
