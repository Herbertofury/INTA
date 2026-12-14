#!/usr/bin/env python3
"""Check the built Hub's navigation, search, Command Center, checklist and News with keyboard and touch."""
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


def check_news_media_filter(page):
    """A local, muted fixture exercises the filter without loading publisher media."""
    import base64
    import io
    import wave

    page.goto(page.url.split("#", 1)[0] + "#news")
    silence = io.BytesIO()
    with wave.open(silence, "wb") as stream:
        stream.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
        stream.writeframes(bytes(160000))
    category = page.locator("#news-digest-category")
    card = page.locator("#news-digest .news-story").first
    visible = card.evaluate("""async (card, encoded) => {
      const media = document.createElement('div');
      media.className = 'news-media';
      const player = document.createElement('audio');
      player.id = 'silent-test-player';
      player.controls = player.muted = true;
      const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      player.src = URL.createObjectURL(new Blob([bytes], {type:'audio/wav'}));
      media.append(player);
      card.append(media);
      document.querySelector('#news-digest-category').add(new Option('Other', 'test-hidden'));
      await player.play();
      return card.dataset.digestCategory;
    }""", base64.b64encode(silence.getvalue()).decode("ascii"))
    player = page.locator("#silent-test-player")
    category.select_option(visible)
    page.wait_for_function("document.querySelector('#silent-test-player').currentTime > 0.05")
    expect(player).to_have_js_property("paused", False)
    category.select_option("test-hidden")
    expect(player).to_be_hidden()
    expect(player).to_have_js_property("paused", True)
    position = player.evaluate("audio => audio.currentTime")
    assert position > 0
    category.select_option("")
    expect(player).to_be_visible()
    expect(player).to_have_js_property("paused", True)
    assert player.evaluate("audio => audio.currentTime") == position
    player.evaluate("audio => URL.revokeObjectURL(audio.src)")
    page.reload()


def check_news(page):
    def save(tab, source):
        return tab.locator(f'[data-news-save="{source}"]')

    def visible_saves(tab, expected):
        selected = tab.locator('[data-news-save][aria-pressed="true"]')
        expect(selected).to_have_count(len(expected))
        assert selected.evaluate_all("rows => rows.map(row => row.dataset.newsSave)") == expected

    # Both tabs must be open before the first save. Write in the reverse of
    # directory order; the UI stays in catalog order without reordering storage.
    first, second, third = "cisa-advisories", "cisa-kev", "fbi-cyber"
    page.locator('[data-nav="news"]').press("Enter")
    expect(page.locator("#news-directory")).to_be_visible()
    phone = page.context.new_page()
    phone.set_viewport_size({"width": 390, "height": 844})
    phone.goto(page.url)
    stored = "JSON.parse(localStorage.getItem('inta:news-follows:v1'))"
    if page.evaluate("!!navigator.locks"):
        # Hold the shared write lock to interleave explicit edits predictably.
        # The UI must respond immediately; the final removal must win on disk.
        page.evaluate("""() => new Promise(ready => {
          navigator.locks.request('inta:news-follows:v1', () => new Promise(release => {
            window.releaseNews = release;
            ready();
          }));
        })""")
        save(page, first).press("Enter")
        save(phone, first).tap()
        visible_saves(page, [first])
        visible_saves(phone, [first])
        save(page, first).press("Space")
        visible_saves(page, [])
        assert page.evaluate(stored) is None
        page.evaluate("""() => {
          window.releaseNews();
          return navigator.locks.request('inta:news-follows:v1', () => {});
        }""")
        assert page.evaluate(stored) == []
        visible_saves(phone, [])

    save(page, second).press("Enter")
    save(phone, first).tap()
    visible_saves(page, [first, second])
    visible_saves(phone, [first, second])
    assert page.evaluate(stored) == [second, first]
    page.reload()
    visible_saves(page, [first, second])

    # A removal in another tab must refresh the filtered list without
    # disturbing the filters or orphaning keyboard focus.
    search = page.locator("#news-search")
    category = page.locator("#news-category")
    only = page.locator("#news-saved")
    search.fill("CISA")
    category.select_option("advisory")
    only.check()
    save(page, second).focus()
    save(phone, first).tap()
    visible_saves(page, [second])
    expect(save(page, second)).to_be_focused()
    save(phone, second).tap()
    expect(page.locator("[data-news-id]")).to_have_count(0)
    expect(only).to_be_focused()
    expect(search).to_have_value("CISA")
    expect(category).to_have_value("advisory")
    only.uncheck()
    search.fill("")
    save(page, third).press("Space")
    visible_saves(phone, [third])
    phone.reload()
    visible_saves(phone, [third])
    assert phone.evaluate(stored) == [third]

    # A denied storage API should neither wipe the other tab's saved
    # sources nor discard this tab's temporary edits on route changes.
    phone.add_init_script("""Object.defineProperty(window, 'localStorage', {get() {
        throw new DOMException('Storage blocked', 'SecurityError');
    }});""")
    phone.reload()
    save(phone, first).tap()
    expect(phone.locator("#toast")).to_contain_text("this tab")
    save(phone, second).tap()
    save(phone, first).tap()
    phone.locator("#mobile-menu").tap()
    phone.locator('[data-nav="home"]').tap()
    expect(phone.locator("#news-directory")).to_have_count(0)
    phone.go_back()
    visible_saves(phone, [second])
    assert page.evaluate(stored) == [third]
    phone.close()


