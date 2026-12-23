#!/usr/bin/env python3
"""Check the built Hub's mobile navigation, including keyboard use and resizing."""
import argparse
import re
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check_library_ids(page, field):
    # The ID from Details is a complete search term, not a partial alias.
    target = page.locator('[data-tool-id="quick-assist"]')
    detail = target.get_by_role("link", name="Details", exact=True)
    expect(detail).to_have_attribute("href", "#tool/quick-assist")
    field.fill("quick-assis")
    expect(target).to_have_count(0)
    field.fill("QuIcK-AsSiSt Windows")
    expect(detail).to_be_visible()
    platform = page.get_by_role("combobox", name="Platform", exact=True)
    if not platform.is_visible():
        page.locator("[data-library-filters]").press("Enter")
    for layout in ("Gallery", "List"):
        button = page.get_by_role("button", name=layout, exact=True)
        button.press("Enter")
        expect(button).to_be_focused()
        expect(button).to_have_attribute("aria-pressed", "true")
        expect(field).to_have_value("QuIcK-AsSiSt Windows")
        expect(detail).to_have_attribute("href", "#tool/quick-assist")
        platform.select_option("Linux")
        expect(target).to_have_count(0)
        platform.select_option("Windows")
        expect(detail).to_be_visible()
        field.fill("quick-assist no-such-token")
        expect(target).to_have_count(0)
        field.fill("notepadplusplus")
        expect(page.locator('[data-tool-id="notepadplusplus"]')).to_be_visible()
        field.fill("QuIcK-AsSiSt Windows")
    page.locator(".library-result-bar [data-reset-filters]").press("Enter")
    expect(field).to_be_focused()
    expect(field).to_have_value("")


def check_header_ids(page, search):
    # Match a full tool ID as one term, without broadening partial/extra terms.
    panel = page.locator("#search-results")
    quick = panel.locator('[data-search-tool="quick-assist"] .search-tool-details')
    search.fill("QuIcK-AsSiSt Windows")
    expect(quick).to_have_attribute("href", "#tool/quick-assist")
    for query in ("quick-assis", "quick-assist no-such-token"):
        search.fill(query)
        expect(quick).to_have_count(0)
    search.fill("notepadplusplus")
    note = panel.locator('[data-search-tool="notepadplusplus"] .search-tool-details')
    expect(note).to_have_attribute("href", "#tool/notepadplusplus")
    expect(search).to_be_focused()
    search.fill("")
    expect(panel).to_be_hidden()


def check(page):
    menu = page.locator("#mobile-menu")
    drawer = page.locator("#nav-backdrop")
    sidebar = page.locator("#sidebar")
    brand = sidebar.get_by_role("link", name="INTA home", exact=True)
    close = page.get_by_role("button", name="Close navigation")
    theme = page.locator("#theme-toggle")
    search = page.locator("#global-search")
    tools = page.locator('[data-nav="tools"]')
    main = page.locator("#main")
    press = page.keyboard.press

    def opened():
        expect(menu).to_have_attribute("aria-expanded", "true")
        expect(drawer).to_be_visible()
        expect(brand).to_be_focused()
        expect(brand).to_be_in_viewport()

    def closed(target):
        expect(drawer).to_be_hidden()
        expect(menu).to_have_attribute("aria-expanded", "false")
        expect(target).to_be_focused()

    press("Tab")
    expect(page.locator(".skip-link")).to_be_focused()
    press("Tab")
    expect(menu).to_be_focused()
    press("Enter")
    opened()
    # Neither keyboard navigation nor a background focus request can leave
    # the drawer for controls obscured by the overlay.
    for selector in (".skip-link", "#global-search", "#main", "#inta-public-companion-toggle"):
        page.locator(selector).evaluate("el => el.focus()")
        expect(brand).to_be_focused()
    press("Shift+Tab")
    expect(close).to_be_focused()
    press("Tab")
    expect(brand).to_be_focused()
    theme.focus()
    press("Tab")
    expect(close).to_be_focused()
    press("Escape")
    closed(menu)
    press("Space")
    opened()
    close.tap()
    closed(menu)
    menu.tap()
    opened()
    page.touchscreen.tap(370, 170)
    closed(menu)
    for key in ("/", "Control+k"):
        menu.press("Enter")
        press(key)
        closed(search)
    check_header_ids(page, search)

    # The current page has no hashchange event. A different destination does.
    menu.press("Enter")
    sidebar.locator('[data-nav="home"]').press("Enter")
    closed(main)
    menu.tap()
    tools.press("Enter")
    closed(main)
    expect(tools).to_have_attribute("aria-current", "page")
    field = page.get_by_role("searchbox", name="Search tools")
    check_library_ids(page, field)
    field.fill("NAPS2")
    saved = page.locator('[data-save="naps2"]')
    tool_name = re.compile(r"\bNAPS2\b", re.IGNORECASE)
    expect(saved).to_have_accessible_name(tool_name)
    saved.press("Enter")
    expect(saved).to_have_attribute("aria-pressed", "true")
    expect(saved).to_have_accessible_name(tool_name)

    # Resizing must release the whole page, not just hide the hamburger.
    menu.tap()
    opened()
    expect(sidebar.locator("#saved-count")).to_have_text("1")
    tools.focus()
    page.set_viewport_size({"width": 1280, "height": 900})
    closed(tools)
    expect(sidebar).to_be_visible()
    expect(menu).to_be_hidden()
    expect(page.locator("#sidebar")).to_have_count(1)
    theme.focus()
    press("Tab")
    expect(search).to_be_focused()
    press("Shift+Tab")
    expect(theme).to_be_focused()
    field.click()
    expect(field).to_have_value("NAPS2")
    expect(saved).to_have_attribute("aria-pressed", "true")
    sidebar.locator('[data-nav="saved"]').press("Enter")
    expect(main).to_be_focused()
    expect(page.locator('[data-tool-id="naps2"]')).to_be_visible()
    page.set_viewport_size({"width": 390, "height": 844})
    expect(sidebar).to_be_hidden()
    expect(main).to_be_focused()
    menu.tap()
    opened()
    press("Escape")
    closed(menu)


