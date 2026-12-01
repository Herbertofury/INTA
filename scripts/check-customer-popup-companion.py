"""Chromium desktop/phone checks for the same live companion in native dialogs."""
import argparse

from playwright.sync_api import expect, sync_playwright


def main():
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument('url')
    options.add_argument('--browser')
    args = options.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.browser)
        for width, height in [(1366, 900), (390, 844)]:
            page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width < 500,
                                    reduced_motion='reduce')
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.goto(args.url)
            actor = page.locator('.companion-actor')
            expect(actor).to_have_attribute('data-frame-visible','true')
            page.evaluate("window.popupProofActor=document.querySelector('.companion-actor')")
            original_offset = actor.evaluate('(e)=>e.style.translate')
            page.locator('#home-problem-text').fill('My Brother HL-L2350DW printer says offline')
            page.locator('#home-problem button[type=submit]').click()
            help_dialog = page.locator('#help-dialog')
            dock = help_dialog.locator('.popup-companion')
            field = help_dialog.locator('#help-issue')
            expect(help_dialog).to_be_visible()
            expect(dock.locator('.companion-actor')).to_be_visible()
            expect(field).to_have_value('My Brother HL-L2350DW printer says offline')
            field.focus()
            expect(field).to_be_focused()
            page.locator('#home-problem-text').evaluate('(el)=>el.focus()')
            expect(field).to_be_focused()
            assert actor.evaluate('(el)=>el===window.popupProofActor')

            # A catalog recommendation may reach the mascot only when clicked.
            help_dialog.evaluate("(dialog)=>document.dispatchEvent(new CustomEvent('inta:issue-guidance',{detail:{dialog,active:true,hint:'Check the printer display before changing settings.'}}))")
            actor.click()
            expect(dock.locator('.companion-message')).to_contain_text('Check the printer display')
            ask = dock.locator('.companion-question input')
            ask.fill('Wi-Fi disconnects at home')
            dock.locator('.companion-question button').click()
            expect(field).to_have_value('Wi-Fi disconnects at home')
            assert actor.evaluate('(el)=>el===window.popupProofActor')

            actor.click(button='right') if width > 500 else dock.get_by_role('button',name='More',exact=True).tap()
            menu = dock.get_by_role('menu',name='Companion shortcuts')
            expect(menu).to_be_visible()
            menu.locator('[data-command=studio]').click()
            studio = dock.get_by_role('dialog',name='Companion characters and animations')
            expect(studio).to_be_visible()
            expect(studio.locator('select').first).to_be_focused()
            studio.locator('[aria-label="Close character studio"]').press('Escape')
            expect(studio).to_be_hidden()
            expect(help_dialog).to_be_visible()
            expect(dock.get_by_role('button',name='More',exact=True)).to_be_focused()
            actor.press('Shift+F10')
            expect(menu).to_be_visible()
            menu.locator('[role=menuitem]').first.press('Escape')
            expect(menu).to_be_hidden()
            expect(help_dialog).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
            assert actor.evaluate("(node)=>node.getBoundingClientRect().width>20")
            # The dock never overlays a hovered/focused repair control.
            field.scroll_into_view_if_needed()
            field_box = field.bounding_box()
            actor_box = actor.bounding_box()
            assert actor_box and field_box
            assert (actor_box['y'] + actor_box['height'] <= field_box['y'] or
                    field_box['y'] + field_box['height'] <= actor_box['y'])
            help_dialog.get_by_role('button',name='Close guided help').click()
            expect(help_dialog).to_be_hidden()
            expect(page.locator('#mascot-root .page-companion .companion-actor')).to_be_visible()
            assert actor.evaluate('(e)=>e.style.translate') == original_offset
            page.locator('#home-problem button[type=submit]').click()
            expect(help_dialog.locator('.popup-companion .companion-actor')).to_be_visible()
            assert actor.evaluate('(el)=>el===window.popupProofActor')
            help_dialog.get_by_role('button',name='Close guided help').click()
            page.locator('.hero-actions [data-action=schedule]').click()
            request_dialog = page.locator('#request-dialog')
            expect(request_dialog.locator('.popup-companion .companion-actor')).to_be_visible()
            assert actor.evaluate('(el)=>el===window.popupProofActor')
            request_dialog.get_by_role('button',name='Close service request').click()
            expect(page.locator('#mascot-root .page-companion .companion-actor')).to_be_visible()
            assert not errors,errors
            page.close()
            print(f'PASS {width}×{height}: native guide, same actor, issue suggestion and ask, studio and Escape, focus, close/reopen')
        browser.close()


if __name__ == '__main__':
    main()
