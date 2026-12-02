# Dogz 1995 browser startup

The browser adapter links the original lifted Dogz WAD, DOGZDLL, THINK and NEURON against INTA's Win16 host. The build applies cross-module relocations to the original vtables and uses the original bitmaps and WAV resources.

Set `$dogz` to the private Dogz translation directory containing `work/src`, `work/runtime` and `work/mem_image.bin`. Reuse the pcrecomp and Emscripten checkouts configured for [Catz](../petz-catz/README.md).

```powershell
./native/petz-dogz/build.ps1 -Translation $dogz -Pcrecomp "$refs/pcrecomp" -Emscripten "$refs/emsdk/upstream/emscripten"
```

Chrome displayed the original Dogz toolbar. Clicking the blue ball played the stock narrated fetch tutorial. The currently tested files enter Adoption Kit mode. Retail adoption, actual fetch and save restoration are still open.
