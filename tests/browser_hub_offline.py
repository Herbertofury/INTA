#!/usr/bin/env python3
"""Exercise real Hub service workers on loopback, then disconnect the server."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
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
        self.send_response(200)
        self.send_header("Content-Type", mime)
        # An HTTP-cache hit would mask a broken service-worker fallback.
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
              const name = (await caches.keys()).find(k => k.startsWith("inta-shell-"));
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
        finally:
            browser.close()
    print("PASS offline Hub: catalog and non-HTML isolation, root/index fallback and saved NAPS2.")


if __name__ == "__main__":
    main()
