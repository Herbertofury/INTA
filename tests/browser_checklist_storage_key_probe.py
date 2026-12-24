#!/usr/bin/env python3
"""Bounded, synthetic CDP storage-key/view discriminator; no browser disk reads.

Run only in an isolated authorized Chromium test environment. This is not a
persistence fix or a replacement for the existing strict Hub/browser matrix.
"""
import hashlib
import json
from pathlib import Path
import tempfile
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from browser_checklist_contrast import context_options, local_server, restrict_context
from browser_checklist_storage_matrix import PLAIN, plain_state

MARKS = "inta-ci:matrix-marks"
LOCAL = "inta-ci:matrix-local"
SESSION = "inta-ci:matrix-session"
EXPECTED = [i in (0, 3, 7) for i in range(9)]


def bounded_marks(value):
    if value is None:
        return None
    if isinstance(value, list) and len(value) == 9 and all(type(v) is bool for v in value):
        return value
    return "invalid"


def renderer_view(page):
    raw = plain_state(page)
    return {
        "marks": bounded_marks(raw.get("marks")),
        "inputs": bounded_marks(raw.get("inputs")),
        "local": raw.get("sentinel") is True,
        "session": raw.get("session") is True,
        "read_error": bool(raw.get("error")),
    }


def inspector_view(context, page):
    # This is Blink's inspector-visible StorageArea, not an independent disk
    # or backend-commit read. No DOMStorage write, enable, clear or disk access.
    session = None
    try:
        session = context.new_cdp_session(page)
        frame = session.send("Page.getFrameTree")["frameTree"]["frame"]["id"]
        key = session.send("Storage.getStorageKeyForFrame", {"frameId": frame})["storageKey"]
        digest = hashlib.sha256(key.encode("utf-8")).hexdigest()
        result = {"key_sha256": digest, "inspector_read": "unavailable"}
        try:
            entries = session.send("DOMStorage.getDOMStorageItems", {"storageId": {
                "storageKey": key, "isLocalStorage": True,
            }})["entries"]
            # Fresh disposable profile, but still filter to exactly two fixture
            # keys and never log raw storage keys, names, values or browser paths.
            selected = {name: value for name, value in entries if name in (MARKS, LOCAL)}
            marks = None
            if MARKS in selected:
                try:
                    marks = bounded_marks(json.loads(selected[MARKS]))
                except (TypeError, ValueError):
                    marks = "invalid"
            result.update(inspector_read="ok", marks=marks, local=selected.get(LOCAL) == "fixture")
        except Exception as error:
            result["inspector_error"] = type(error).__name__
        return result
    except Exception as error:
        return {"key_sha256": None, "inspector_read": "unavailable",
                "key_error": type(error).__name__}
    finally:
        if session is not None:
            session.detach()


def view(context, page, use_cdp):
    result = {"renderer": renderer_view(page)}
    if use_cdp:
        result["inspector"] = inspector_view(context, page)
        inspection = result["inspector"]
        if inspection["inspector_read"] == "ok":
            result["inspector_matches_renderer"] = all(
                inspection[k] == result["renderer"][k] for k in ("marks", "local")
            )
        else:
            result["inspector_matches_renderer"] = None
    return result


def correct(snapshot, *, session_expected):
    renderer = snapshot["renderer"]
    return (not renderer["read_error"] and renderer["marks"] == EXPECTED
            and renderer["inputs"] == EXPECTED and renderer["local"]
            and renderer["session"] == session_expected)


def experiment(browser_type, uri, use_cdp):
    external, phases = [], {}
    with tempfile.TemporaryDirectory(prefix="inta-storage-key-probe-") as profile:
        def launch():
            context = browser_type.launch_persistent_context(
                profile, **context_options(uri, 1280, False, "light"))
            return restrict_context(context, uri, external)

        def open_page(context):
            page = context.new_page()
            if urlsplit(uri).scheme == "file":
                page.on("request", lambda req: external.append("remote request")
                        if req.url.startswith(("https:", "http:")) else None)
            page.goto(uri)
            return page

        def fresh_view(context):
            page = open_page(context)
            try:
                return view(context, page, use_cdp)
            finally:
                page.close()

        ctx = launch()
        try:
            page = open_page(ctx)
            page.evaluate("""keys => {
              localStorage.setItem(keys[0], 'fixture');
              sessionStorage.setItem(keys[1], 'fixture');
            }""", [LOCAL, SESSION])
            for index in (0, 3, 7):
                page.locator("input").nth(index).focus()
                page.keyboard.press("Space")
            phases["before"] = view(ctx, page, use_cdp)
            phases["fresh_before_reload"] = fresh_view(ctx)
            page.reload()
            phases["after_reload"] = view(ctx, page, use_cdp)
            # No reseeding, retries, sleeps, forced commit or storage repair.
        finally:
            ctx.close()

        ctx = launch()
        try:
            page = open_page(ctx)
            phases["after_reopen"] = view(ctx, page, use_cdp)
            phases["fresh_after_reopen"] = fresh_view(ctx)
        finally:
            ctx.close()

    strict = all(correct(snapshot, session_expected=name in ("before", "after_reload"))
                 for name, snapshot in phases.items())
    key_equal = {}
    if use_cdp:
        previous = phases["before"]["inspector"].get("key_sha256")
        for name, snapshot in phases.items():
            current = snapshot["inspector"].get("key_sha256")
            key_equal[name] = previous == current if previous and current else None
    return {"phases": phases, "strict": strict and not external, "key_equal_to_before": key_equal}


def main():
    failures = []
    with tempfile.TemporaryDirectory(prefix="inta-storage-key-fixture-") as tmp:
        fixture = Path(tmp) / "plain.html"
        fixture.write_text(PLAIN, encoding="utf-8")
        with local_server(fixture.parent) as origin, sync_playwright() as runtime:
            for uri in (fixture.as_uri(), origin + "/plain.html"):
                for use_cdp in (False, True):
                    label = {"origin": urlsplit(uri).scheme, "mode": "cdp" if use_cdp else "control"}
                    try:
                        result = experiment(runtime.chromium, uri, use_cdp)
                    except Exception as error:
                        result = {"strict": False, "error": type(error).__name__}
                    print("CHECKLIST_STORAGE_KEY_VIEW " + json.dumps({**label, **result}, sort_keys=True), flush=True)
                    if not result["strict"]:
                        failures.append(label)
    # Complete all paired cases, then fail on any strict mismatch. CDP
    # unavailability is explicitly reported, never interpreted as evidence.
    assert not failures, failures


if __name__ == "__main__":
    main()
