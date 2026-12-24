#!/usr/bin/env python3
"""Source-only acceptance handoff for #134: cold transfer of v1 playbook marks.

Run only on an authorized browser executor against canonical built HTML:
  python3 tests/browser_checklist_cold_receiver.py --html site/index.html

Optional revision characterization (all three supplied, independently built
by the maintainer using the existing canonical builder; this script never
generates or alters those HTML inputs):
  --reordered-html PATH --material-html PATH --added-html PATH

For client-handoff's full view, reorder unchanged anchored steps so the
first marked anchor moves; materially change the first marked anchored
step's title/detail/requirement without changing its anchor or other rows;
and add one required row without changing existing rows, respectively.
A maintainer must judge materiality; differing text alone cannot prove it.
The expected v1 outcomes below characterize current behavior, not approval
of a future compatibility/recheck policy. Progress files are not customer/case identity or independent verification.
"""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_checklist_checkpoint import scope_controls, upload
from browser_checklist_storage_guidance import DENY_CHECKLIST_WRITE

FULL = "#job/client-handoff"
FOCUSED = "#checklist"
OTHER = "#job/backup-restore"
FULL_SELECTOR = "input[data-check-job]"
FOCUSED_SELECTOR = ".mission-check > input"
VERIFY_SELECTOR = "input[data-check-type=verify]"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def selector(route):
    return FOCUSED_SELECTOR if route == FOCUSED else FULL_SELECTOR


def marks(page, pattern):
    return page.locator(pattern).evaluate_all("(nodes)=>nodes.map(n=>n.checked)")


def blank(page, pattern):
    values = marks(page, pattern)
    assert values and not any(values), "fresh receiver must not inherit marks"
    return values


def mark(page, box):
    box.focus()
    page.keyboard.press("Space")
    expect(box).to_be_checked()


def build_copy(root, name, original):
    # Exact bytes only, copied into isolated fixture paths. No canonical
    # outputs, source files, build tools or existing user paths are touched.
    folder = root / name
    folder.mkdir()
    target = folder / "index.html"
    raw = original.read_bytes()
    target.write_bytes(raw)
    assert target.read_bytes() == raw
    return target, sha(raw)


def profile(runtime, root, name, *, denied=False):
    context = runtime.chromium.launch_persistent_context(
        str(root / name), offline=True, service_workers="block",
        accept_downloads=True, reduced_motion="reduce",
        viewport={"width": 1280, "height": 844},
    )
    if denied:
        context.add_init_script(DENY_CHECKLIST_WRITE)
    page = context.new_page()
    remote = []
    page.on("request", lambda request: remote.append("remote request")
            if request.url.startswith(("http:", "https:")) else None)
    return context, page, remote


def download(page, destination, route):
    with page.expect_download() as event:
        scope_controls(page).locator("[data-checkpoint-save]").click()
    received = event.value
    # Save the raw browser download, do not parse/re-serialize it for transfer.
    received.save_as(str(destination))
    received.delete()
    raw = destination.read_bytes()
    payload = json.loads(raw.decode("utf-8"))
    assert set(payload) == {"format", "version", "jobId", "scope", "entries"}
    assert payload["format"] == "inta-checklist-progress" and payload["version"] == 1
    assert payload["jobId"] == "client-handoff"
    assert payload["scope"] == ("focused" if route == FOCUSED else "full")
    entries = payload["entries"]
    assert entries and all(isinstance(entry[0], str) and type(entry[1]) is bool
                           for entry in entries)
    assert len(dict(entries)) == len(entries)
    assert [entry[1] for entry in entries] == marks(page, selector(route))
    return payload, sha(raw)


def rows(page, route, entries):
    """Compare exact visible requirement content, excluding ordinal labels."""
    details = page.locator(selector(route)).evaluate_all("""nodes=>nodes.map(n=>{
      const step=n.closest('[data-step-anchor]');
      const content=sel=>step?.querySelector(sel)?.textContent?.trim()||'';
      return {title:n.getAttribute('data-check-title'),
        anchor:step?.getAttribute('data-step-anchor')||null,
        detail:content('.step-detail'), command:content('.command-block pre'),
        safety:content('.command-safety')};
    })""")
    assert len(details) == len(entries)
    assert all(row["title"] for row in details)
    return dict(zip((entry[0] for entry in entries), details))


def send(runtime, root, path, route):
    copied, build = build_copy(root, "sender-html", path)
    ctx, page, remote = profile(runtime, root, "sender-profile")
    original = root / "original-browser-download.json"
    try:
        page.goto(copied.as_uri() + route)
        pattern = selector(route)
        values = blank(page, pattern)
        assert len(values) >= 2
        mark(page, page.locator(pattern).first)
        if len(values) > 2:
            mark(page, page.locator(pattern).last)
        payload, digest = download(page, original, route)
        signatures = rows(page, route, payload["entries"])
        assert any(dict(payload["entries"]).values())
        assert not all(dict(payload["entries"]).values())
        assert not remote, remote
        return copied, build, original, payload, digest, signatures
    finally:
        ctx.close()


def characterize(kind, sent, received, source_rows, receiver_rows):
    source_keys = [entry[0] for entry in sent["entries"]]
    receiver_keys = [entry[0] for entry in received["entries"]]
    original = dict(sent["entries"])
    if kind == "same":
        assert source_keys == receiver_keys and source_rows == receiver_rows
    elif kind == "reordered":
        assert source_keys != receiver_keys and set(source_keys) == set(receiver_keys)
        assert source_rows == receiver_rows, "reorder must not change requirements"
        assert any(original[key] and key.startswith("step:anchor:")
                   and source_keys.index(key) != receiver_keys.index(key)
                   for key in source_keys), "move an actually marked anchored step"
    elif kind == "material":
        assert source_keys == receiver_keys, "change content, not identity/order"
        changed = [key for key in source_keys if source_rows[key] != receiver_rows[key]]
        assert len(changed) == 1 and changed[0].startswith("step:anchor:")
        assert original[changed[0]], "material variant must change a marked anchored row"
    elif kind == "added":
        assert set(source_keys) < set(receiver_keys) and len(receiver_keys) == len(source_keys) + 1
        assert all(source_rows[key] == receiver_rows[key] for key in source_keys)
    else:
        raise AssertionError("unknown fixture kind")


