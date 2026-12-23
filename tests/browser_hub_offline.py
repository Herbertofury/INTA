#!/usr/bin/env python3
"""Exercise real Hub service workers on loopback, then disconnect the server."""
import argparse
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


TYPES = {
    "index.html": "text/html; charset=utf-8", "sw.js": "text/javascript",
    "catalog.json": "application/json", "manifest.webmanifest": "application/manifest+json",
    "inta-app-icon.svg": "image/svg+xml", "inta-touch-icon.png": "image/png",
}


class HubHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path not in self.server.resources:
            self.send_error(404)
            return
        mime, body = self.server.resources[path]
        if path == getattr(self.server, "drop_path", None):
            self.server.dropped.set()
            self.close_connection = True
            return
        if path == getattr(self.server, "hold_path", None):
            self.server.held.set()
            if not self.server.release.wait(timeout=15):
                self.send_error(504)
                return
        self.send_response(200)
        self.send_header("Content-Type", mime)
        # Only the alias test uses a warm browser cache; the fallback test must not.
        if path in getattr(self.server, "entries", {}):
            self.server.entries[path] += 1
            self.send_header("Cache-Control", "max-age=600")
        else:
            self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def check(page, site, previous_worker=None):
    resources = {"/INTA/" + name: (TYPES[name], body) for name, body in site.items()}
    stylesheet = Path(__file__).resolve().parents[1] / "customer/mascot.css"
    resources["/INTA/customer/mascot.css"] = ("text/css", stylesheet.read_bytes())
    resources["/INTA/"] = resources["/INTA/index.html"]
    resources["/INTA/other.html"] = ("text/html", b"<!doctype html><title>Not the Hub</title>")
    current = resources["/INTA/sw.js"]
    if previous_worker:
        resources["/INTA/sw.js"] = ("text/javascript", previous_worker)
    with ThreadingHTTPServer(("127.0.0.1", 0), HubHandler) as server:
        server.resources = resources
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        root = f"http://127.0.0.1:{server.server_port}/INTA/"
        try:
            page.goto(root + "other.html")
            # A global caches.match() would return this older, unrelated entry.
            page.evaluate("""async root => {
              const other = await caches.open("another-app");
              await other.put(root, new Response("Not the Hub"));
            }""", root)
            page.goto(root + "#tools")
            page.wait_for_function("navigator.serviceWorker.controller !== null")
            field = page.locator("#library-search")
            saved = page.locator('[data-save="naps2"]')
            field.fill("NAPS2")
            saved.press("Enter")
            expect(saved).to_have_attribute("aria-pressed", "true")

            if previous_worker:
                # Exercise the actual deployed predecessor, including its bad cache.
                page.goto(root + "catalog.json")
                page.wait_for_function("""async root => {
                  const name = (await caches.keys()).find(k => k.startsWith("inta-shell-"));
                  const response = await (await caches.open(name)).match(root);
                  return response?.headers.get("content-type") === "application/json";
                }""", arg=root)
                resources["/INTA/sw.js"] = current
                page.evaluate("""async () => {
                  window.previous = navigator.serviceWorker.controller;
                  window.oldCache = (await caches.keys()).find(k => k.startsWith("inta-shell-"));
                  await (await navigator.serviceWorker.ready).update();
                }""")
                page.wait_for_function("""async () => navigator.serviceWorker.controller &&
                  navigator.serviceWorker.controller !== window.previous &&
                  !(await caches.keys()).includes(window.oldCache)""")

            # A valid explicit index should refresh the same entry as the root.
            page.goto(root + "index.html#tools")
            page.wait_for_function("""async root => {
              const name = (await caches.keys()).find(k => k.startsWith("inta-hub-document:" + root + "@"));
              const response = await (await caches.open(name)).match(root);
              return response?.url === root + "index.html";
            }""", arg=root)
            expect(field).to_be_visible()
            assert page.goto(root + "catalog.json").headers["content-type"] == "application/json"
            page.goto(root + "other.html")
            assert page.title() == "Not the Hub"
            # A 200 response isn't enough, even at a canonical shell URL.
            resources["/INTA/index.html"] = ("application/json", b'{"maintenance":true}')
            response = page.goto(root + "index.html")
            assert response.headers["content-type"] == "application/json"
            assert page.evaluate("async () => (await caches.keys()).includes('another-app')")
        finally:
            server.shutdown()
            thread.join()

    page.context.set_offline(True)
    for path, width in (("#tools", 390), ("index.html#tools", 1280)):
        page.set_viewport_size({"width": width, "height": 844})
        response = page.goto(root + path)
        assert response.from_service_worker and response.headers["content-type"].startswith("text/html")
        manifest = page.evaluate("async () => (await fetch('./manifest.webmanifest')).json()")
        assert manifest["start_url"] == "./#updates"
        assert page.locator('link[href="./customer/mascot.css"]').evaluate("link => !!link.sheet")
        field.fill("NAPS2")
        expect(saved).to_have_attribute("aria-pressed", "true")


