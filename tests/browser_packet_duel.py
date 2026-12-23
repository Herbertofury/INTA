"""Exercise the generated offline INTA Portal #packet-duel entry point in Chromium."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


def check_collection_return(browser, html, width, touch):
    """Only a real return to this lobby entry should reopen its collection."""
    context = browser.new_context(viewport={"width": width, "height": 844 if width < 600 else 720},
                                  has_touch=touch, offline=True, accept_downloads=False)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: errors.append(req.url) if req.url.startswith(("https://", "http://")) else None)
    page.on("popup", lambda _: errors.append("unexpected popup"))
    page.on("download", lambda _: errors.append("unexpected download"))
    lobby = html.as_uri() + "#packet-duel"
    page.goto(lobby)
    summary = page.locator(".inta-duel-rules > summary").filter(has_text="How to play & card collection")
    summary.wait_for()
    tool = "crystaldiskinfo" if touch else "autoruns"
    href = "#tool/" + tool
    link = page.locator(f'.inta-duel-collection a[href="{href}"]')
    assert link.count() == 1 and not link.is_visible()
    entries = page.evaluate("history.length")
    if touch:
        summary.tap()
        link.tap()
    else:
        summary.focus()
        page.keyboard.press("Enter")
        page.keyboard.press("Tab")
        assert link.evaluate("a => a === document.activeElement")
        page.keyboard.press("Enter")
    for _ in range(2):
        page.wait_for_url(html.as_uri() + href)
        summary.wait_for(state="detached")
        assert page.evaluate("history.length") == entries + 1
        page.go_back()
        summary.wait_for()
        assert page.url == lobby and page.evaluate("history.length") == entries + 1
        assert link.is_visible() and link.evaluate("""a => {
            const r = a.getBoundingClientRect();
            return a.closest('details').open && document.activeElement === a &&
                   document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === a;
        }"""), (width, touch, "Back lost the visible collection link")
        page.keyboard.press("Tab")
        assert link.evaluate("""a => {
            const links = [...a.closest('.inta-duel-collection').querySelectorAll('a')];
            return document.activeElement === links[links.indexOf(a) + 1];
        }""")
        page.go_forward()
    page.wait_for_url(html.as_uri() + href)
    summary.wait_for(state="detached")
    page.goto(lobby)  # Same preceding tool, but a new history entry.
    summary.wait_for()
    assert page.evaluate("history.length") == entries + 2
    assert not link.is_visible() and not summary.evaluate("s => s.parentElement.open")
    assert not errors, errors
    context.close()


def check(browser, html, width):
    context = browser.new_context(viewport={"width": width, "height": 900})
    page = context.new_page()
    failures, remote = [], []
    page.on("pageerror", lambda error: failures.append(str(error)))
    page.on("request", lambda req: remote.append(req.url) if req.url.startswith(("https://", "http://")) else None)
    seed = 1 if width == 320 else 4
    page.add_init_script(f"Object.defineProperty(Math, 'random', {{value:()=>0}}); Date.now=()=>{seed};")
    page.goto(html.as_uri() + "#packet-duel")
    duel = page.locator("[data-inta-card-game]")
    duel.get_by_role("heading", name="Packet Duel").wait_for()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    duel.get_by_text("How to play & card collection").click()
    assert duel.get_by_role("link", name="CrystalDiskInfo", exact=True).get_attribute("href") == "#tool/crystaldiskinfo"
    assert duel.get_by_role("link", name="4.8/5 SourceForge · 20 reviews · +1 health ↗").get_attribute("href").startswith("https://sourceforge.net/")
    assert duel.locator(".inta-duel-collection img").count() == 20
    duel.get_by_text("Real-world case files").click()
    assert duel.get_by_role("heading", name="WannaCry").is_visible()
    assert duel.get_by_role("heading", name="Log4Shell").is_visible()
    duel.get_by_role("button", name="Threat Simulation", exact=False).click()
    duel.get_by_role("button", name="Scout", exact=False).click()
    duel.get_by_role("button", name="Open the duel", exact=False).press("Enter")
    assert duel.get_by_role("heading", name="Keep them or take a chance.").evaluate("el => el===document.activeElement")
    first = duel.locator('[data-move="swap"]').first
    first.press("Enter")
    assert first.get_attribute("aria-pressed") == "true"
    first.press("Enter")
    duel.get_by_role("button", name="Keep hand & start").press("Enter")
    assert duel.get_by_role("status").inner_text().startswith("Your turn")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    # Play all affordable cards and ready units; choose only targets offered by the actual UI.
    for _ in range(40):
        end = duel.locator(".inta-duel-final")
        if end.count():
            break
        for _ in range(30):
            play = duel.locator('button[data-move="play"]:enabled')
            attack = duel.locator('button[data-move="select-attack"]:enabled')
            if play.count():
                play.first.click()
            elif attack.count():
                attack.first.click()
            elif duel.locator('button[data-move="power"]:enabled').count():
                duel.locator('button[data-move="power"]:enabled').click()
            else:
                break
            target = duel.locator("button[data-target]:enabled")
            if target.count():
                target.first.click()
            if end.count():
                break
        if end.count():
            break
        duel.get_by_role("button", name="End turn", exact=False).click()
    assert end.count()
    result = end.get_by_role("heading").inner_text()
    assert result == ("Victory!" if width == 320 else "Defeat"), result
    stored = page.evaluate("JSON.parse(localStorage.getItem('inta.packet-duel.record.v1'))")
    assert stored["wins"] + stored["losses"] + stored["draws"] == 1
    duel.get_by_role("button", name="Replay this deal").click()
    assert duel.locator('[data-move="swap"]').count() == 3
    assert failures == [], failures
    assert remote == [], remote
    context.close()
    return {"width": width, "result": result, "offline_requests": len(remote)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser")
    args = parser.parse_args()
    with sync_playwright() as runner:
        browser = runner.chromium.launch(executable_path=args.browser, args=["--no-sandbox"])
        for width, touch in ((1280, False), (390, True)):
            check_collection_return(browser, args.html.resolve(), width, touch)
        print(json.dumps([check(browser, args.html.resolve(), w) for w in (320, 1440)]))
        browser.close()


if __name__ == "__main__":
    main()