def check_saved_removal(page):
    """Unsave follows the displayed list, not the first or first-saved bookmark."""
    root = page.url.split("#", 1)[0]
    touch = page.locator("#mobile-menu").is_visible()

    def stored():
        return page.evaluate("JSON.parse(localStorage.getItem('inta:favorite-tools:v1'))")

    def ids():
        return buttons.evaluate_all("buttons => buttons.map(b => b.dataset.save)")

    def remove(index, repeat=False):
        if repeat:
            page.keyboard.press("Enter")
        else:
            button = buttons.nth(index)
            if touch:
                button.evaluate('b => b.scrollIntoView({block: "center", behavior: "instant"})')
                button.tap()
            else:
                # An onscreen replacement can still be behind the toast or companion.
                button.evaluate("b => window.scrollBy(0, b.getBoundingClientRect().top - innerHeight + 76)")
                button.press("Enter")
        expected.remove(order.pop(index))
        assert stored() == expected
        assert ids() == order
        target = buttons.nth(min(index, len(order) - 1)) if order else page.locator(fallback)
        expect(target).to_be_focused()
        expect(target).to_be_in_viewport()
        assert target.evaluate("""el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }""")
        expect(page).to_have_url(url)

    # The prior NAPS2 save must survive both filtered views.
    original = stored()
    for route, selector, fallback in (
        ("#saved?category=online&sort=name-desc", "#tool-results", "#library-search"),
        ("#online?group=file-analysis&saved=1", "#online-results", "#online-saved-only"),
    ):
        page.goto(root + "#online?group=file-analysis")
        seed = page.locator("#online-results [data-save]")
        for index in range(10):
            seed.nth(index).press("Enter")
        expected = stored()
        assert len(expected) == len(original) + 10
        page.goto(root + route)
        buttons = page.locator(selector + " [data-save]")
        expect(buttons).to_have_count(10)

        url = page.url
        order = ids()
        remove(9)  # Tail: use the previous row.
        remove(5)
        remove(5, repeat=True)  # Real Enter must act on the visible successor.
        page.reload()
        expect(page).to_have_url(url)
        assert stored() == expected and ids() == order
        while order:
            remove(0)
        assert stored() == original


def check_access_note_reflow(page):
    """WinSCP's long checksums must stay selectable inside the detail column."""
    page.goto(page.url.split("#", 1)[0] + "#tool/winscp")
    note = page.locator(".detail-main .access-note")
    expect(note).to_be_visible()
    expected = page.evaluate("window.INTA_DATA.toolAccess.winscp.note")
    # At 861px the page itself fits, but the note can overlap the side panel.
    for width in (320, 390, 861, 1024, 1280):
        page.set_viewport_size({"width": width, "height": 844})
        text, fits = note.evaluate("""el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          const text = selection.toString();
          selection.removeAllRanges();
          const box = el.getBoundingClientRect();
          const root = document.documentElement;
          const fits = root.scrollWidth <= root.clientWidth + 1
            && [...range.getClientRects()].every(r => r.left >= box.left - 1 && r.right <= box.right + 1);
          return [text, fits];
        }""")
        assert text == expected, f"Selected access note differs at {width}px"
        assert fits, f"Tool access note overflows its column at {width}px"


