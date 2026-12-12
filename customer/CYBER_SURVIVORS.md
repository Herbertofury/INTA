# Cyber Survivors

The Arcade loads the station renderer when Cyber Survivors opens. The 3D view and 2D fallback use the same fixed-step simulation, stage geometry, cargo positions and threat state. The legacy Portal arena continues to use its own layout and retains its existing save format.

Each environment occupies 12,880 by 6,000 simulation units across 35 relay districts. The atlas plots routes and allows return travel to surveyed relays. Defense packets travel and resolve damage on impact. The customer game uses the official Rapier 2D 0.19.3 WebAssembly distribution for the planar player and cargo bodies, machinery, friction, and impulses. Packet Pinball shares this on-demand module. The portable solver supports browsers with unavailable WebAssembly.

Rapier source package: https://registry.npmjs.org/@dimforge/rapier2d-compat/-/rapier2d-compat-0.19.3.tgz. The bundled module is package/rapier.mjs, SHA-256 e4069b4caf6c19404c7de2b9464159b1c8ed272f6a4902191b8a2945ed89a8a4.

## Art sources

- **Kenney Space Kit, CC0.** The original GLBs and license were retrieved from the [pinned Space Kit copy](https://github.com/chandlercv/simpit-game/tree/cb4a72131dd8a5df4bd9314def60d2a5a440035d/assets/cc0/kenney-space-kit). [Creator's release](https://kenney.nl/assets/space-kit).
- **Kenney Modular Space Kit 1.0, CC0.** The hatch, corridor and shared texture were copied from the creator's `Models/GLB format` directory, keeping their original paths within that directory. [Creator's archive](https://opengameart.org/sites/default/files/kenney_modular-space-kit_1.0.zip).
- **Application icons.** [YARA-X v1.25.0](https://github.com/VirusTotal/yara-x/blob/v1.25.0/site/assets/favicon.png), [Suricata](https://suricata.io/wp-content/uploads/2021/01/cropped-favicon-192x192.png), [Restic](https://restic.net/apple-touch-icon-144-precomposed.png). Restic appears as a related example for the backup upgrade.
- The in-game drones are original designs. Field notes link their names to documented threats and defensive responses in the shared catalog.
- **Three.js 0.187.0 (MIT)** and its GLTFLoader are bundled for WebGL. The license ships alongside the bundle. Run `node scripts/build-survivors-renderer.mjs <installed-upstream-node_modules>` to regenerate the renderer using Three.js 0.187.0 and Rolldown 1.2.16.

SHA-256 of original artwork bytes, relative to `assets/cyber-survivors/`:

```text
2b7b4950f5a1430ccf7d3469c21b837dc52ec61538dcdbcf875529767d68d752  chimney_detailed.glb
1020c2f86d3653caf475690c632838ac54e4adc963abc7831c6056f71499bff3  structure_closed.glb
3c156127373395cd45bfb7772936c56b06e4bcf33101da7a5030f17e5d8acae5  machine_barrelLarge.glb
ef27f43718c846297f90a0b20446b13c6a1f092cd995ea730f27d6e003efd1e0  turret_single.glb
8a95781be23b35ebb39ad90278affc03140c75d4d055027e98be0313de084451  barrel.glb
2033c7cc0da6c2fdb2d3df6799b746c01c72537661f04b6e369f79b04ed15fa8  corridor-wide.glb
b9676e838c605699e164c4c1779262bf47db1562a1504ceb29764828cbaa80c2  craft_cargoA.glb
3b881f23ef96ba51fd63b5f32ea095b8e26917b21f9b3908163b00234dc324fe  gate-door-window.glb
bbfa33a2e7c7eff7d9ee12f64255249b7e2f5d4b2ada2d681aa35cf38ba599bc  machine_generatorLarge.glb
9d49e70d51515bc38628fb0d6e43f4eda7f9cd5326882fd02e8815e61f2259d7  machine_wireless.glb
f30379abd7d772a2fdc52ebb72ad2b5fc94768343cb8f6788614820f632c5e63  meteor_detailed.glb
143dd36b2c427e3201110967a18fd836bc7aa8002dbf3e44efa42c75fbb44ae5  satelliteDish_detailed.glb
5aa7d186416e85310d99308c8e5510ededda181f3354ba9f4887cd56273f2b1e  Textures/colormap.png
421a1dfd90c7a8603f9839ea6028798dc4cabfc0db9aaf6255f9ec291c7ea560  restic.png
a6aa6de024f34e3980f455f4680db4ab71aea12883b1ce0bed934a8553514ee5  suricata.png
95046f10d5d79ca74c9819add5c92da2fe495f775c8bebe23c7a9627fd44262b  yara-x.png
```
