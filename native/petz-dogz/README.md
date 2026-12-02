# Dogz 1995 browser startup

The browser adapter links the original lifted Dogz WAD, DOGZDLL, THINK and NEURON against INTA's Win16 host. The build applies cross-module relocations to the original vtables and uses the original bitmaps and WAV resources.

Set `$dogz` to the private Dogz translation directory containing `work/src`, `work/runtime` and `work/mem_image.bin`. Reuse the pcrecomp and Emscripten checkouts configured for [Catz](../petz-catz/README.md).

```powershell
./native/petz-dogz/build.ps1 -Translation $dogz -Pcrecomp "$refs/pcrecomp" -Emscripten "$refs/emsdk/upstream/emscripten"
```

Chrome followed the original timed splash into Welcome and opened the Play Area. All five stock Dogzhouses responded to clicks. Jowls moved independently in the play area and appeared on the original puppy selection and confirmation screens. Clicking the blue ball played the stock narrated fetch tutorial.

The supplied files enter Adoption Kit mode. Confirming a puppy leads to the original purchase screen, which requires a retail unlock before adoption. Toy mechanics and save restoration need separate verification. Extended operation still needs rendering and stability checks.