def check_cross_tab_progress(page):
    """A full-guide write must not interrupt an unrelated or shorter view."""
    root = page.url.split("#", 1)[0]
    page.goto(root + "#job/remote-support")
    expect(page.locator('[data-job-workspace="remote-support"]')).to_be_visible()
    page.evaluate("""() => {
      window.progressEvents = 0;
      addEventListener('storage', event => {
        if (event.key === 'inta:job-checklists:v1') window.progressEvents++;
      });
    }""")
    other = page.context.new_page()
    other.set_viewport_size(page.viewport_size)
    other.goto(root + "#job/client-handoff")

    def toggle(selector):
        count = page.evaluate("window.progressEvents")
        control = other.locator(selector + " [data-check-job]")
        if other.locator("#mobile-menu").is_visible():
            control.tap()
        else:
            control.press("Space")
        page.wait_for_function("previous => window.progressEvents > previous", arg=count)
        page.bring_to_front()

    try:
        page.keyboard.press("Control+k")
        page.keyboard.type("NA")
        toggle("#job-step-01")
        expect(page.locator("#global-search")).to_be_focused()
        page.keyboard.type("PS2")
        expect(page.locator('#search-results [href="#tool/naps2"]')).to_be_visible()
        page.goto(root + "#job/client-handoff")
        expect(page.locator("#job-step-01 [data-check-job]")).to_be_checked()

        # Full-guide step 01 is not one of the nine short handoff checks.
        page.goto(root + "#checklist")
        remaining = page.locator('[data-mission-filter="open"]')
        remaining.press("Enter")
        query = page.locator("[data-mission-search]")
        query.fill("record")
        toggle("#job-step-01")
        expect(query).to_be_focused()
        expect(query).to_have_value("record")
        expect(remaining).to_have_attribute("aria-pressed", "true")
        expect(page.locator("[data-mission-row]:visible")).to_have_count(4)

        # This filtered-out step still affects the short checklist total.
        count = page.locator("#progress-count")
        toggle("#job-step-closeout-threats")
        expect(count).to_have_text("1 of 9 checks")
        toggle("#job-step-closeout-threats")
        expect(count).to_have_text("0 of 9 checks")
    finally:
        other.close()


def check_home_guide_back(page):
    """Back reopens the first steps, including the link inside an expanded row."""
    home = page.url.split("#", 1)[0] + "#home"
    page.goto(home)
    printer = page.locator('[data-quick-start="fix-a-printer"]')
    remote = page.locator('[data-quick-start="remote-help"]')
    guide = remote.locator(".home-case-guide")
    title = printer.locator(".home-case-link")
    open_rows = page.locator(".home-tool-reveal[open]")

    def follow(control):
        if page.locator("#mobile-menu").is_visible():
            control.tap()
        else:
            control.press("Enter")

    follow(printer.locator("summary"))
    follow(remote.locator("summary"))
    follow(guide)
    expect(page.locator("#quick-remote-help h3")).to_be_focused()
    for _ in range(2):
        page.go_back()
        expect(page).to_have_url(home)
        expect(open_rows).to_have_count(2)
        assert page.evaluate("history.state.intaHomeGuide") == {
            "id": "remote-help", "guide": True, "expanded": ["fix-a-printer", "remote-help"]
        }
        expect(printer.locator(".home-case-guide")).to_be_visible()
        expect(guide).to_be_focused()
        expect(guide).to_be_in_viewport()
        page.go_forward()
        expect(page.locator("#quick-remote-help h3")).to_be_focused()
    page.go_back()
    follow(remote.locator("summary"))
    follow(title)
    expect(page.locator("#quick-fix-a-printer h3")).to_be_focused()
    page.go_back()
    expect(open_rows).to_have_count(1)
    expect(title).to_be_focused()
    expect(title).to_be_in_viewport()

    # Selecting the same guide from search is not a Home row activation.
    page.locator("#global-search").fill("printer")
    follow(page.locator('#search-results [data-search-scenario="fix-a-printer"]'))
    expect(page.locator("#quick-fix-a-printer h3")).to_be_focused()
    page.go_back()
    expect(open_rows).to_have_count(0)
    expect(page.locator("#main")).to_be_focused()


