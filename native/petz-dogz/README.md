# Dogz 1995 browser startup

The browser adapter links the original lifted Dogz WAD, DOGZDLL, THINK and NEURON against INTA's Win16 host. The build applies cross-module relocations to the original vtables and uses the original bitmaps and WAV resources.

Set `$dogz` to the private Dogz translation directory containing `work/src`, `work/runtime` and `work/mem_image.bin`. Reuse the pcrecomp and Emscripten checkouts configured for [Catz](../petz-catz/README.md).

```powershell
./native/petz-dogz/build.ps1 -Translation $dogz -Pcrecomp "$refs/pcrecomp" -Emscripten "$refs/emsdk/upstream/emscripten"
```

Chrome followed the original timed splash into Welcome and opened the Play Area. All five stock Dogzhouses rendered. Clicking Jowls's Dogzhouse brought him into the play area, where he moved independently. Jowls also appeared on the original puppy selection and confirmation screens. Clicking the blue ball played the stock narrated fetch tutorial.

The supplied files enter Adoption Kit mode. Confirming a puppy leads to the original purchase screen, which requires a retail unlock before adoption. Toy mechanics and save restoration need separate verification.

The original message loop and segment 006 now use tail transfers. Jowls and the blue ball ran for 2,564 engine frames in Chromium. The preceding build overflowed around 1,400 frames.

The optional `onDogzDesktopFrame` callback presents the original WinG desktop blits with transparency. Chrome displayed independently moving Jowls over ivory and navy page backgrounds. The layer cleared entirely when the original adoption choice opened. The tutorial ball retains its green bitmap matte. Nursery clipping needs further work.
