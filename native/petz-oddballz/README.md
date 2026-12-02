# Original Oddballz 1.0 lift

`lift.py` translates eight original Win16 modules into C with pcrecomp and builds their relocated memory image. It reads the original media in place and verifies each module against its SHA-256 digest before staging it. The relocated image and lifted code contain original game material. Keep them in the ignored private build directory.

Use Python 3.11 or later, the existing pcrecomp checkout and the existing Catz ordinal map. This lift was verified against [pcrecomp c15bbe6](https://github.com/sp00nznet/pcrecomp/tree/c15bbe6280b61a04baa62157c71962578f8f2827) with the INTA relocation patch in [the Catz host](../petz-catz/pcrecomp.patch) and [catz-recomp 0b8c8aa](https://github.com/sp00nznet/catz-recomp/tree/0b8c8aa05f1087d388d4f09ac431f3263efdc34e). The disc directory is the original `Petz 1/Oddballz` media.

```powershell
python -B native/petz-oddballz/lift.py --disc <original-disc-directory> --pcrecomp <pcrecomp-directory> --win16-imports <catz-recomp-directory>/analysis/win16_imports.json --stage-media --combined-disc <original-1997-PETZ.mdf>
```

The combined `Your Computer Petz` disc contains `ODDZDEMO/ODDLINGZ.1` and `ODDZDEMO/ODDLINGZ.2`. The lift verifies their original WAD and stages it as `ODDZDEMO.WAD` for the retail game to read the original state table 1000. Both editions' tables 2000, 3000 and 4000 are byte-identical. The table 1000 payload has SHA-256 `032bab9202e3ecbcd5309271519d4d7ff02ac1d175170ca8e6d1e81d32abdcc2`. Only the retail game code executes. Optional stock-media staging reads art, eggs, and songs directly from the retail installation archives.

The output is `build/oddballz-1996/work` inside the existing pcrecomp checkout. It includes `src`, `runtime` and `mem_image.bin`. The verified disc produces 23,765 lifted functions across 65 code segments. Both intro modules have the same internal name and different resource files. The browser adapter preserves their original filenames when looking up resources.

Build the private browser prototype with the existing Emscripten 7.0.1 SDK.

```powershell
./native/petz-oddballz/build.ps1 -Pcrecomp <pcrecomp-directory> -Emscripten <emscripten-sdk-directory>/upstream/emscripten
```

The loader and binary go into `build/oddballz-1996/work/wasm`. The browser host shares INTA's Catz Win16 implementation and runs the lifted C routines through WebAssembly with JSPI. Mount the staged game files at `/game` and expose `/game/ODDBALLZ` to that directory for the original guest path.

The game displays its original splash and loads seven base and seven expanded egg modules. The startup preset uses the stock `PLAIN.BMP` background when the game has no saved playpen setting. The host initializes the system palette from the original `OUT/PAL` resource in the base bank. With `Playpen Bitmap=PATIO.BMP` in `[ODDBALLZ]`, the original drawing code rendered an opaque 676 × 506 canvas containing 184 colors in Chrome. The same run accepted input through the original Welcome, Oddballz Characters, Oddballz Toys, Catz and Dogz, and How To Order dialogs.

To enable sound, create and resume a dedicated `AudioContext` in the user's launch gesture. Pass `...createOddballzWaveOutput(context)` from `wave-output.mjs` to the WebAssembly module factory alongside the existing UI callbacks. Close that context when the session is disposed. The original WaveMix DLL uses read-only RIFF and Win16 PCM device calls through this bridge. In Chrome, the original startup queued and completed three 1,024-byte buffers at 11,025 Hz, mono, 8-bit. Each buffer contained varying sample values.

The stock game displays original dialog 603, **Enter Serial Number**. A private Chromium test entered a local retail registration through the original field, dragged the stock egg into the Patio, and hatched the original Honker. Honker moved independently. A second drag placed the stock Seismo-Ball on the Patio. The original toolbar and playpen handle pointer input through the visible Win16 window and capture state. Segment 028 uses tail transfers during this interaction. The registered test drew more than 100 frames and played original WaveMix PCM. The original close control wrote `EGGZ/HONKER/HK.RMB` (14,087 bytes) and `EGGZ/HONKER/HK.sav` (2,046 bytes), then the game exited with code 0.

Call `withOddballzSaves(engine.FS, () => engine._inta_catz_start_game())` after mounting the original game data. This restores original creature files before the guest starts and saves them in one IndexedDB transaction after a successful native exit. Chromium refreshed, reopened the stock Honker egg, and traced the original engine reading both files. The player must exit through the original controls to save. Playpen repaint trails and the remaining eggs and toys still need verification.

The lift emits two fail-fast direct-call stubs at global segment 67 offsets `02FE` and `1922`. The fixups next to their call sites suggest that the decoder read exception metadata as code. Neither was reached in the startup run.