def check_knowledge_return(page, html):
    """The desk title and action link to the same page, but Back must distinguish them."""
    desk = html.as_uri() + "#knowledge"
    links = page.locator('.knowledge-row a[href="#services"]')
    main = page.locator("#main")
    page.goto(desk)
    expect(links).to_have_count(2)
    for touch in (False, True):
        start = {"width": 390, "height": 844} if touch else {"width": 1280, "height": 800}
        for index, following in enumerate(("Browse service areas", "Decision desk")):
            page.set_viewport_size(start)
            expect(main).to_be_focused()
            entries = page.evaluate("history.length")
            link = links.nth(index)
            if touch:
                link.tap()
                page.set_viewport_size({"width": 640, "height": 320})
            else:
                link.press("Enter")
            for _ in range(2):
                page.wait_for_url(html.as_uri() + "#services")
                expect(links).to_have_count(0)
                page.go_back()
                page.wait_for_url(desk)
                expect(links).to_have_count(2)
                assert page.evaluate("history.length") == entries + 1
                assert link.evaluate("""a => {
                    const r = a.getBoundingClientRect();
                    return a === document.activeElement && a.contains(
                        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
                }"""), (touch, index, "Back lost the visible Knowledge link")
                page.keyboard.press("Tab")
                expect(page.locator(".knowledge-row a:focus")).to_have_text(following)
                page.go_forward()
            page.wait_for_url(html.as_uri() + "#services")
            expect(links).to_have_count(0)
            page.goto(desk)  # A new desk entry, not a return.
            expect(links).to_have_count(2)
            expect(main).to_be_focused()
            assert page.evaluate("history.length") == entries + 2


def check_service_area_keyboard(page, html):
    """An area jump must move keyboard focus, not merely scroll the Service Map."""
    page.set_viewport_size({"width": 390, "height": 844})
    directory = html.as_uri() + "#services"
    page.goto(directory)
    jump = page.locator('.service-area-jump a[href="#services?area=deployment"]')
    jump.press("Enter")
    expect(page).to_have_url(directory + "?area=deployment")
    heading = page.locator("#service-heading-deployment")
    expect(heading).to_be_focused()
    expect(heading).to_be_in_viewport()



def check_service_fix_return(page, html):
    """Back restores the precise Service Map fix, not the page heading."""
    directory = html.as_uri() + "#services"
    target = page.locator('[data-service-fix="triage-clock-breaks-signin"]')
    for size, touch in (({"width": 1280, "height": 800}, False),
                        ({"width": 390, "height": 844}, True)):
        page.set_viewport_size(size)
        page.goto(directory)
        expect(target).to_be_visible()
        page.evaluate("""() => {
            const trace = [];
            const nav = window.navigation;
            window.__intaServiceFixTrace = trace;
            document.addEventListener('click', event => {
                const link = event.target.closest?.('a[data-service-fix]');
                if (link) trace.push({click: link.dataset.serviceFix, trusted: event.isTrusted,
                    hash: link.hash, entry: nav?.currentEntry?.index});
            }, {capture: true});
            nav?.addEventListener('navigate', event => {
                const source = event.sourceElement?.closest('a');
                trace.push({navigate: event.navigationType, from: location.hash,
                    destination: new URL(event.destination.url).hash,
                    entry: nav.currentEntry?.index, destinationIndex: event.destination.index,
                    source: source?.dataset.serviceFix, sourceHash: source?.hash,
                    trusted: event.isTrusted, userInitiated: event.userInitiated,
                    hashChange: event.hashChange});
            });
        }""")
        entries = page.evaluate("history.length")
        if touch:
            target.tap()
        else:
            target.press("Enter")
        for _ in range(2):
            expect(page).to_have_url(re.compile(r"#job/intake-triage\?section=fix-triage-clock-breaks-signin$"))
            page.go_back()
            expect(page).to_have_url(directory)
            try:
                expect(target).to_be_focused()
            except AssertionError:
                print("Service Map focus diagnostic:", page.evaluate("""() => ({
                    trace: window.__intaServiceFixTrace || [],
                    activeTag: document.activeElement?.tagName,
                    activeId: document.activeElement?.id,
                    activeFix: document.activeElement?.dataset.serviceFix,
                    entry: window.navigation?.currentEntry?.index,
                    currentHash: location.hash
                })"""), "touch:", touch, flush=True)
                raise
            expect(target).to_be_in_viewport()
            assert page.evaluate("history.length") == entries + 1
            page.go_forward()
        page.goto(directory)
        expect(page.locator("#main")).to_be_focused()



