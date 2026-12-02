# Petz Win32 recompilation probes

These development probes lift code from the supplied Petz executables ahead of time. The genetics probe exercises three original `Allele` routines and has no WebAssembly imports. It covers Petz 3 v3.00.01, retail Petz 4 v4.00.01, the inspected Petz 4 v4.2 executable, and Petz 5 v5.00.01. Each edition has its own executable and routine provenance. The compiled output is content-addressed, so equivalent outputs share one file.

The probe is a callable module for checking the original calling convention and branch results. A complete game requires the original Windows startup, libraries, resource DLLs, renderer, audio, and input. The probe neither creates a game window nor loads pets.

## Build the Petz II startup probe

Use the qualified shared `Petz II.exe` and the matching extracted retail installer directory. The recipe checks the executable SHA-256 and image layout, then translates the engine, its original MSVCIRT library, and the edition's stock breed and toy libraries. The selected installer content stays in the ignored build stage.

```powershell
$refs = 'I:/INTA/build-references'
$petz2 = "$refs/catz5-mac/build/petz-win32/petz2-retail"
py -B native/petz-win32/lift-petz2.py --executable $exe --installer $installer --edition catz --pcrecomp "$refs/pcrecomp" --emsdk "$refs/emsdk" --out $petz2
py -B native/petz-win32/serve-petz2.py --stage $petz2 --executable $exe --resource $resource --fonts "$env:WINDIR/Fonts"
```

Set `$resource` to the original installation's `Resource` directory. The optional font path reads Microsoft Sans Serif and Times New Roman from the local Windows installation. Open `http://localhost:4281/` in Chrome. The native adapter supports the two ADPCM formats found in the original sound banks. Both decoded with actual Catz II samples, including partial final blocks.

Select **Save adopted Petz in this browser** before starting to preserve the original adopted-pet files in IndexedDB. The registration prompt remains part of the original startup. **Quit Petz II** runs the original shutdown and finishes pending browser saves.

Chrome initialized all 20 stock Catz II toy modules and all five base breeds. It accepted a local retail registration through the original dialog, adopted a B+W Shorthair through the original pledge, and restored the same pet through the original shelf after a page refresh. The other five Catz II breed files provide companion resources. Other breeds and gameplay combinations still need parity testing.

For the original Dogz II installer extraction, pass `--dogz-installer $installer` to the probe server in place of `--resource`. Chrome initialized all 21 stock Dogz II toy modules and the five base breeds, reached DirectSound, and drew the original Dogz desktop and shelf. The test also mounted the five companion breed files and 34 stock wallpapers. Adoption and saves still need verification.

## Translate the retail Petz 3 and 4 executables

Use the supplied retail `Petz 3.exe` or `Petz 4.exe` for `$exe` and select `petz3` or `petz4` for `$edition`.

```powershell
py -B native/petz-win32/lift-petz34.py --edition $edition --executable $exe --pcrecomp "$refs/pcrecomp" --out "$refs/catz5-mac/build/petz-win32/$edition-retail"
```

The verified runs translated 16,575 and 17,763 entry points respectively, with zero translator errors or unimplemented instructions. Generated C and provenance remain in the ignored stage. Full-browser startup and original gameplay still require edition-specific host and content testing.

## Preview the original Catz II Adoption Kit on the customer site

Use the original three-disk Catz II Adoption Kit directory included on the Dogz II retail disc or the Petz II Add-On Pack. Keep all extracted media and compiled files in the existing ignored build area.

```powershell
py -B native/petz-win32/extract-petz2-kit.py --kit $originalKit --pcrecomp "$refs/pcrecomp" --out $kitMedia
py -B native/petz-win32/lift-petz2.py --executable "$kitMedia/Petz II.exe" --pcrecomp "$refs/pcrecomp" --emsdk "$refs/emsdk" --out $kitBuild --installer $kitMedia --edition catz-kit
py -B native/petz-win32/package-petz2-kit.py --stage $kitBuild --kit $kitMedia --out $kitPackage
$env:INTA_PETZ2_STAGE = $kitPackage
node scripts/customer-dev-server.mjs --host 127.0.0.1 --port 4298
```

Open `http://127.0.0.1:4298/?petz=2` and choose **Play with Petz**. The native kit runs the original Catz II executable and its own introduction, five breeds and three toys. Chromium reached the original Adoption Center and brought a B+W Shorthair out through the stock breed picker without a serial. The kit’s Adopt Now opens its original ordering dialog. Retail adoption and IndexedDB persistence are verified through the separate Petz II loopback probe.

## Build the genetics probe