def wait_for_shell(page, root, address, html):
    # The worker returns the fetch before its background cache write finishes.
    assert page.evaluate("""async ([root, address, length]) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const key = (await caches.keys()).find(k => k.startsWith("inta-hub-document:" + root + "@"));
        const r = key && await caches.match(root, {cacheName: key});
        if (r?.url === address && Number(r.headers.get("content-length")) === length)
          return true;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      return false;
    }""", [root, root + address, len(html)])


def overlapping_entries(page, root, server, first, second, scenario, html):
    """Hold one tab's response while the other tab navigates to the opposite address."""
    previous = server.resources["/INTA/" + first]
    current = (TYPES["index.html"], html)
    other = page.context.new_page()
    other.goto(root + "catalog.json")
    server.hold_path = "/INTA/" + second
    server.resources[server.hold_path] = previous if scenario == "late-old" else current
    server.held, server.release = Event(), Event()
    try:
        other.evaluate("url => { setTimeout(() => location.assign(url), 0); }", root + second + "#tools")
        assert server.held.wait(timeout=10)
        server.resources["/INTA/" + first] = current
        if scenario == "failed-newer":
            server.dropped = Event()
            server.drop_path = "/INTA/" + first
        if scenario == "late-old":
            # Force a fresh response before the older tab is allowed to complete.
            response = page.reload()
        else:
            page.goto(root + "catalog.json")
            response = page.goto(root + first + "#tools")
        assert response.from_service_worker
        if scenario == "failed-newer":
            assert server.dropped.is_set()
            assert response.body() == previous[1]
        else:
            assert response.body() == html
            wait_for_shell(page, root, first, html)
    finally:
        server.release.set()
    other.wait_for_url(root + second + "#tools")
    expect(other.locator("#library-search")).to_be_visible()
    wait_for_shell(page, root, second if scenario == "failed-newer" else first, html)
    page.goto(root + "catalog.json")  # Force a real navigation after disconnection.


def migrating_entry(page, root, server, site):
    """A previous worker's delayed ROOT put cannot replace the new document."""
    assets = re.search(rb'const CACHE = "([^"]+)"', site["sw.js"]).group(1).decode()
    before = page.context.new_page()
    before.goto(root + "catalog.json")
    previous = "inta-hub-document:" + root + "@0000000000000000"
    empty = "inta-hub-document:" + root + "@1111111111111111"
    inert = "inta-hub-document:" + root + "@aaaaaaaaaaaaaaaa"
    cache_args = [root, assets, previous, empty, inert]
    before.evaluate("""async ([root, assets, previous, empty, inert]) => {
      const response = await fetch(root + "index.html");
      const cache = await caches.open(assets);
      await cache.put(root, response.clone());
      await cache.put(root + "customer/warm.mjs", new Response("warm"));
      await (await caches.open("inta-shell-aaaaaaaaaaaaaaaa")).put(root, new Response("other"));
      // An unowned HTML response with no URL must not interrupt later cleanup.
      await (await caches.open(inert)).put(root, new Response("unrelated HTML", {
        headers: {"Content-Type": "text/html"},
      }));
      await (await caches.open(empty)).put(root, response.clone());
      const prior = await caches.open(previous);
      await prior.put(root, response.clone());
      await prior.put(root + "sentinel", new Response("unrelated"));
      window.release = () => cache.put(root, response);
    }""", cache_args)
    for path in server.entries:
        server.resources[path] = (TYPES["index.html"], site["index.html"])
    page.goto(root + "#tools")
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    assert before.evaluate("""async ([root, assets, previous, empty, inert]) => {
      const read = (cacheName, suffix = "") => caches.match(root + suffix, {cacheName});
      if (await read(assets) || await read(previous) || await caches.has(empty)) return false;
      await window.release();
      return (await read(assets)).url === root + "index.html"
        && (await (await read(assets, "customer/warm.mjs")).text()) === "warm"
        && (await (await read(previous, "sentinel")).text()) === "unrelated"
        && (await (await read(inert)).text()) === "unrelated HTML"
        && (await (await read("inta-shell-aaaaaaaaaaaaaaaa")).text()) === "other";
    }""", cache_args)