def debug_service_fix_return(page, html):
    """On failure only, replay on a disposable instrumented copy, never the published build."""
    source = html.read_text(encoding="utf-8")
    substitutions = [["    if (!entry?.key || parseRoute().name !== 'services' || event.navigationType !== 'push') return;","    console.info('INTA_SERVICE_INTERNAL', JSON.stringify({stage:'navigate', route:parseRoute().name, type:event.navigationType, entryKey:entry?.key, entryId:entry?.id, back:serviceFixBack, sourceHash:location.hash}));\n    if (!entry?.key || parseRoute().name !== 'services' || event.navigationType !== 'push') return;"],["    const link = event.sourceElement?.closest('a[data-service-fix]');","    const link = event.sourceElement?.closest('a[data-service-fix]');\n    console.info('INTA_SERVICE_INTERNAL', JSON.stringify({stage:'capture', trusted:event.isTrusted, userInitiated:event.userInitiated, hashChange:event.hashChange, contains:!!link && app.contains(link), linkId:link?.dataset.serviceFix, linkHash:link?.hash, destinationHash:new URL(destination.url).hash}));"],["      serviceFixReturns.set(entry.key, origin);","      serviceFixReturns.set(entry.key, origin);\n      console.info('INTA_SERVICE_INTERNAL', JSON.stringify({stage:'stored', key:entry.key, origin, size:serviceFixReturns.size}));"],["    const back = serviceFixBack;\n    serviceFixBack = null;","    const back = serviceFixBack;\n    const debugEntry = window.navigation?.currentEntry;\n    if (route.name === 'services' || back) console.info('INTA_SERVICE_INTERNAL', JSON.stringify({stage:'return', route:route.raw, lastRoute, back, key:debugEntry?.key, entryId:debugEntry?.id, origin:serviceFixReturns.get(debugEntry?.key), count:app.querySelectorAll('a[data-service-fix]').length}));\n    serviceFixBack = null;"],["    return Array.from(app.querySelectorAll('a[data-service-fix]')).find(link =>\n      link.dataset.serviceFix === origin.id && link.hash === origin.hash) || null;","    const result = Array.from(app.querySelectorAll('a[data-service-fix]')).find(link =>\n      link.dataset.serviceFix === origin.id && link.hash === origin.hash) || null;\n    console.info('INTA_SERVICE_INTERNAL', JSON.stringify({stage:'target', matched:!!result, id:result?.dataset.serviceFix, hash:result?.hash}));\n    return result;"],["      serviceFixBackTarget.scrollIntoView({ block: 'center', behavior: 'instant' });","      serviceFixBackTarget.scrollIntoView({ block: 'center', behavior: 'instant' });\n      console.info('INTA_SERVICE_INTERNAL', JSON.stringify({stage:'focused', same:document.activeElement===serviceFixBackTarget, active:document.activeElement?.id}));"]]
    for old, new in substitutions:
        assert source.count(old) == 1, ("unexpected diagnostic anchor", old[:80])
        source = source.replace(old, new, 1)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", suffix=".html",
                                     dir=html.parent, delete=False) as output:
        output.write(source)
        copy = Path(output.name)
    def console(message):
        if message.text.startswith("INTA_SERVICE_INTERNAL"):
            print(message.text, flush=True)
    page.on("console", console)
    try:
        check_service_fix_return(page, copy)
    except Exception as error:
        print("Instrumented replay failed:", type(error).__name__, str(error)[:500], flush=True)
    finally:
        page.remove_listener("console", console)
        page.goto("about:blank")
        copy.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser", help="Chromium executable; defaults to Playwright's browser")
    args = parser.parse_args()
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=args.browser)
        try:
            page = browser.new_page(viewport={"width": 390, "height": 844},
                                    has_touch=True, offline=True, reduced_motion="reduce")
            errors, requests = [], []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", lambda req: requests.append(req.url)
                    if req.url.startswith(("https://", "http://")) else None)
            page.goto(args.html.resolve().as_uri() + "#home")
            check(page)
            check_knowledge_return(page, args.html.resolve())
            check_service_area_keyboard(page, args.html.resolve())
            try:
                check_service_fix_return(page, args.html.resolve())
            except AssertionError:
                debug_service_fix_return(page, args.html.resolve())
                raise
            assert not errors, errors
            assert not requests, requests
        finally:
            browser.close()
    print("PASS offline Hub navigation: keyboard, touch, search, saved tools and 390 → 1280 → 390 resize.")


if __name__ == "__main__":
    main()