def receive(runtime, root, sent, path, route, denied, kind):
    sender_path, sender_build, original, payload, digest, source_rows = sent
    copied, build = build_copy(root, "receiver-html", path)
    assert sender_path.resolve() != copied.resolve()
    assert (build == sender_build) == (kind == "same")
    ctx, page, remote = profile(runtime, root, "receiver-profile", denied=denied)
    pattern = selector(route)
    base = copied.as_uri()
    try:
        # No sender state inherited. Take an independent blank-row identity
        # snapshot before seeding any explicitly synthetic out-of-scope marks.
        page.goto(base + route)
        before = blank(page, pattern)
        receiver, _ = download(page, root / "receiver-blank-diagnostic.json", route)
        receiver_rows = rows(page, route, receiver["entries"])
        assert not any(dict(receiver["entries"]).values())
        characterize(kind, payload, receiver, source_rows, receiver_rows)

        page.goto(base + OTHER)
        blank(page, FULL_SELECTOR)
        mark(page, page.locator(FULL_SELECTOR).first)
        other = marks(page, FULL_SELECTOR)
        outside = None
        if route == FOCUSED:
            page.goto(base + FULL)
            blank(page, FULL_SELECTOR)
            mark(page, page.locator(VERIFY_SELECTOR).first)
            outside = marks(page, VERIFY_SELECTOR)
        page.goto(base + route)
        assert marks(page, pattern) == before

        original_bytes = original.read_bytes()
        assert sha(original_bytes) == digest
        upload(page, original)
        preview = page.locator("[data-checkpoint-preview]")
        if kind == "added":
            expect(preview).to_contain_text("Nothing changed.")
            expect(preview.locator("[data-checkpoint-apply]")).to_have_count(0)
            assert marks(page, pattern) == before
            outcome = "refused-new-required-row"
        else:
            from_file = dict(payload["entries"])
            receiver_keys = [entry[0] for entry in receiver["entries"]]
            expected = [from_file[key] for key in receiver_keys]
            summary = (f"Review restore: 0 of {len(before)} current marks → "
                       f"{sum(expected)} of {len(expected)} saved marks.")
            expect(preview).to_contain_text(summary)
            expect(preview).to_contain_text("other jobs and out-of-scope marks remain unchanged")
            expect(preview).to_contain_text("Marks are from your file, not independent verification.")
            assert preview.locator("li").all_text_contents() == [
                "Mark: " + receiver_rows[key]["title"]
                for key in receiver_keys if from_file[key]
            ]
            assert marks(page, pattern) == before
            preview.locator("[data-checkpoint-cancel]").click()
            expect(preview).to_be_hidden()
            assert marks(page, pattern) == before
            upload(page, original)
            expect(preview).to_contain_text(summary)
            assert marks(page, pattern) == before
            preview.locator("[data-checkpoint-apply]").click()
            expect(page.locator(pattern).first).to_have_js_property("checked", expected[0])
            assert marks(page, pattern) == expected
            outcome = ("accepted-stable-key-despite-changed-requirement"
                       if kind == "material" else "accepted-by-current-v1-row-keys")
            if denied:
                expect(page.locator("#progress-note")).to_contain_text("browser storage is unavailable")
        if denied:
            assert page.evaluate("window.__intaChecklistDeniedWrites") > 0
        if outside is not None:
            page.goto(base + FULL)
            assert marks(page, VERIFY_SELECTOR) == outside
        page.goto(base + OTHER)
        assert marks(page, FULL_SELECTOR) == other
        page.goto(base + route)
        assert marks(page, pattern) == (before if kind == "added" else expected)
        assert original.read_bytes() == original_bytes and sha(original.read_bytes()) == digest
        assert not remote, remote
        # Only hashes and synthetic case labels: no case/client identity.
        print(json.dumps({"case": kind, "route": route, "receiver_write_denied": denied,
                          "sender_build_sha256": sender_build, "receiver_build_sha256": build,
                          "original_download_sha256": digest, "outcome": outcome}), flush=True)
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--reordered-html", type=Path)
    parser.add_argument("--material-html", type=Path)
    parser.add_argument("--added-html", type=Path)
    args = parser.parse_args()
    variants = [("reordered", args.reordered_html), ("material", args.material_html),
                ("added", args.added_html)]
    if any(path is not None for _, path in variants) and not all(path is not None for _, path in variants):
        parser.error("supply all three independently built revision variants or none")
    source = args.html.resolve(strict=True)
    with sync_playwright() as runtime:
        for route in (FOCUSED, FULL):
            jobs = [("same", source)]
            if route == FULL:
                jobs.extend((kind, path.resolve(strict=True))
                            for kind, path in variants if path is not None)
            for kind, path in jobs:
                for denied in (False, True):
                    with tempfile.TemporaryDirectory(prefix="inta-cold-checkpoint-") as tmp:
                        root = Path(tmp)
                        sent = send(runtime, root, source, route)
                        receive(runtime, root, sent, path, route, denied, kind)
    if not all(path is not None for _, path in variants):
        print("Same-build cold transfer only; revision characterization requires three canonical variants.", flush=True)


if __name__ == "__main__":
    main()
