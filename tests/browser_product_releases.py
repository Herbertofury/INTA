#!/usr/bin/env python3
"""Verify built INTA Downloads and Local Agent links, hosted and file://."""
import argparse
import functools
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_link(container, label, url):
    # Check both the accessible name and painted text. A URL inventory alone
    # accepts an installer and a checksum link with swapped destinations.
    link = container.get_by_role("link", name=label, exact=True)
    expect(link).to_be_visible()
    expect(link).to_have_text(label, use_inner_text=True)
    expect(link).to_have_js_property("href", url)
    expect(link).to_have_js_property("tabIndex", 0)
    link.click(trial=True)  # Test actionability without leaving the fixture.


def check(page):
    cover = page.get_by_role("region", name="Download INTA", exact=True)
    expect(cover).to_be_visible()
    root = "https://github.com/Herbertofury/INTA/releases"
    expected = {
        "desktop": ("INTA Desktop", "desktop-0.2-preview.1", "Preview", {
            "Windows installer (.msi)": "INTA-Desktop-x64.msi",
            "Portable app (.zip)": "INTA-Desktop-portable-x64.zip",
        }),
        "mobile": ("INTA Mobile", "mobile-0.2-preview.3", "Preview", {
            "Signed Android app (.apk)": "INTA-Mobile-Android.apk",
            "APK verification": "verification.txt",
        }),
        "rescue": ("INTA Rescue Recovery", "rescue-recovery-20261128.2", "Stable", {
            "Recovery ISO (.iso)": "inta-rescue-recovery-amd64.iso",
            "Media Creator (.pyz)": "INTA-Media-Creator.pyz",
            "ISO verification": "verification.json",
        }),
    }
    expect(cover.locator("article")).to_have_count(len(expected))
    expect(cover.locator(".product-release-actions .brand-icon")).to_have_count(0)
    for product, (name, tag, channel, assets) in expected.items():
        card = cover.locator(f'[data-product-release="{product}"]')
        expect(card.get_by_text(channel, exact=True)).to_be_visible()
        check_link(card.locator("header"), name, f"{root}/tag/{tag}")
        actions = card.locator(".product-release-actions")
        downloads = {**assets, "SHA-256 checksums": "SHA256SUMS"}
        links = actions.locator("a")
        expect(links).to_have_count(len(downloads))
        expect(card.locator(f'a[href^="{root}/"]')).to_have_count(len(downloads) + 1)
        for label, filename in downloads.items():
            check_link(actions, label, f"{root}/download/{tag}/{filename}")
        links.first.press("Shift+Tab")
        for link in links.all():
            page.keyboard.press("Tab")
            expect(link).to_be_focused()
    expect(cover.get_by_text("No antivirus scanner", exact=False)).to_be_visible()
    expect(cover.get_by_text("does not control Desktop or Rescue live", exact=False)).to_be_visible()
    expect(cover.get_by_text("file downloads need a connection", exact=False)).to_be_visible()
    expect(cover.get_by_role("link", name="Connected release status")).to_have_attribute(
        "href", "https://github.com/Herbertofury/INTA/issues/76")
    if page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"):
        raise AssertionError("Download cards overflow the viewport")
    expect(page.locator(".secondary-nav a", has_text="Install INTA Mobile")).to_have_js_property(
        "href", f"{root}/tag/{expected['mobile'][1]}")
    return cover


def check_local_agent(page):
    """The maintenance panel links to successful main builds, not a dated run or installer."""
    panel = page.get_by_role("region", name="Local maintenance agent", exact=True)
    connect = panel.locator("[data-agent-connect]")
    expect(panel.locator("#agent-connection-status")).to_have_text("Not connected")
    expect(connect).to_be_enabled()
    expect(panel.locator("[data-agent-refresh]")).to_be_disabled()
    expect(panel.locator("[data-agent-disconnect]")).to_be_hidden()
    info = panel.locator("#agent-capabilities")
    root = "https://github.com/Herbertofury/INTA"
    check_link(info, "Browse successful Local Agent builds on GitHub",
               root + "/actions/workflows/local-agent.yml?query=branch%3Amain+event%3Apush+is%3Asuccess")
    check_link(info, "Windows x64 installation", root + "/blob/main/agent/README.md#install-on-windows")
    expect(info).to_contain_text("Sign in with read access")
    expect(info).to_contain_text("choose the newest push to main")
    expect(info).to_contain_text("download inta-agent-win-x64 under Artifacts. Artifacts expire after 30 days.")
    links = info.locator("a")
    expect(links).to_have_count(2)
    connect.focus()  # Never activate Connect or follow build links.
    for link in links.all():
        expect(link).to_have_attribute("target", "_blank")
        expect(link).to_have_attribute("rel", "noopener noreferrer")
        page.keyboard.press("Tab")
        expect(link).to_be_focused()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser")
    parser.add_argument("--proof-dir", type=Path)
    args = parser.parse_args()
    html = args.html.resolve()
    handler = functools.partial(QuietHandler, directory=html.parent)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as runtime:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        browser = runtime.chromium.launch(executable_path=args.browser, args=["--no-sandbox"])
        try:
            origin = f"http://127.0.0.1:{server.server_port}/"
            for mode, width, url in [("hosted", 1280, origin + html.name), ("offline-file", 390, html.as_uri())]:
                with browser.new_context(viewport={"width": width, "height": 1000},
                                         reduced_motion="reduce", service_workers="block") as context:
                    if mode == "offline-file":
                        context.set_offline(True)
                    errors, remote = [], []

                    def local_only(route):
                        if mode == "hosted" and route.request.url.startswith(origin):
                            return route.continue_()
                        remote.append(route.request.url)
                        route.abort()

                    context.route(re.compile(r"^https?://"), local_only)
                    page = context.new_page()
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.goto(f"{url}#resources")
                    cover = check(page)
                    if args.proof_dir:
                        args.proof_dir.mkdir(parents=True, exist_ok=True)
                        # After the real viewport checks, fit the whole region in
                        # one frame so sticky navigation does not split the proof.
                        bottom = cover.evaluate("el => Math.ceil(el.getBoundingClientRect().bottom + scrollY)")
                        page.set_viewport_size({"width": width, "height": max(1000, bottom + 100)})
                        page.evaluate("window.scrollTo(0, 0)")
                        cover.screenshot(path=args.proof_dir / f"product-releases-{mode}.png")
                    page.goto(f"{url}#updates")
                    check_local_agent(page)
                    if errors or remote:
                        raise AssertionError(f"{mode}: JS errors {errors}, unexpected requests {remote}")
        finally:
            browser.close()
            server.shutdown()
            thread.join()
    print("PASS Desktop, Mobile, Rescue and Local Agent: verified keyboard-accessible release and build links; "
          "scope, badges and overflow checked at 1280px hosted and 390px standalone offline.")


if __name__ == "__main__":
    main()
