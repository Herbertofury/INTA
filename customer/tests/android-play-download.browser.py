"""Exercise Android Play Store Guided Help and a corrected draft without sending."""
import re
from pathlib import Path
from runpy import run_path
from playwright.sync_api import expect

serve_and_check = run_path(str(Path(__file__).with_name('dialog-tools.browser.py')))['serve_and_check']


def check(page, url, width, touch):
    errors, posts = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: posts.append(request.url) if request.method != 'GET' else None)
    page.goto(url)
    page.locator('#home-problem-text').fill('Google Play Store download pending')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    expect(guide.locator('#help-step-title')).to_have_text('Confirm the device and affected app')
    expect(guide.locator('.help-current')).not_to_contain_text('Clear cache')
    chooser = guide.get_by_role('combobox', name='Device with the problem')
    chooser.fill('Android')
    choice = guide.get_by_role('option', name='Android phone / tablet')
    choice.tap() if touch else choice.click()
    expect(guide.locator('#help-step-title')).to_have_text('Check one app versus multiple downloads')
    expect(guide.locator('.help-first li')).to_have_count(3)
    expect(guide.locator('.help-current')).to_contain_text('available for your device')
    expect(guide.locator('.help-step-sources a').first).to_have_attribute('href', 'https://support.google.com/googleplay/answer/14121592')
    later = guide.get_by_role('button', name='If several downloads still stall, check the Store app')
    later.tap() if touch else later.click()
    expect(guide.locator('.help-current')).to_contain_text('Clear cache only if offered')
    expect(guide.locator('.help-current')).to_contain_text('Google Play services, and your Google Account unchanged')
    guide.get_by_role('button', name='That fixed it').click()
    expect(guide.locator('.help-success')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('My Android phone is slow')
    guide.locator('#help-root').get_by_role('button', name='Message INTA', exact=True).click()
    request = page.locator('#request-dialog')
    expect(request).to_be_visible()
    draft = request.locator('[name=message]')
    expect(draft).to_have_value(re.compile('My Android phone is slow'))
    expect(draft).not_to_have_value(re.compile('reported resolved|several downloads'))
    assert not errors, errors
    assert not posts, posts
    print(f'PASS {width}px: device confirmation, one app vs multiple, cache-only, corrected local draft.', flush=True)


if __name__ == '__main__':
    serve_and_check(check)