Use Python 3.11 or later with `capstone` and `pefile`, the existing Emscripten SDK, and the pinned [pcrecomp c15bbe6](https://github.com/sp00nznet/pcrecomp/tree/c15bbe6280b61a04baa62157c71962578f8f2827) checkout. Point `$exe` to a supplied original executable. Run these commands from the INTA checkout root.

```powershell
$refs = 'I:/INTA/build-references'
$probe = "$refs/catz5-mac/build/petz-win32"
py -B native/petz-win32/build-allele.py --executable $exe --pcrecomp "$refs/pcrecomp" --emsdk "$refs/emsdk" --out $probe
Get-ChildItem -LiteralPath $probe -Filter 'petz-allele-*.wasm' | ForEach-Object { node native/petz-win32/test-allele.mjs $_.FullName }
```

Only the supplied source file is read. Keep the generated C, Wasm and provenance in the ignored build directory. The three exported functions receive fixture values for the original `Allele` object fields at offsets `0x04`, `0x0c` and `0x10`.

## Prepare the Petz 5 main image

Use the supplied Petz 5 v5.00.01 executable with SHA-256 `908052f1321f70533e1369c748c92462da24089af6b1fd97939a2b2caa6872ab`. This revision shares the image base, entry point and inspected function addresses with the executable expected by [catz5-mac 16cba66](https://github.com/syleront/catz5-mac/tree/16cba66), which pins [recomp-kit f6f641e](https://github.com/syleront/recomp-kit/tree/f6f641e139bc9bf8b6d70d615448fcdf926db752). The original bytes are re-read for every listed body.

The pinned upstream translator consumes Ghidra-style listings. The adapter prepares that format using the reviewed pcrecomp catalog and recomp-kit's own bounded instruction decoder. It records the few exact non-entries and corrected lengths that were verified against the executable's relocations and instruction boundaries.

```powershell
$upstream = "$refs/catz5-mac"
py -B "$refs/pcrecomp/tools/disasm/disasm32.py" $exe --output "$probe/petz5-functions.json"
py -B native/petz-win32/prepare-recomp-kit.py --executable $exe --upstream $upstream --catalog "$probe/petz5-functions.json" --stage "$probe/kit-stage"
py -B "$upstream/kit/tools/recomp/translate.py" --game "$probe/kit-stage" --out "$probe/kit-gen" --report "$probe/kit-translation.json"
```

The main-image translation is a separate stage from the browser host. The 32-bit content modules need their own verified relocation and translation, followed by real startup and renderer tests with execution limited to translated functions and native API shims.

## Build the strict browser host

The build emits native tail calls for terminal guest transfers, including the original image decompressor. The source stage preserves normal calls and pre-dispatch hooks.

Run the staged host without the pinned kit's x86 interpreter or heap instruction decoder. The CMake overlay drops those objects and uses the generated address table, translated module registry and native API shims. A missing indirect target records discovery evidence and stops with its address. The optional POSIX CPU sampling profiler is disabled in the Wasm build because Emscripten does not expose a native program counter through `ucontext`.

```powershell
$kit = "$upstream/kit"
$source = (Resolve-Path -LiteralPath native/petz-win32).Path
py -B "$source/prepare-strict-aot.py" --kit $kit --generated "$probe/kit-gen" --out "$probe/strict-host"
New-Item -ItemType Directory -Path "$probe/recomp" -Force
New-Item -ItemType Junction -Path "$probe/recomp/gen" -Target "$probe/kit-gen"
. "$refs/emsdk/emsdk_env.ps1"
cmake -S $kit -B "$probe/kit-web-config" -G Ninja --toolchain "$refs/emsdk/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake" -DCMAKE_BUILD_TYPE=Release "-DRECOMP_GAME_DIR=$probe/kit-stage" "-DPOP_BUILD_ROOT=$probe" -DPOP_TRANSLATE=ON -DRECOMP_VIDEO=OFF "-DCMAKE_PROJECT_TOP_LEVEL_INCLUDES=$source/strict-recomp-kit.cmake" "-DRECOMP_STRICT_OVERLAY_DIR=$probe/strict-host" -DCMAKE_C_FLAGS=-pthread -DCMAKE_CXX_FLAGS=-pthread
cmake --build "$probe/kit-web-config" --target recomp_app --parallel 6
py -B "$source/optimize-web-tail.py" --wasm "$probe/web/recomp/Catz5Recomp.wasm" --emsdk "$refs/emsdk"
```

The upstream browser host also needs a secure, cross-origin-isolated page and a WebGPU adapter. Its launcher stores the original executable beside the rebased content modules in origin-private storage. Your original files should be read from outside the browser profile and remain untouched. [recomp-kit browser host documentation](https://github.com/syleront/recomp-kit/blob/f6f641e139bc9bf8b6d70d615448fcdf926db752/README.md#run-in-a-browser)

## Qualify optional content modules

Use the upstream `rebase_content.py` against the supplied Petz 5 content tree. This example selects the original Adoption Center, Family Room, and Editor scenes, five original breeds, and the Auto-Rolling Ball toy. Pass the original extracted game-content directory as `$content`.

```powershell
$modules = @('Adoption Center.env', 'Family Room.env', 'Editor.env', 'Alley Cat.cat', 'Calico.cat', 'Tabby.cat', 'Mutt.dog', 'Scottie.dog', 'Auto-Rolling Ball.toy')
$only = foreach ($name in $modules) { '--only'; $name }
py -B "$upstream/tools/rebase_content.py" $content --out "$probe/aux-media" --toml "$probe/aux-media/modules.toml" @only
foreach ($name in $modules) {
  py -B "$refs/pcrecomp/tools/disasm/disasm32.py" "$probe/aux-media/$name" --output "$probe/aux-media/$name.functions.json"
}
py -B "$source/prepare-recomp-kit.py" --executable $exe --upstream $upstream --reuse-listings "$probe/kit-stage/listings" --aux-fragment "$probe/aux-media/modules.toml" --stage "$probe/aux-stage"
foreach ($id in @('adoption_center_env', 'family_room_env', 'editor_env', 'alley_cat_cat', 'calico_cat', 'tabby_cat', 'mutt_dog', 'scottie_dog', 'auto_rolling_ball_toy')) {
  py -B "$kit/tools/recomp/translate.py" --game "$probe/aux-stage" --module $id --out "$probe/aux-gen/aux-$id" --report "$probe/aux-gen/$id.json"
  New-Item -ItemType Junction -Path "$probe/kit-gen/aux-$id" -Target "$probe/aux-gen/aux-$id"
}
py -B "$source/prepare-strict-aot.py" --kit $kit --generated "$probe/kit-gen" --out "$probe/strict-host"
cmake -S $kit -B "$probe/kit-web-config" "-DRECOMP_GAME_DIR=$probe/aux-stage"
cmake --build "$probe/kit-web-config" --target recomp_app --parallel 6
py -B "$source/optimize-web-tail.py" --wasm "$probe/web/recomp/Catz5Recomp.wasm" --emsdk "$refs/emsdk"
```

The original names and full-edition guest addresses are retained. The browser loader accepts staged auxiliary modules beside `Petz 5.exe` and under the original installer directories `Resource/{Area,Catz,Clothes,Dogz,Toyz}`. Both paths use the expected rebased SHA-256 for each module.

The inspected installer matches 392 code-bearing stock modules across breeds, toys, clothing and playscenes. All passed translation and linked into one native WebAssembly build. In the Wild West playscene, the preparation step uses a SHA-qualified entry for the original imported JMP. A relocation byte inside that instruction had been misidentified as a separate function. After the documented WebAssembly tail-call pass, private Chromium opened the full-stock original Adoption Center and played original sound. Full-library gameplay still needs verification.

Package the verified browser build with `package-petz5.py --build <recomp-output> --installer-map <installer-file-map.json> --executable <Petz 5.exe> --out <artifact-directory>`. The manifest maps every original install path to its verified bytes and deduplicates equal files before compression. The largest archive piece contains at most 8 MiB before compression. The website stages files into OPFS only when requested and verifies each compressed piece and each original file. Keep the archive in a release asset store. The GitHub Pages and Sites launchers use the same manifest and original engine.

## Verify original startup in Chromium

Use the supplied `data1.hdr` and existing extracted installer files. The inventory matches local files against the installer record’s size and MD5 and reconstructs group directories such as `Resource/Area` and `Skinz`. The MD5 check identifies installer entries. SHA-256 qualifies rebased module bytes before they enter the browser. [InstallShield file format implementation](https://github.com/twogood/unshield)

```powershell
py -B "$source/map-install-media.py" --header $header --extracted $content --modules "$probe/aux-media/modules.toml" --upstream $upstream --out "$probe/installer-file-map.json"
node "$source/test-browser-startup.mjs" $probe $exe $playwright $chrome play-adopt
```

Set `$header` to the original disc’s `data1.hdr`, `$playwright` to the path of an installed Playwright or Playwright Core package, and `$chrome` to the Chrome executable. The test uses a loopback-only origin, Chrome’s isolated test profile, and the original upstream player. It writes a trace under `$probe` and a screenshot under `$probe/playwright`. The original files stay read-only. Native warnings and missing methods remain visible in the trace. A browser start, splash frame, or window title alone does not establish gameplay.

On the inspected retail build, the strict browser host called the original startup entry `0x0059449a`, painted the original Catz 5 / Dogz 5 startup screen through GDI, and played original DirectSound audio. The original Adoption Pledge accepted a pet, wrote an original `.pet` in the isolated browser profile, and opened Family Room. Chromium restored the same original save after refresh. The automated run captured the native name tag and the same SHA-256 for the saved file before and after reload.

Chrome also dragged the original Auto-Rolling Ball out of the supply case. The stock ball displayed its own tooltip and rolled across the Family Room floor as the pet and mice moved independently. With `RECOMP_PETZ5_DESKTOP_ALPHA=1`, the browser presentation uses the original Desktop save-port fill and removes its solid backdrop. A private Chromium test then showed the restored Scottie, supply case and ball over blue and peach webpages. The original Go To menu returned to Family Room with the same save. Website pointer capture still needs integration. The remaining original breeds, toys and scenes need gameplay tests.
