# INTA companion core

This dependency-free Rust crate is the shared behavior core for the customer
website companion. It provides animation scheduling gates, source-frame duration
and finite-work limits, context-to-animation decisions, typed navigation intents,
and an explicit support-request state machine. The browser's `mascot.js` is the
DOM, sprite, focus, speech and input adapter.

The browser loads the compiled `customer/assets/mascots/companion-core.wasm` and
uses its exported decisions. A small equivalent JavaScript compatibility path
keeps contact actions working if WebAssembly is unavailable. `getState().runtime`
and `data-runtime` distinguish `rust-wasm` from `javascript-compatibility`.

The module accepts only integer IDs and flags. It does not see customer names,
contact details, free-form messages, access tokens, or device information. It does
not parse raw ACS binaries, perform repair actions, or authenticate customers.

## Build and test

The dependency-free build script compiles and executes the native tests, builds
the CLI and browser WASM asset. `companion-core.build.json` records the compiler,
the `src/lib.rs` hash, the built CLI and WASM hashes, and CLI checks:

```sh
node native/inta-companion-core/build-core.mjs
node customer/assets/mascots/validate.mjs
```

Set `RUSTC` to an absolute compiler path when using a portable toolchain. The
compiler needs its native standard library and the `wasm32-unknown-unknown`
target. Native release output is `outputs/tools/inta-companion` (or `.exe` on
Windows), kept separate from web deployment files.

The standard Cargo workflow is also supported:

```sh
cargo test --manifest-path native/inta-companion-core/Cargo.toml
cargo build --release --manifest-path native/inta-companion-core/Cargo.toml
rustup target add wasm32-unknown-unknown
cargo build --release --target wasm32-unknown-unknown --lib --manifest-path native/inta-companion-core/Cargo.toml
```

The Cargo commands above are for local development. To refresh the shipped
browser runtime, run `node native/inta-companion-core/build-core.mjs` from the
repository root. It writes `companion-core.wasm` and `companion-core.build.json`
together under `customer/assets/mascots/`. Do not copy only the Cargo-built WASM
over the shipped file: CI checks the `src/lib.rs` and WASM hashes against the
receipt. It does not validate `src/main.rs` against that receipt. No JavaScript
glue generator or third-party Rust crate is needed.

## CLI

```sh
inta-companion abi
inta-companion animate 15
inta-companion context 2
inta-companion request 1 2
```

Commands return `{"result":N}`; invalid arguments exit with code 2.

- Animation flags: enabled=1, motion=2, page-visible=4, in-view=8,
  reduced-motion=16. Animation requires all first four and no reduced-motion flag.
- Contexts: home=0, services=1, schedule=2, contact=3, games=4, account=5,
  success=6, remote=7.
- Animations: Wave=1, Explain=2, Writing=3, SendMail=4, Pleased=5,
  Congratulate=6.
- Actions: schedule=1, contact=2, games=3, tour=4, email=5, call=6.
- Request states: idle=0, draft=1, reviewed=2, opened=3, confirmed=4, error=5.
- Request events: reset=0, edit=1, review=2, open=3, confirm=4, fail=5.

Opening an email client produces `opened`, never `confirmed`. Only an explicit
host confirmation event after opening may mark the request confirmed. Editing
returns to draft, errors are explicit, and reset returns to idle.
