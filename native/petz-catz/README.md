# Catz 1996 for the INTA website

This host runs an ahead-of-time WebAssembly translation of the original Catz executable and its Win16 libraries. The customer app uses the engine's own Desktop mode, original adoption dialogs, toy shelf, animation, and guest profile writes.

The translation inputs are [catz-recomp](https://github.com/sp00nznet/catz-recomp/tree/0b8c8aa05f1087d388d4f09ac431f3263efdc34e) and [pcrecomp](https://github.com/sp00nznet/pcrecomp/tree/c15bbe6280b61a04baa62157c71962578f8f2827). Apply `pcrecomp.patch` to the latter. In the configured development root, use the original distribution to prepare `catz-recomp/game`. Run its `tools/relift.py` with `PCRECOMP_DIR` pointing to the patched checkout. This generates `work/src`, `work/runtime`, and `work/mem_image.bin`. The local build used Emscripten 7.0.1.

Call `build.ps1` with `-Translation` pointing to that Catz checkout, `-Pcrecomp` pointing to the patched checkout and `-Emscripten` pointing to the SDK's `upstream/emscripten` directory. Package the output, the relocation image and the original media with `scripts/package-catz-runtime.mjs`. The release carries a manifest with the content digests. INTA's browser edition uses its authorized registration-free startup path.

The WebAssembly runtime and original media live in release storage. The release pack excludes local registration profiles and saved pets. Pet data created in the customer website stays in IndexedDB on that site origin.
