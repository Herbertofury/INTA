# INTA Admin · local review desk

Review the full [tool catalog](../../data/tools.json), its [acquisition evidence](../../data/tool-access.json), and the bundled [News edition](../../data/news-digest.json) with its [publisher records](../../data/news-sources.json). The binary embeds the same source files the hub uses. Rebuild to change the bundled edition. There is no scheduled fetch. **Open source** is an explicit external HTTPS action.

Use [Rust](https://www.rust-lang.org/) with the Windows MSVC target and the pinned toolchain in this directory. Run `cargo test --locked` and `cargo build --locked`. Open `inta-admin.exe` for the native interface. [GPUI](https://github.com/zed-industries/gpui) and its platform backend are pinned together at 0.3.0. The macro crate needs a newer standard library than 1.99 supplies. The component library evaluated at 0.13.0 defaults to a different prerelease GPUI package, so this view uses native controls directly.

| Action | Shortcut |
| --- | --- |
| Tools, News, review queue | Ctrl+1, Ctrl+2, Ctrl+3 |
| Search all record fields | Type or paste with Ctrl+V |
| Clear search | Escape or Ctrl+K |
| Select a result | Up or Down |
| Add to review or remove | Enter |
| Toggle the complete record and evidence | Ctrl+E |
| Copy a source citation | Ctrl+C |
| Open the source | Ctrl+O |

## Local review API

The companion console program `inta-admin-review.exe` uses the same per-profile [SQLite](https://sqlite.org/) database at `%LOCALAPPDATA%\INTA\Admin\review-v1.sqlite3`. Use a separate Windows profile for separate operators. Reopen the desk after changes from another process. Existing snapshots remain in the queue when the source edition changes. The digest verifies accidental corruption and does not authenticate the publisher.

- `list tools defender`, `list news` and `list review` return schema 1 JSON with case-insensitive search, stable record keys and SHA-256 versions.
- `save SHA256` and `remove SHA256` act on that exact local version. Repeat requests for an already matching current record report no change.
- `export review` includes each full review snapshot as a string. Hash the UTF-8 bytes of that string to check the version. Other shelves and optional search terms work with export too.
- Success returns exit 0. Invalid commands, unknown versions and storage failures return exit 1. The queue is private local working data. No command approves, deploys or publishes anything.

The automated suite covers the native test window, input, two window sizes, catalog coverage, retention across editions, hash checks, denied writes and console persistence across separate processes. A real display, accessibility qualification, authenticated workflows and release packaging remain separate acceptance checks.