def check_updates_links(page):
    """Directory shortcuts and exact maintenance results reveal headings, not actions."""
    page.goto(page.url.split("#", 1)[0] + "#updates")
    directory = page.locator(".updates-library h2")
    search = page.locator("#updates-search")
    shell = page.locator("#updates-shell")
    risk = page.locator("#updates-risk")
    expect(page.locator(".updates-hero")).to_be_in_viewport()
    expect(directory).not_to_be_in_viewport()

    def follow(link):
        if page.locator("#mobile-menu").is_visible():
            link.tap()
        else:
            link.press("Enter")

    def reached(heading):
        expect(heading).to_be_focused()
        expect(heading).to_be_in_viewport()
        assert heading.evaluate("""el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }""")

    for category in ("recovery", "updates"):
        link = page.locator(f'.updates-hero-actions a[href="#updates?category={category}"]')
        follow(link)
        reached(directory)
        expect(page.locator(".updates-category-tabs .active")).to_have_attribute("data-update-category", category)
    search.fill("history")
    shell.select_option("PowerShell")
    risk.select_option("read-only")
    follow(link)  # Already on this fragment: no hashchange or rerender.
    reached(directory)
    expect(search).to_have_value("history")
    expect(shell).to_have_value("PowerShell")
    expect(risk).to_have_value("read-only")

    # Several cards match these words and the exact title is not the first.
    title = "Open Windows Update"
    heading = page.locator('[data-update-command-card="windows-update-open"] h3')
    for _ in range(2):
        page.keyboard.press("Control+k")
        page.get_by_role("searchbox", name="Search all problems, tools and playbooks").fill(title)
        follow(page.locator('#search-results a[href="#updates?q=Open%20Windows%20Update"]'))
        reached(heading)
        expect(search).to_have_value(title)
        assert page.locator("[data-update-command-card]:visible").first.get_attribute("data-update-command-card") != "windows-update-open"
    page.reload()
    reached(heading)
    page.go_back()
    reached(directory)
    expect(page.locator(".updates-category-tabs .active")).to_have_attribute("data-update-category", "updates")


def check_filtered_checklist(page):
    """The next Space must never silently change an offscreen verification."""
    page.goto(page.url.split("#", 1)[0] + "#checklist")
    checks = page.locator("[data-mission-row] input")
    search = page.locator("[data-mission-search]")
    protect, verify, billing, handoff = (checks.nth(i) for i in (0, 5, 7, 8))

    def focused(control):
        expect(control).to_be_focused()
        expect(control).to_be_in_viewport()
        assert control.evaluate("""el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }""")

    for mode, mark in (("open", True), ("done", False)):
        if not mark:
            # In All steps the changed row stays present and keeps focus.
            protect.press("Space")
            expect(protect).to_be_focused()
        search.fill("record")
        page.locator(f'[data-mission-filter="{mode}"]').press("Enter")
        if page.locator("#mobile-menu").is_visible():
            verify.tap()
        else:
            verify.press("Space")
        focused(billing)  # Skips a filtered step and crosses to the final stage.
        page.keyboard.press("Space")
        focused(handoff)
        page.keyboard.press("Space")
        focused(protect)  # No successor: move back to the previous match.
        expect(search).to_have_value("record")
        count = 3 if mark else 1
        expect(page.locator("#progress-count")).to_have_text(f"{count} of 9 checks")
        with page.expect_download() as event:
            page.get_by_role("button", name="Export checklist", exact=True).press("Enter")
        exported = event.value.path().read_text(encoding="utf-8")
        assert f"Checklist: {count}/9 checks" in exported
        page.reload()
        for i, box in ((1, protect), (6, verify), (8, billing), (9, handoff)):
            expected = not mark if i == 1 else mark
            assert box.is_checked() == expected
            title = box.get_attribute("data-check-title")
            assert f"- [{'x' if expected else ' '}] {i}. {title}" in exported

    verified = page.locator('[data-mission-filter="done"]')
    verified.press("Enter")
    protect.press("Space")
    focused(verified)
    page.keyboard.press("Space")
    expect(page.locator("#progress-count")).to_have_text("0 of 9 checks")


