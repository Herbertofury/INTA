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

            assert help_dialog.locator('.companion-popup-host').count() == 0
            assert dock.evaluate("(el)=>getComputedStyle(el.parentElement).position==='fixed'")
            assert dock.locator('.companion-eyebrow').is_hidden()
            if width>500:
                assert actor.evaluate('(e)=>e.style.translate') == original_offset
            # The real relay follows the live issue, gives a real source, and
            # neither saves anything nor takes focus from the native input.
            field.fill('Chrome fake virus notifications on Windows 11')
            bubble = dock.locator('.companion-bubble')
            expect(bubble).to_be_visible()
            expect(dock.locator('.companion-message')).to_contain_text('Avoid the warning')
            expect(dock.locator('.companion-guidance-tools a')).to_have_attribute('href',__import__('re').compile(r'^https://support.google.com/chrome/'))
            link = dock.locator('.companion-guidance-tools a')
            expect(link).to_have_attribute('target','_blank')
            expect(field).to_be_focused()
            source = link.get_attribute('href')
            # Inspect real target navigation without making a third-party request.
            page.context.route(source,lambda route: route.fulfill(status=200,body='Official source fixture'))
            with page.expect_popup() as opened:
                link.click()
            source_tab = opened.value
            expect(source_tab.locator('body')).to_have_text('Official source fixture')
            assert source_tab.url == source
            source_tab.close()
            expect(help_dialog).to_be_visible()
            expect(field).to_have_value('Chrome fake virus notifications on Windows 11')
            dock.get_by_role('button',name='Close companion speech bubble').click()
            field.fill('Chrome fake virus notifications on Windows 11 again')
            expect(bubble).to_be_hidden()
            field.fill('My Brother HL-L2350DW printer is offline on Windows 11')
            expect(bubble).to_contain_text('Brother HL-L2350DW')
            expect(dock.locator('.companion-guidance-tools a')).to_have_attribute('href',__import__('re').compile(r'^https://support.brother.com/'))
            field.fill('Zqvx no identifiable symptom')
            expect(bubble).to_contain_text('Start with one example.')
            expect(dock.locator('.companion-guidance-tools a')).to_have_count(0)
            field.fill('')
            expect(bubble).to_be_hidden()
            expect(field).to_be_focused()
            actor.click()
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
            def separate(a,b):
                return (a['x']+a['width']<=b['x'] or b['x']+b['width']<=a['x'] or
                        a['y']+a['height']<=b['y'] or b['y']+b['height']<=a['y'])
            assert separate(actor_box,field_box),(actor_box,field_box)
            field.fill('Chrome fake virus notifications on Windows 11')
            expect(bubble).to_be_visible()
            assert separate(bubble.bounding_box(),field.bounding_box()),(bubble.bounding_box(),field.bounding_box())
            help_dialog.evaluate("(el)=>el.scrollTop=el.scrollHeight")
            help_dialog.evaluate("(el)=>el.scrollTop=0")
            expect(actor).to_be_visible()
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
            expect(request_dialog.locator('.companion-bubble')).not_to_contain_text('Avoid the warning')
            assert actor.evaluate('(el)=>el===window.popupProofActor')
            request_dialog.get_by_role('button',name='Close service request').click()
            expect(page.locator('#mascot-root .page-companion .companion-actor')).to_be_visible()
            assert not errors,errors
            page.close()
            print(f'PASS {width}×{height}: native guide, same actor, issue suggestion and ask, studio and Escape, focus, close/reopen')
        # Close a real modal while an original frame sequence is live; the
        # same floating actor returns without recreating or leaving stale UI.
        page = browser.new_page(viewport={'width':1366,'height':900},reduced_motion='no-preference')
        page.goto(args.url)
        actor = page.locator('.companion-actor')
        expect(actor).to_have_attribute('data-frame-visible','true')
        page.evaluate("window.popupProofActor=document.querySelector('.companion-actor')")
        page.locator('#home-problem-text').fill('My printer is offline')
        page.locator('#home-problem button[type=submit]').click()
        dialog = page.locator('#help-dialog')
        active_actor = dialog.locator('.popup-companion .companion-actor')
        active_actor.click()
        expect(dialog.locator('.popup-companion')).to_have_attribute('data-animating','true')
        dialog.get_by_role('button',name='Close guided help').click()
        expect(dialog).to_be_hidden()
        expect(page.locator('#mascot-root .companion-actor')).to_be_visible()
        assert actor.evaluate('(el)=>el===window.popupProofActor')
        expect(page.locator('#mascot-root .companion-bubble')).to_be_hidden()
        print('PASS original animation active during close: same actor returns, no stale modal bubble')
        page.close()
        browser.close()


if __name__ == '__main__':
    main()
