# Flagship upstream acquisition

Evidence for [#130 T001–T007 and G001](https://github.com/Herbertofury/INTA/issues/130), [#113](https://github.com/Herbertofury/INTA/issues/113), and [#118](https://github.com/Herbertofury/INTA/issues/118). Captured December 3, 2026. GitHub archive revisions were compared to the upstream Git trees. Upstream smoke builds and INTA runtime qualification are tracked separately.

Original snapshots live under the canonical INTA development root in `I:/INTA/site-flagship/outputs/flagship-upstream/`. The directory is ignored by Git. This keeps guest images, third-party assets, and large source packages out of the public site source. `inventory.json` in that directory records SHA-256 and size for each archived file, plus its containing archive digest. Verify digests before using the sources. Re-acquire by the explicit revision if an archive changes or is unavailable. Preserve the old manifest until a revision change is reviewed.

## PC Anatomy

[Source f73dce974db8f6c7ca4c0244d855c4f472557289](https://github.com/brickshow/pc-anatomy/tree/f73dce974db8f6c7ca4c0244d855c4f472557289) · [archive](https://codeload.github.com/brickshow/pc-anatomy/tar.gz/f73dce974db8f6c7ca4c0244d855c4f472557289)

- Archive 43,691,077 bytes. SHA-256 `9305d39783207838caffca7cd66818c0153aad9510b3b2948909efc3eabff34e`.
- The source snapshot contains the MIT-licensed application, Next.js and Vinext build definitions, a component taxonomy, interactive visitors' guides, and 18 GLBs in `public/models/`. Its Next production build and all six upstream SEO tests passed against the local production server. The assembly uses `system_unit_update.glb`, with component-specific models identified in `src/lib/components.ts`. The tree provides GLB delivery models. No editable Blender originals were located in that tree.
- Preserve the per-model credits. The Ryzen 5 3600, ASUS H510M-K board and MSI RTX 3080 Gaming X Trio have explicit CC BY 4.0 attribution in the source. The G.Skill Trident Z Neo RAM model has an explicit CC BY-NC-ND notice. Confirm the applicable separate model grant for commercial adaptation where needed. Do not infer physical compatibility from the teaching lineup. The displayed AMD CPU and Intel H510 motherboard have different sockets.
- Reuse the viewer, hotspot coordinates, assembly model and educational metadata for the anatomy exhibit. Bind customer configurations to an exact-SKU source where model geometry and dimensions are confirmed.

## daedalOS

[Source ed9c7a54cc50a6e9125333743164830ad56779a5](https://github.com/DustinBrett/daedalOS/tree/ed9c7a54cc50a6e9125333743164830ad56779a5) · [archive](https://codeload.github.com/DustinBrett/daedalOS/tar.gz/ed9c7a54cc50a6e9125333743164830ad56779a5)

- Archive 189,419,155 bytes. SHA-256 `859a3c43ba9bd51363e3c63b6064ce55f70f5f3c41db15fe2a5ede06a9130302`.
- The source snapshot includes the MIT desktop engine, virtual filesystem, shipped public applications, assets and dependencies, each with its own upstream notices in `public/CREDITS.md`. The original animated Milky Way fallback implementation is in `components/system/Desktop/Wallpapers/Galaxy/` and registered as `GALAXY` in `Wallpapers/constants.ts`.
- Install the locked dependencies with `yarn install --frozen-lockfile --non-interactive`, then `yarn build`. The build regenerates its filesystem and search indexes, runs `next build --webpack`, and minifies the export in `out/`.
- The pinned build reads root-absolute assets such as `/_next/`, `/System/` and `/.index/fs.9p.json`. Serve an unmodified export at a dedicated static origin's root. To serve it under a path prefix, add a Next.js base path and adapt public asset requests and postprocessing while keeping virtual filesystem paths intact. Verify network requests under both INTA release bases before deployment. Upstream development adds COOP `same-origin` and COEP `credentialless`.
- Use its actual runtime and preserve app and filesystem functionality. Maintain separate saved environment profiles with stable guest IDs and explicit pause/resume. Exact OS-specific shell adapters and original OS resources still need implementation and parity checks.

## Infinite Mac

[Source 3988e4d2fe6b1883b653b8da0d72a9f6955c63d9](https://github.com/mihaip/infinite-mac/tree/3988e4d2fe6b1883b653b8da0d72a9f6955c63d9) · [archive](https://codeload.github.com/mihaip/infinite-mac/tar.gz/3988e4d2fe6b1883b653b8da0d72a9f6955c63d9) · [embedding guide](https://infinitemac.org/embed-docs)

- Archive 568,346,917 bytes. SHA-256 `b04be54f5968d9288496b507508eef8f44d84028983bdecec9a723475e28333b`. Apache-2.0 project source, separately governed guest disks, third-party software, ROMs, fonts and emulator submodules.
- The project includes built emulator WASM in `src/emulator/worker/emscripten`. Its upstream build requires Node.js 26 or newer, `npm install`, the Python tooling installed via `npm run build-tools`, and disk/library imports for the chosen deployment. Its minimal build instructions cover System 1 through System 7.5.5. That is only part of its guest catalog.
- Pinned first-level sources acquired at `UniversalDetector` ff71ad9687b3fff049394c6e9c6455e0545a4a96, `XADMaster` 7c50e03f96076fc699f92789fd2a34efd69637ff, `dingusppc` f87f6bf0df53ab3023ff2442bc01100c880d20ca, `macemu` 678e5ca152943940ed11b83a7d873eb5949163fe, `minivmac` 0bcab1d51ce240489b98b21b744ddfcddf01659e, `pearpc` 41ff753571a027e989cc894cadfba2c4b3226870, `previous` 0196840c24d05eb6f45687cb5711e238db284b6a, and `snow` a65dc2bc6593f887bc738babd5a34d2eaf3c8b42. `dingusppc` adds `thirdparty/capstone` ab8892658790eb44f03b9047c6765bc3812d1ae1 and `thirdparty/cubeb` f8633c0c9217ed5499fdda391946d416c52e6809. `snow` adds `testdata/m68000` 64b253116a3de04aaac4346c43680960dc9b67e5 and pins `testdata/65x02` 2f6980a2d95757486c7bee24355c360e40e2a224 with Git submodule update disabled. The latter upstream tree is approximately 5.17 GB uncompressed and its archive transfer timed out.
- The official `https://infinitemac.org/embed` endpoint returned HTTP 200 and cross-origin resource policy. Use its documented ready/pause protocol and a source-and-origin-checked message bridge, retain the original iframe node during monitor fullscreen, and verify saved-state behavior for each machine. The INTA Worker allows this exact origin. In Chromium, the System 1.0 guest reported `emulator_loaded`, and the viewport fullscreen fallback preserved the same iframe node. Verify independent guest persistence and browser storage in embedded mode separately from native top-level launches. The provider's software library includes external downloads and separate disk assets to reconcile before claiming complete parity.

## Bruno Simon folio-2025

[Source 70764a94756cc4de564e493c8ba46c4b5fe03ed1](https://github.com/brunosimon/folio-2025/tree/70764a94756cc4de564e493c8ba46c4b5fe03ed1) · [archive](https://codeload.github.com/brunosimon/folio-2025/tar.gz/70764a94756cc4de564e493c8ba46c4b5fe03ed1)

- Archive 288,852,316 bytes. SHA-256 `7d43219dbb3ee8d7ebec9e7140d9994f8a7e4c841abc7ab4ea445fae65ed3631`.
- The source includes MIT client code, editable `resources/folio-2025.blend` and `resources/models/bruno-sudo.blend`, original runtime models and textures, shaders, effects, and creator-identified CC0 music. Preserve source notices and credits. The creator explicitly omits his backend in `sources/index.html`; the client supports offline mode when `VITE_SERVER_URL` is absent.
- The relative-base Vite build emits `dist/`. The original build passed under Node 26.13.1 and Vite 8.3.5, with 971 files and 210,239,852 bytes. `node scripts/build-free-roam.mjs` builds the lazy INTA version from the pinned archive, preserves the original runtime music MP3s and their CC0 attribution, and retains the larger WAV masters in the acquisition archive. It writes a checksummed asset list in the generated manifest. Keep the existing Three.js WebGPU/TSL renderer and Rapier WASM physics loop. Replace biography, external links, station captions, analytics and portfolio-specific interface copy in `sources/index.html`; extend the world through `sources/Game/World/`, spawn data and `sources/Game/InteractivePoints.js`. Keep `Game.js` lifecycle, controls and online-independent game systems. Add INTA world station actions and a shared build-state bridge at those triggers.
- Keep the world lazy and independent of the ordinary customer shell. A nested Vite build still requires verifying runtime paths, renderer fallback, input and audio cleanup. INTA-owned online functionality is separate from the public upstream snapshot.

## BuildCores

[Public SDK documentation](https://buildcores.github.io/buildcores-render-client/sdk/get-started/) · [source abffaee25fd8a1c9b119e6724499bb80afebd2fe](https://github.com/buildcores/buildcores-render-client/tree/abffaee25fd8a1c9b119e6724499bb80afebd2fe) · [archive](https://codeload.github.com/buildcores/buildcores-render-client/tar.gz/abffaee25fd8a1c9b119e6724499bb80afebd2fe)

- Public SDK/documentation archive 6,906,808 bytes. SHA-256 `c3a5136c1f68dfc6e33039a826302cdd6f08234c9f4a04a118047040a6c1839d`.
- The partner backend requires a staging API key, customer ID and key ID, plus viewer registration followed by short-lived guest access tokens. The official hosted viewer supports BuildCores IDs and catalog mapping via supported product identifiers. The public package supplies no full merchant backend, SKU geometry export or all catalog data.
- Drive search for the provider name returned no matching delivery. Obtain the previously approved source/model package, staging credentials and verified SKU mappings from the vendor partner channel. Keep credentials server-side. If proceeding through the SDK, acquire its production credentials after testing.

## Desktop98

[Hosted recreation](https://www.desktop98.com/) · [operator and terms](https://www.desktop98.com/terms)

- The actual desktop endpoint returned `X-Frame-Options: SAMEORIGIN`. The application depends on accounts and live social services for some advertised functionality, and its hosted terms specify age 18+. No complete creator source export was found in the connected Drive.
- The operator's delivery path is a licensed source, asset and backend integration package or a provider-approved embeddable endpoint. Verify its separate chat/account moderation and persistence requirements against INTA's website release contract. Source, guest persistence and public integration remain open.

## PCPartPicker

[Service](https://pcpartpicker.com/) · [contact](https://pcpartpicker.com/contact/) · [public GitHub organization](https://github.com/PCPartPicker)

- The main, contact and UK endpoints returned HTTP 403 challenge responses to this workspace. The public GitHub organization has no public storefront/catalog repository. Connected Drive search returned no matching export.
- Obtain the approved repository/package or supported partner feed with stable IDs, region, product variants, compatibility metadata, observed price history and timestamped offer provenance. Provider access and complete parity remain open.

## Authentic operating-system assets

The local Windows 11 Pro installation reported build `22631`. Its stock system wallpaper `C:/Windows/Web/Wallpaper/Windows/img0.jpg` is 1,602,752 bytes and SHA-256 `a37491a5e479e191cfe547b484426037455ce8aacff7ab15f91925330c24864f`. The digest matches `customer/assets/wallpapers/windows-11.jpg` byte-for-byte. This is an installed OS asset, independent of the machine user's wallpaper selection. Repeat acquisition, provenance and visual checks for each advertised OS release and asset category. No personal wallpaper, credentials or unrelated local files were read.

## Existing INTA display path

`customer/workstation.js` owns the physical monitor, existing desktop, window/task state, original fullscreen and fallback classes, and the emulator application. `customer/environment-workstation.js` currently changes appearance attributes and labels on that one window manager. The existing emulator opens as a window inside it. Preserve those paths while developing the replacement monitor surface. Fullscreen must resize or restyle the active surface in place without reparenting or replacing a live iframe or emulator canvas. Use a stable session registry and distinguish guest-managed state from INTA's simulated hardware and fault state. Existing scope, source acquisition and build evidence alone leave G001, G002, G003, G009 and G010 open.

## Windows hardware inventory

The PC Builder report importer accepts the same model-only JSON from the PowerShell scanner and the portable Rust launcher. The launcher invokes the installed Windows CIM queries only after `--scan`. It writes JSON to standard output for review and never connects to the site. Build it with `rustc --edition 2024 -C opt-level=s -C strip=symbols native/inventory-scanner/windows_inventory.rs -o outputs/flagship-execution/inta-windows-inventory.exe`.

A local Windows desktop run produced CPU, graphics, motherboard, individual memory-module and storage groups. The real output opened in PC Builder's review pane. The existing INTA Local Development key embedded an Authenticode signature in the local test binary. Windows reported its certificate chain as untrusted. Distribution through PC Builder requires the approved public signing identity and the laptop, pairing and recovery checks in G007.