def check_playbook_back(page):
    """Back should resume the chosen control, not start a fresh directory."""
    directory = page.url.split("#", 1)[0] + "#playbooks"
    page.goto(directory)
    field = page.locator("#jobs-search")
    category = page.locator("#jobs-category")
    row = page.locator('#job-results [data-job-route="#job/printer-repair"]')
    title = row.locator('h3 a[href="#job/printer-repair"]')
    action = row.locator(".job-row-open")
    back = page.locator(".job-page .back-link")
    field.fill("printer")
    filtered = directory + "?q=printer"
    expect(page).to_have_url(filtered)
    for control in (title, action):
        if page.locator("#mobile-menu").is_visible():
            control.tap()
        else:
            field.focus()
            for _ in range(page.locator("#job-results a").count() + 3):
                page.keyboard.press("Tab")
                if control.evaluate("a => a === document.activeElement"):
                    break
            expect(control).to_be_focused()
            page.keyboard.press("Enter")
        expect(back).to_be_visible()
        assert page.url.endswith("#job/printer-repair")
        page.go_back()
        expect(field).to_have_value("printer")
        expect(control).to_be_focused()
        expect(control).to_be_in_viewport()
        expect(page).to_have_url(filtered)

    # An independent global search must not reuse a previous row activation.
    page.locator("#global-search").fill("printer")
    page.locator('#search-results a[href="#job/printer-repair"]').press("Enter")
    expect(back).to_be_visible()
    page.go_back()
    expect(field).to_have_value("printer")
    expect(page.locator("#main")).to_be_focused()

    # Tapping the card itself uses its title. A second traversal must still work.
    row.locator(".job-row-meta").tap()
    expect(back).to_be_visible()
    for _ in range(2):
        page.go_back()
        expect(title).to_be_focused()
        page.go_forward()
        expect(back).to_be_visible()

    # The explicit directory link starts from the top, even for an unfiltered origin.
    for _ in range(2):
        back.press("Enter")
        expect(page.locator("#main")).to_be_focused()
        expect(field).to_have_value("")
        expect(page).to_have_url(directory)
        title.press("Enter")
        expect(back).to_be_visible()
    page.go_back()
    expect(title).to_be_focused()
    category.select_option(label="Devices & peripherals")
    field.fill("synthetic-missing-57294")
    page.locator("#job-results [data-reset-jobs]").press("Enter")
    expect(field).to_be_focused()
    expect(field).to_have_value("")
    expect(category).to_have_value("")
    expect(row).to_be_visible()
    expect(page).to_have_url(directory)

    # Branded headings can have an external icon before the guide title.
    update = page.locator('#job-results h3 a[href="#job/windows-update"]')
    update.press("Enter")
    expect(page.locator('[data-job-workspace="windows-update"]')).to_be_visible()
    page.go_back()
    expect(update).to_be_focused()
    expect(update).to_be_in_viewport()


