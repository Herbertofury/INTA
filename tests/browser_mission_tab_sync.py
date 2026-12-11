"""Check a real two-tab storage update without disturbing the active checklist."""
import argparse
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check(browser, url, width):
    context = browser.new_context(viewport={"width": width, "height": 900})
    context.set_offline(True)
    reader, writer = context.new_page(), context.new_page()
    errors = []
    for page in (reader, writer):
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
    board = reader.locator("[data-mission-board]")
    write_board = writer.locator("[data-mission-board]")
    search = board.get_by_role("searchbox", name="Find a checklist step")
    search.fill("sample restored")
    remaining = board.get_by_role("button", name="Remaining", exact=True)
    remaining.click()
    search.focus()
    search.press("End")
    reader.evaluate("window.originalMissionBoard=document.querySelector('[data-mission-board]')")
    write_board.get_by_role("checkbox").first.check()
    expect(board.locator("#progress-count")).to_have_text("1 of 9 checks", timeout=3500)
    expect(search).to_have_value("sample restored", timeout=2000)
    expect(search).to_be_focused()
    assert search.evaluate("(input) => input.selectionStart === input.value.length")
    expect(remaining).to_have_attribute("aria-pressed", "true")
    expect(board.get_by_role("progressbar")).to_have_attribute("aria-valuenow", "11")
    expect(board.locator("[data-mission-empty]")).to_be_visible()
    assert reader.evaluate("window.originalMissionBoard===document.querySelector('[data-mission-board]')")

    search.fill("")
    visible = board.get_by_role("checkbox").first
    visible.focus()
    write_board.get_by_role("checkbox", name=re.compile("Contain and remove malware")).check()
    expect(board.locator("#progress-count")).to_have_text("2 of 9 checks")
    assert reader.evaluate("document.activeElement.matches('[data-mission-row]:not([hidden]) input')")
    expect(board.get_by_role("checkbox", name=re.compile("Patch Windows"))).to_be_focused()

    with reader.expect_download() as exported:
        board.get_by_role("button", name="Export checklist", exact=True).click()
    markdown = exported.value.path().read_text(encoding="utf-8")
    assert "Checklist: 2/9 checks" in markdown
    reader.reload()
    expect(board.get_by_role("checkbox").nth(0)).to_be_checked()
    expect(board.get_by_role("checkbox").nth(1)).to_be_checked()
    expect(board.get_by_role("checkbox")).to_have_count(9)
    assert not errors, errors
    print(f"PASS {width}px: real storage event; retained view/search/caret; focus fallback; export and reload")
    context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.browser, headless=True)
        for width in (1440, 390):
            check(browser, args.html.resolve().as_uri() + "#checklist", width)
        browser.close()


if __name__ == "__main__":
    main()
