"""Run customer Help in Chromium at desktop and touch widths, without sending a request."""
import re
from pathlib import Path
from runpy import run_path

serve_and_check = run_path(str(Path(__file__).with_name('dialog-tools.browser.py')))['serve_and_check']
from playwright.sync_api import expect


def check(page, url, width, touch):
    errors, posts = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: posts.append(request.url) if request.method != 'GET' else None)
    page.goto(url)
    page.locator('#home-problem-text').fill('My iPhone says SOS only but Wi-Fi works')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    expect(guide.locator('#help-guide-title')).to_contain_text('lost cellular service')
    expect(guide.locator('.help-first li')).to_have_count(3)
    expect(guide.locator('.help-current')).to_contain_text('15 seconds')
    expect(guide.locator('.help-step-sources a')).to_have_attribute('href', 'https://support.apple.com/en-us/120000')
    line = guide.get_by_role('button', name='Check the affected line without removing it')
    line.tap() if touch else line.click()
    expect(guide.locator('.help-current')).to_contain_text('Do not erase an eSIM')
    guide.get_by_role('button', name='That fixed it').click()
    expect(guide.locator('.help-success')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('My iPhone Wi-Fi cannot connect to my router')
    guide.locator('#help-root').get_by_role('button', name='Request a time', exact=True).click()
    request = page.locator('#request-dialog')
    expect(request).to_be_visible()
    draft = request.locator('[name=message]')
    expect(draft).to_have_value(re.compile('cannot connect to my router'))
    expect(draft).not_to_have_value(re.compile('reported resolved|without removing it'))
    assert not errors, errors
    assert not posts, posts
    print(f'PASS {width}px: cellular status, official source, eSIM protection and corrected draft; nothing sent.', flush=True)


if __name__ == '__main__':
    serve_and_check(check)
