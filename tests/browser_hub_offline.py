#!/usr/bin/env python3
"""Exercise real Hub service workers on loopback, then disconnect the server."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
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
        gate = getattr(self.server, "module_gate", None)
        if gate and path == "/INTA/customer/mascot.js":
            requested, release = gate
            requested.set()
            if not release.wait(timeout=15):
                self.send_error(504)
                return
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


def count_searches(search):
    search.evaluate("""s => {
        window.localSearches = 0;
        s.addEventListener('input', () => window.localSearches++);
    }""")


def check_companion_loading(page, root, server):
    """Delay the real module, not a mock widget, across a close and optional reopen."""
    url = root + "index.html#resources"
    page.goto(url)
    host = page.locator("#inta-public-companion-root")
    toggle = page.locator("#inta-public-companion-toggle")
    search = page.locator("#global-search")

    # A failed import may stay failed in the current document. A reload must work.
    module = "/INTA/customer/mascot.js"
    resource = server.resources.pop(module)
    try:
        toggle.tap()
        expect(host).to_contain_text("Use the search bar above or reload")
        page.keyboard.press("Escape")
        search.fill("NAPS2")
        expect(page.locator('#search-results [href="#tool/naps2"]')).to_be_visible()
    finally:
        server.resources[module] = resource

    for width, reopen in ((390, True), (1280, False)):
        page.set_viewport_size({"width": width, "height": 844})
        page.reload()
        requested, release = Event(), Event()
        server.module_gate = requested, release
        try:
            toggle.tap()
            if not requested.wait(timeout=10):
                raise AssertionError("No lazy module request")
            expect(host).to_have_text("Loading Clippy…")
            page.keyboard.press("Escape")
            expect(toggle).to_be_focused()
            if reopen:
                toggle.tap()
        finally:
            release.set()
            del server.module_gate

        if not reopen:
            expect(host).to_be_empty()
            expect(toggle).to_be_focused()
            expect(toggle).to_have_attribute("aria-expanded", "false")
            toggle.press("Enter")
        expect(host.locator(".companion-question")).to_have_count(1)
        expect(host.locator(".inta-companion[data-loaded=true]")).to_be_visible()
        count_searches(search)
        field = host.get_by_role("textbox", name="Describe your computer problem")
        field.fill("printer")
        if width == 390:
            host.locator(".companion-question button").tap()
        else:
            field.press("Enter")
        expect(search).to_be_focused()
        expect(page.locator('[data-search-scenario="fix-a-printer"]')).to_be_visible()
        expect(page.locator("#saved-count")).to_have_text("1")
        assert page.url == url
        assert page.evaluate("window.localSearches") == 1
        search.press("Escape")


def check_library_share(page, source, width):
    """Intercept both clipboard paths. Never put even synthetic values on the system clipboard."""
    filters = "category=productivity&platform=Windows&sort=name&view=gallery"
    page.goto(source + "?" + filters + "&saved=naps2&extra=synthetic-643")
    expect(page.locator('[data-save="naps2"]')).to_have_attribute("aria-pressed", "true")
    page.evaluate("""() => {
      window.copied = [];
      Object.defineProperty(navigator, 'clipboard', {value: {writeText: async value => {
        if (window.denyCopy) throw new Error('Synthetic permission refusal');
        copied.push(value);
      }}});
      Object.defineProperty(document, 'execCommand', {value: () => { copied.push('unexpected fallback'); return false; }});
    }""")

    def activate(button):
        if width == 390:
            button.tap()
        else:
            button.press("Enter")

    share = page.get_by_role("button", name="Share view", exact=True)
    dialog = page.get_by_role("dialog", name="Copy an online library link")
    private = dialog.get_by_role("button", name="Copy without search text")
    include = dialog.get_by_role("button", name="Copy with search text")
    base = "https://herbertofury.github.io/INTA/#tools?"
    activate(share)  # No search text: still a single action.
    assert page.evaluate("copied") == [base + filters]
    expect(page.locator("#toast")).to_contain_text("Online library link copied")
    page.locator("#library-search").fill("Synthetic R&D <note>")
    current = page.url
    share.evaluate("button => button.click()")
    expect(dialog).to_have_count(0)
    activate(share)
    expect(private).to_be_focused()
    expect(dialog).to_contain_text("Synthetic R&D <note>")
    include.evaluate("button => button.click()")
    expect(dialog).to_be_visible()
    page.keyboard.press("Escape")
    expect(share).to_be_focused()
    activate(share)
    activate(dialog.get_by_role("button", name="Cancel"))
    expect(share).to_be_focused()
    assert page.evaluate("copied") == [base + filters]
    activate(share)
    activate(private)
    activate(share)
    activate(include)
    expected = [base + filters, base + filters, base + "q=Synthetic+R%26D+%3Cnote%3E&" + filters]
    assert page.evaluate("copied") == expected
    page.evaluate("window.denyCopy = true")
    activate(share)
    activate(include)
    expect(page.locator("#toast")).to_have_text("Clipboard access is unavailable. No library link was copied.")
    assert page.evaluate("copied") == expected
    expect(page).to_have_url(current)
    expect(page.locator("#saved-count")).to_have_text("1")


def check_download(page, root):
    marker = "Synthetic companion note 38692"
    query = "Synthetic local filter 62531"
    for width, closed in ((390, False), (1280, True)):
        page.set_viewport_size({"width": width, "height": 844})
        page.goto(root + ("#resources" if closed else "index.html#resources"))
        search = page.locator("#global-search")
        search.fill(query)
        search.press("Escape")
        toggle = page.locator("#inta-public-companion-toggle")
        toggle.tap()
        expect(page.locator(".inta-companion[data-loaded=true]")).to_be_visible()
        page.locator(".companion-menu-toggle").press("Enter")
        page.locator("[data-command=studio]").press("Enter")
        page.get_by_label("A little something to say").fill(marker)
        page.locator("[data-command=think]").press("Enter")
        message = page.locator(".companion-message")
        expect(message).to_have_text(marker)
        page.get_by_role("button", name="Close character studio").press("Enter")
        if closed:
            page.locator("#inta-public-companion-close").press("Enter")

        with page.expect_download() as download:
            page.locator("[data-download-offline]").press("Enter")
        expect(message).to_have_text(marker)
        expect(search).to_have_value(query)
        expect(toggle).to_have_attribute("aria-expanded", str(not closed).lower())
        expect(page.locator("#saved-count")).to_have_text("1")

        with TemporaryDirectory() as temp, page.context.browser.new_context(
            viewport={"width": width, "height": 844}, offline=True, has_touch=True
        ) as context:
            file = Path(temp) / "workspace.html"
            download.value.save_as(file)
            content = file.read_text(encoding="utf-8")
            assert all(value not in content for value in (marker, query, root))
            copy = context.new_page()
            unexpected = []
            context.on("weberror", lambda event: unexpected.append(str(event.error)))
            context.on("page", lambda other: unexpected.append(other.url))
            context.on("request", lambda req: unexpected.append(req.url)
                       if not req.url.startswith((file.as_uri(), "data:", "blob:")) else None)
            copy.goto(file.as_uri())
            expect(copy.locator("#app .home-deck")).to_be_visible()
            expect(copy.locator(".inta-public-companion")).to_have_count(0)
            expect(copy.locator("#global-search")).to_have_value("")
            expect(copy.locator("#saved-count")).to_have_text("0")
            if width == 390:
                copy.locator("#mobile-menu").tap()
            customer = copy.get_by_role("link", name="Customer website (online)", exact=True)
            expect(customer).to_be_visible()
            expect(customer).to_have_text("Customer website (online)", use_inner_text=True)
            expect(customer).to_have_attribute("href", "https://herbertofury.github.io/INTA/customer/")
            copy.locator('[data-nav="tools"]').press("Enter")
            copy.locator("#library-search").fill("NAPS2")
            saved = copy.locator('[data-save="naps2"]')
            saved.press("Enter")
            copy.reload()
            expect(saved).to_have_attribute("aria-pressed", "true")
            check_library_share(copy, file.as_uri() + "#saved", width)
            copy.goto(file.as_uri() + "#job/printer-repair")
            step = copy.locator('[data-check-job="printer-repair"]').first
            step.check()
            copy.reload()
            expect(step).to_be_checked()
            assert not unexpected, unexpected
        check_library_share(page, root + "index.html?unrelated=synthetic-731#tools", width)


def check_companion_search(page, root):
    """Use the pinned companion after server shutdown. No question leaves the tab."""
    marker = "Synthetic-no-match-53871"
    snapshot = "() => [location.href, history.length, history.state, {...localStorage}, {...sessionStorage}]"
    for width in (390, 1280):
        page.set_viewport_size({"width": width, "height": 844})
        page.goto(root + ("#resources" if width == 390 else "index.html#resources"))
        toggle = page.locator("#inta-public-companion-toggle")
        toggle.tap()
        expect(page.locator(".inta-companion[data-loaded=true]")).to_be_visible()
        field = page.get_by_role("textbox", name="Describe your computer problem")
        ask = page.locator(".companion-question button")
        search = page.locator("#global-search")
        results = page.locator("#search-results")
        before = page.evaluate(snapshot)
        requests = []

        def record(request):
            if request.url.startswith(("http:", "https:")):
                requests.append(request.url)

        def submit():
            if width == 390:
                ask.tap()
            else:
                field.press("Enter")

        page.on("request", record)
        field.fill(marker)
        count_searches(search)
        field.evaluate("""field => {
            const button = field.form.querySelector('button');
            field.dispatchEvent(new CustomEvent('inta:question', {bubbles:true, detail:{issue: field.value}}));
            document.body.dispatchEvent(new CustomEvent('inta:question', {bubbles:true, detail:{issue:'printer'}}));
            button.click();
            field.form.requestSubmit(button);
        }""")
        expect(toggle).to_have_attribute("aria-expanded", "true")
        expect(search).to_have_value("")
        expect(field).to_be_focused()
        assert page.evaluate("window.localSearches") == 0
        submit()
        expect(search).to_be_focused()
        expect(search).to_have_value(marker)
        expect(results.locator(".search-empty")).to_be_visible()
        expect(toggle).to_have_attribute("aria-expanded", "false")
        search.press("Escape")
        expect(results).to_be_hidden()
        with page.expect_download() as exported:
            page.locator("[data-download-offline]").press("Enter")
        assert marker not in exported.value.path().read_text(encoding="utf-8")

        toggle.tap()
        expect(field).to_have_value(marker)
        field.fill("  printer  ")
        submit()
        expect(search).to_be_focused()
        expect(search).to_have_value("printer")
        guide = results.locator('[data-search-scenario="fix-a-printer"]')
        expect(guide).to_be_visible()
        assert page.evaluate("window.localSearches") == 2
        assert page.evaluate(snapshot) == before
        page.remove_listener("request", record)
        assert not requests, requests
        if width == 390:
            guide.tap()
        else:
            guide.press("Enter")
        expect(page.locator("#quick-fix-a-printer h3")).to_be_focused()
        expect(page.locator("#saved-count")).to_have_text("1")


def check(page, site, previous_worker=None):
    resources = {"/INTA/" + name: (TYPES[name], body) for name, body in site.items()}
    customer = Path(__file__).resolve().parents[1] / "customer"
    # Exercise the real lazy companion and studio, not a mock DOM.
    types = {".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css",
             ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm"}
    for name in ("mascot.css", "mascot.js", "domain.mjs", "companion-layout.mjs", "mascot-atlas.mjs",
                 "help-data.mjs", "agent-voice.mjs", "agent-truvoice.mjs", "assets/mascots/companion-core.wasm",
                 "assets/mascots/clippy/agent.json", "assets/mascots/clippy/map.png"):
        file = customer / name
        resources["/INTA/customer/" + name] = (types[file.suffix], file.read_bytes())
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
            check_companion_loading(page, root, server)
            check_download(page, root)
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

    check_companion_search(page, root)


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
            page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, reduced_motion="reduce")
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            check(page, site, args.previous_worker.read_bytes() if args.previous_worker else None)
            assert not errors, errors
        finally:
            browser.close()
    print("PASS offline Hub: catalog and non-HTML isolation, root/index fallback, saved NAPS2, standalone export, library sharing, lazy initialization and local companion search.")


if __name__ == "__main__":
    main()
