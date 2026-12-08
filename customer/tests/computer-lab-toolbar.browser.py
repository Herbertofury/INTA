"""The virtual display stays first and the compact Computer lab controls work."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page, url, touch, screenshots=None):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/api/**", lambda route: route.fulfill(status=503, json={"fixture": True}))
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',"
                         "JSON.stringify({companion:false,motion:'off',activityBubbles:false}));")
    page.goto(url + "#workstation", wait_until="networkidle")
    bar = page.locator(".computer-lab-bar")
    tools = page.locator("#computer-lab-tools")
    summary = tools.locator("summary")
    practice = page.locator("#computer-lab-practice")
    input_lab = page.locator("#workstation-input-lab")
    screen = page.get_by_label("Interactive virtual desktop", exact=True)
    expect(screen).to_be_visible()
    assert page.locator("#computer-lab-title").evaluate("h => parseFloat(getComputedStyle(h).letterSpacing) > -1"), "Compact title must not inherit hero tracking"
    expect(input_lab).to_be_hidden()
    desk=page.locator('.ws-desk-deck')
    keyboard=desk.get_by_role("region",name="Practice keyboard")
    mouse=desk.get_by_role("region",name="Virtual mouse")
    expect(keyboard).to_be_visible()
    expect(mouse).to_be_visible()
    expect(desk).to_have_attribute('data-desk-mode','computer')
    assert keyboard.bounding_box()['y'] >= page.locator('.ws-monitor-foot').bounding_box()['y']
    assert mouse.bounding_box()['y'] >= page.locator('.ws-monitor-foot').bounding_box()['y']
    expect(page.locator('.ws-monitor')).to_have_attribute('data-style','wide')
    expect(page.locator('.ws-builder-options')).not_to_have_attribute('open','')
    assert page.locator('.ws-desk-room').evaluate("room=>parseFloat(room.style.getPropertyValue('--ws-surface-depth'))>150")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    head, display = bar.bounding_box(), screen.bounding_box()
    assert head["height"] <= (97 if touch else 66), head
    assert display["y"] - (head["y"] + head["height"]) < 82, (head, display)
    assert display["y"] < page.viewport_size["height"] / 2, display
    if screenshots:
        if touch:
            page.locator('.ws-computer').screenshot(path=screenshots / f"computer-lab-{page.viewport_size['width']}.png")
        else:
            page.screenshot(path=screenshots / f"computer-lab-{page.viewport_size['width']}.png",full_page=False)
            page.locator('.ws-desk-room').screenshot(path=screenshots / f"computer-desk-{page.viewport_size['width']}.png")

    def activate(control):
        control.tap() if touch else control.click()

    # Exercise the physical mouse and keys before switching into practice.
    grip=mouse.get_by_role('button',name='Move mouse with arrow keys')
    grip.press('ArrowLeft')
    pointer=screen.locator('.ws-desk-pointer')
    expect(pointer).to_be_visible()
    before=pointer.evaluate("p=>parseFloat(p.style.left)")
    grip.press('ArrowRight')
    assert pointer.evaluate("p=>parseFloat(p.style.left)")>before
    activate(mouse.get_by_role('button',name='Right click'))
    context=screen.get_by_role('group',name='Computer desktop menu')
    expect(context).to_be_visible()
    def aim(target):
        grip.evaluate("el=>el.focus({preventScroll:true})")
        hit=target.bounding_box()
        for axis, length, backward, forward in [('x','width','ArrowLeft','ArrowRight'),('y','height','ArrowUp','ArrowDown')]:
            location=pointer.bounding_box()[axis]
            steps=round((hit[axis]+hit[length]/2-location)/11.25)
            for _ in range(abs(steps)):
                page.keyboard.press(forward if steps>0 else backward)

    aim(context.get_by_role('button',name='Open Notepad'))
    mouse.get_by_role('button',name='Left click').press('Enter')
    notes=screen.locator('.ws-notepad')
    expect(notes).to_be_visible()
    for code in ['KeyH','KeyI']:
        activate(keyboard.locator(f'[data-dk-code={code}]'))
    expect(notes).to_have_value('hi')
    if not touch:
        title=screen.locator('.ws-window[data-app=notes] .ws-window-title')
        app=screen.locator('.ws-window[data-app=notes]')
        aim(title)
        left=app.evaluate("node=>parseFloat(node.style.left)")
        page.keyboard.press('Space')
        page.keyboard.press('Shift+ArrowRight')
        page.keyboard.press('Space')
        assert app.evaluate("node=>parseFloat(node.style.left)") > left
    if screenshots and not touch:
        page.locator('.ws-computer').screenshot(path=screenshots / "computer-desk-typing-1440.png")
    activate(screen.locator('.ws-window[data-app=notes] [data-ws-action=close-window]'))

    activate(summary)
    expect(tools).to_have_attribute("open", "")
    expect(tools.get_by_role("link", name="Classic Macintosh", exact=False)).to_have_attribute(
        "href", "https://infinitemac.org/")
    page.keyboard.press("Escape")
    expect(tools).not_to_have_attribute("open", "")
    expect(summary).to_be_focused()

    activate(summary)
    activate(tools.get_by_role("button", name="Personalize this computer"))
    expect(tools).not_to_have_attribute("open", "")
    expect(page.locator('.ws-window[data-app="environment"]')).to_be_visible()
    page.locator('.ws-window[data-app="environment"] [data-ws-action="close-window"]').first.click()

    activate(summary)
    activate(tools.get_by_role("button", name="Screensaver Studio"))
    expect(page.locator("#screensaver-library")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#screensaver-library")).to_be_hidden()

    activate(summary)
    activate(tools.get_by_role("button", name="Ask for help"))
    expect(page.locator("#help-dialog")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#help-dialog")).to_be_hidden()

    if not touch:
        embedded=screen.bounding_box()["height"]
        activate(summary)
        activate(tools.get_by_role("button", name="Expand workstation"))
        expand_exit=page.get_by_role("button",name="Return to the website")
        expect(expand_exit).to_be_visible()
        assert screen.bounding_box()["height"] > embedded
        expect(keyboard).to_be_visible()
        activate(expand_exit)
        expect(expand_exit).to_be_hidden()

    activate(practice)
    expect(practice).to_have_attribute("aria-expanded", "true")
    expect(input_lab).to_be_focused()
    expect(desk).to_have_attribute('data-desk-mode','practice')
    expect(keyboard).to_be_visible()
    expect(mouse).to_be_visible()
    assert keyboard.locator("button[data-dk-code]").count()==104
    expect(keyboard.locator(".dk-help")).to_have_attribute("href","https://www.pckeyboard.com/page/product/UNI044A")
    expect(mouse.locator("[data-desk-mouse-reference]")).to_contain_text("Microsoft IntelliMouse Optical 1.1a")
    if screenshots:
        input_lab.screenshot(path=screenshots / f"computer-practice-{page.viewport_size['width']}.png")
    lift=mouse.locator("[data-desk-mouse-lift]")
    activate(lift)
    expect(mouse).to_have_attribute("data-lifted","true")
    expect(mouse.locator("[data-desk-mouse-hint]")).to_contain_text("Red LED exposed")
    activate(lift)
    activate(input_lab.get_by_role("button", name="Back to computer"))
    expect(input_lab).to_be_hidden()
    expect(desk).to_have_attribute("data-desk-mode","computer")
    expect(keyboard).to_be_visible()
    expect(practice).to_be_focused()
    expect(practice).to_have_attribute("aria-expanded", "false")
    build=page.locator('.ws-builder-options')
    activate(build.get_by_text('PC build options',exact=True))
    build.get_by_role('combobox',name='Choose a setup').select_option('classic')
    expect(page.locator('.ws-monitor')).to_have_attribute('data-style','crt')
    build.get_by_role('combobox',name='Choose a setup').select_option('everyday')
    expect(page.locator('.ws-monitor')).to_have_attribute('data-style','wide')
    assert not errors, errors
    print(f"PASS {page.viewport_size['width']}px: screen-first layout, tools, and practice return", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", required=True)
    parser.add_argument("--served-root", type=Path, required=True)
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=args.served_root))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.browser)
            for width, height, touch in [(1440, 900, False), (390, 844, True), (320, 760, True)]:
                page = browser.new_page(viewport={"width": width, "height": height}, has_touch=touch, reduced_motion="reduce")
                verify(page, f"http://127.0.0.1:{server.server_port}/", touch, args.screenshots)
                page.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
