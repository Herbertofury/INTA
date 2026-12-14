#!/usr/bin/env python3
"""Check the built Hub's navigation, global search and Command Center with keyboard and touch."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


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

    # The current page has no hashchange event. A different destination does.
    menu.press("Enter")
    sidebar.locator('[data-nav="home"]').press("Enter")
    closed(main)
    menu.tap()
    tools.press("Enter")
    closed(main)
    expect(tools).to_have_attribute("aria-current", "page")
    field = page.get_by_role("searchbox", name="Search tools")
    field.fill("NAPS2")
    saved = page.locator('[data-save="naps2"]')
    saved.press("Enter")
    expect(saved).to_have_attribute("aria-pressed", "true")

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


def check_search(page):
    field = page.get_by_role("searchbox", name="Search all problems, tools and playbooks")
    panel = page.locator("#search-results")
    links = panel.locator("a")
    details = panel.locator('[href="#tool/naps2"]')
    press = page.keyboard.press

    def dismissed():
        expect(panel).to_be_hidden()
        expect(field).to_have_attribute("aria-expanded", "false")
        expect(field).to_have_value("NAPS2")

    press("Control+k")
    page.keyboard.type("NAPS2")
    expect(details).to_be_visible()
    destinations = links.evaluate_all("links => links.map(link => link.getAttribute('href'))")
    press("ArrowDown")
    expect(links.first).to_be_focused()
    press("Escape")
    dismissed()
    expect(field).to_be_focused()
    press("ArrowDown")
    expect(field).to_have_attribute("aria-expanded", "true")
    expect(links.first).to_be_focused()
    assert destinations == links.evaluate_all("links => links.map(link => link.getAttribute('href'))")
    press("ArrowUp")
    expect(field).to_be_focused()
    expect(panel).to_be_visible()
    press("Escape")
    dismissed()
    press("Enter")
    expect(links.first).to_be_focused()

    # Leaving the widget should not cover or steal focus from the next control.
    for control, key in ((links.last, "Tab"), (field, "Shift+Tab")):
        control.press(key)
        dismissed()
        expect(page.locator(".global-search-wrap:focus-within")).to_have_count(0)
        expect(page.locator(":focus:not(body)")).to_be_visible()

    # Repeating a result has no hashchange to move focus onto its destination.
    press("Control+k")
    press("Escape")
    dismissed()
    field.tap()
    details.tap()
    expect(page.locator("#main")).to_be_focused()
    assert page.url.endswith("#tool/naps2")
    press("/")
    details.press("Enter")
    dismissed()
    expect(page.locator("#main")).to_be_focused()
    for _ in range(2):
        press("/")
        panel.locator('[data-search-scenario="fix-a-printer"]').press("Enter")
        expect(page.locator("#quick-fix-a-printer h3")).to_be_focused()
    press("/")
    press("Escape")
    dismissed()
    press("Escape")
    expect(field).to_have_value("")


def check_command_center(page):
    menu = page.locator("#mobile-menu")
    if menu.is_visible():
        menu.tap()
    page.locator('[data-nav="command-center"]').press("Enter")
    field = page.locator("#command-center-search")
    shell = page.locator("#command-center-shell")
    risk = page.locator("#command-center-risk")
    active = page.locator('[data-command-category][aria-pressed="true"]')
    visible = page.locator("[data-command-item]:visible")
    commands, workflows, toolkits = page.evaluate("""() => {
      const {commands, workflows, toolkits} = window.INTA_DATA.commandCenter;
      return [commands.length, workflows.length, toolkits.length];
    }""")

    def selected(view):
        expect(page.locator('[data-command-view][aria-pressed="true"]')).to_have_attribute("data-command-view", view)
        expect(page.locator(f"#command-panel-{view}")).to_be_visible()
        expect(page.locator(f'[data-command-panel]:not([data-command-panel="{view}"]):visible')).to_have_count(0)

    selected("commands")
    page.locator('[data-command-category="diagnostics"]').tap()
    shell.select_option("PowerShell")
    risk.select_option("read-only")
    field.fill("technician baseline")
    expect(visible).to_have_attribute("data-command-item", "win-baseline")
    page.locator('[data-command-view="workflows"]').press("Enter")
    selected("workflows")
    expect(page.locator(".command-workflow-card:visible")).to_have_count(workflows)
    page.locator('[data-command-view="toolkits"]').tap()
    selected("toolkits")
    expect(page.locator(".command-toolkit-card:visible")).to_have_count(toolkits)
    page.locator('[data-command-view="commands"]').press("Space")
    selected("commands")
    expect(page.locator(".command-center-maintenance")).to_be_visible()
    expect(active).to_have_attribute("data-command-category", "diagnostics")
    expect(shell).to_have_value("PowerShell")
    expect(risk).to_have_value("read-only")
    expect(field).to_have_value("technician baseline")
    expect(visible).to_have_attribute("data-command-item", "win-baseline")

    page.get_by_role("button", name="Clear filters", exact=True).press("Enter")
    expect(field).to_be_focused()
    for control in (field, shell, risk):
        expect(control).to_have_value("")
    expect(active).to_have_attribute("data-command-category", "all")
    expect(visible).to_have_count(commands)
    expect(page.locator("#command-center-count")).to_have_text(f"{commands} of {commands} commands")

    # Reopening a workflow must not leave its last command's hash active.
    # Follow internal reference links only; never copy or execute a command.
    shortcut = page.locator('.command-workflow-card a[href^="#command-center?"]').first
    for _ in range(2):
        page.locator('[data-command-view="workflows"]').press("Enter")
        selected("workflows")
        title = shortcut.inner_text()
        shortcut.press("Enter")
        selected("commands")
        expect(field).to_have_value(title)
    page.go_back()
    selected("workflows")
    page.go_forward()
    selected("commands")
    expect(field).to_have_value(title)
    page.get_by_role("button", name="Clear filters", exact=True).tap()
    page.reload()
    selected("commands")
    expect(field).to_have_value("")
    expect(visible).to_have_count(commands)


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
            for width in (390, 1280):
                page.set_viewport_size({"width": width, "height": 844})
                check_search(page)
                check_command_center(page)
            assert not errors, errors
            assert not requests, requests
        finally:
            browser.close()
    print("PASS offline Hub navigation: keyboard, touch, search, Command Center, saved tools and 390 → 1280 → 390 resize.")


if __name__ == "__main__":
    main()