def stop_shell_worker(page, root):
    """Forget in-memory state before the first disconnected navigation."""
    session = page.context.new_cdp_session(page)
    states = {}

    def updated(event):
        for version in event["versions"]:
            if version["scriptURL"] == root + "sw.js" and version["status"] == "activated":
                states[version["versionId"]] = version["runningStatus"]

    try:
        session.on("ServiceWorker.workerVersionUpdated", updated)
        session.send("ServiceWorker.enable")
        for _ in range(100):
            if states:
                break
            page.wait_for_timeout(50)
        assert len(states) == 1, states
        version = next(iter(states))
        if states[version] != "stopped":
            session.send("ServiceWorker.stopWorker", {"versionId": version})
        for _ in range(100):
            if states[version] == "stopped":
                return
            page.wait_for_timeout(50)
        raise AssertionError(states)
    finally:
        session.detach()


def check_aliases(browser, site):
    """A still-fresh HTTP entry for one address must not replace a newer offline shell."""
    for width, first, second, scenario in (
        (390, "", "index.html", None), (1280, "index.html", "", None),
        (390, "", "index.html", "late-old"), (1280, "index.html", "", "late-fresh"),
        (390, "", "index.html", "failed-newer"), (1280, "index.html", "", "migration"),
    ):
        with browser.new_context(viewport={"width": width, "height": 844}) as context:
            page = context.new_page()
            with ThreadingHTTPServer(("127.0.0.1", 0), HubHandler) as server:
                root = f"http://127.0.0.1:{server.server_port}/INTA/"
                server.resources = {"/INTA/" + name: (TYPES[name], body) for name, body in site.items()}
                server.entries = {"/INTA/": 0, "/INTA/index.html": 0}
                earlier = site["index.html"] + b"\n<!-- previous release -->"
                for path in server.entries:
                    server.resources[path] = (TYPES["index.html"], earlier)
                thread = Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    if scenario == "migration":
                        migrating_entry(page, root, server, site)
                    else:
                        page.goto(root + "#tools")
                        page.wait_for_function("navigator.serviceWorker.controller !== null")
                        if first:
                            page.goto(root + first + "#tools")
                    page.locator("#library-search").fill("NAPS2")
                    saved = page.locator('[data-save="naps2"]')
                    saved.press("Enter")
                    expect(saved).to_have_attribute("aria-pressed", "true")
                    if scenario != "migration":
                        page.goto(root + "catalog.json")
                        hits = server.entries.copy()
                        repeat = page.goto(root + first + "#tools")
                        assert repeat.from_service_worker and repeat.body() == earlier
                        assert server.entries == hits, "Same-address navigation bypassed a fresh HTTP entry"

                        if scenario:
                            overlapping_entries(page, root, server, first, second, scenario, site["index.html"])
                        else:
                            for path in server.entries:
                                server.resources[path] = (TYPES["index.html"], site["index.html"])
                            fresh = page.goto(root + second + "#tools")
                            assert fresh.from_service_worker and fresh.body() == site["index.html"]
                            wait_for_shell(page, root, second, site["index.html"])
                finally:
                    server.shutdown()
                    thread.join()

            context.set_offline(True)
            if scenario == "migration":
                stop_shell_worker(page, root)
            for address in (first, second):
                offline = page.goto(root + address + "#tools")
                assert offline.from_service_worker and offline.body() == site["index.html"], root + address
                page.locator("#library-search").fill("NAPS2")
                expect(saved).to_have_attribute("aria-pressed", "true")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser", help="Chromium executable; defaults to Playwright's browser")
    parser.add_argument("--previous-worker", type=Path, help="Optional pre-fix sw.js to test an in-place upgrade")
    args = parser.parse_args()
    site = {name: (args.html if name == "index.html" else args.html.parent / name).read_bytes()
            for name in TYPES}
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=args.browser)
        try:
            page = browser.new_page(viewport={"width": 390, "height": 844})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            check(page, site, args.previous_worker.read_bytes() if args.previous_worker else None)
            assert not errors, errors
            check_aliases(browser, site)
        finally:
            browser.close()
    print("PASS offline Hub: document isolation, migration, warm and concurrent root/index fallback, saved NAPS2.")


if __name__ == "__main__":
    main()