def check_playbook_undo(page):
    page.goto(page.url.split("#", 1)[0] + "#job/printer-repair")
    first = page.locator("#job-step-01 [data-check-job]")
    second = page.locator("#job-step-02 [data-check-job]")
    results = page.locator('[data-check-type="verify"]')
    count = page.locator("#progress-count")
    reset = page.get_by_role("button", name="Start a fresh checklist")
    undo = page.get_by_role("button", name="Undo", exact=True)
    first.press("Space")
    results.nth(1).press("Space")
    total = page.locator("[data-check-job]").count()

    # The collapsed companion and its transparent wrapper must not steal Undo.
    for width in (320, 390, 540):
        page.set_viewport_size({"width": width, "height": 844})
        reset.press("Enter")
        expect(count).to_have_text(f"0 of {total} checks")
        page.locator("#inta-public-companion-toggle").tap(trial=True)
        undo.tap()
        expect(count).to_have_text(f"2 of {total} checks")

    # Undo should only replace missing entries, not the newer decision on a
    # verification item or steps checked here and in a second open tab.
    page.set_viewport_size({"width": 1280, "height": 844})
    # Delay the notifications only in this tab. Undo still needs to respect
    # the other tab's completed writes before those events have arrived.
    page.add_init_script("""window.addEventListener('storage', event => {
        if (window.holdChecklistEvents && event.key === 'inta:job-checklists:v1') event.stopImmediatePropagation();
    }, true)""")
    page.reload()
    other = page.context.new_page()
    other.goto(page.url)
    result = other.locator('[data-check-type="verify"]').nth(1)
    expect(result).to_be_checked()
    reset.press("Enter")
    expect(result).not_to_be_checked()
    second.press("Space")
    expect(other.locator("#job-step-02 [data-check-job]")).to_be_checked()
    result.press("Space")
    expect(results.nth(1)).to_be_checked()
    page.evaluate("window.holdChecklistEvents = true")
    result.press("Space")
    other.locator('[data-check-type="verify"]').first.press("Space")
    expect(result).not_to_be_checked()
    expect(results.nth(1)).to_be_checked()
    expect(results.first).not_to_be_checked()
    undo.press("Enter")
    expect(other.locator("#progress-count")).to_have_text(f"3 of {total} checks")
    other.close()

    page.reload()
    expect(first).to_be_checked()
    expect(second).to_be_checked()
    expect(results.first).to_be_checked()
    expect(results.nth(1)).not_to_be_checked()
    expect(count).to_have_text(f"3 of {total} checks")
    saved = page.evaluate("JSON.parse(localStorage.getItem('inta:job-checklists:v1'))['printer-repair']")
    assert saved["step:anchor:step-01"] is True and saved["step:anchor:step-02"] is True
    title = results.nth(1).get_attribute("data-check-title")
    assert saved["verify:title:" + title] is False
    with page.expect_download() as event:
        page.get_by_role("button", name="Export checklist", exact=True).press("Enter")
    exported = event.value.path().read_text(encoding="utf-8")
    assert f"Checklist: 3/{total} checks" in exported
    assert "- [x] 2. " + second.get_attribute("data-check-title") in exported
    assert "- [ ] " + title in exported


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser", help="Chromium executable; defaults to Playwright's browser")
    args = parser.parse_args()
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=args.browser)
        try:
            context = browser.new_context(viewport={"width": 390, "height": 844},
                                          has_touch=True, offline=True, reduced_motion="reduce")
            errors, requests = [], []
            context.on("weberror", lambda event: errors.append(str(event.error)))
            context.on("request", lambda req: requests.append(req.url)
                    if req.url.startswith(("https://", "http://")) else None)
            page = context.new_page()
            page.goto(args.html.resolve().as_uri() + "#home")
            check(page)
            for width in (390, 1280):
                page.set_viewport_size({"width": width, "height": 844})
                check_search(page)
                check_command_center(page)
                check_updates_links(page)
                check_home_guide_back(page)
                check_playbook_back(page)
                check_saved_removal(page)
                check_filtered_checklist(page)
                check_cross_tab_progress(page)
            check_access_note_reflow(page)
            check_playbook_undo(page)
            check_news(page)
            check_news_media_filter(page)
            assert not errors, errors
            assert not requests, requests
        finally:
            browser.close()
    print("PASS offline Hub navigation: keyboard, touch, search, Command Center, Updates links, Home guide and playbook Back and Undo, News, native media filters, saved removal, filtered checklist focus, cross-tab progress and access-note reflow, 390 → 1280 → 390 resize.")


if __name__ == "__main__":
    main()
