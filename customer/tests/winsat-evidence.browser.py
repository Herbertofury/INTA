"""Check the real customer Guided Help route and private draft in Chromium."""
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
    page.locator('#home-problem-text').fill('WinSAT state 2 after a GPU upgrade on Windows 11')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    expect(guide.locator('#help-guide-title')).to_contain_text('saved WinSAT result')
    expect(guide.locator('.help-first li')).to_have_count(3)
    expect(guide.locator('.help-current')).to_contain_text('not a date')
    expect(guide.locator('.help-step-sources a').first).to_have_attribute('href', 'https://learn.microsoft.com/en-us/windows/win32/winsat/win32-winsat')
    state = guide.get_by_role('button', name='Read the assessment state before trusting a score')
    state.tap() if touch else state.click()
    expect(guide.locator('.help-current')).to_contain_text('does not match the hardware')
    guide.get_by_role('button', name='That fixed it').click()
    expect(guide.locator('.help-success')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('My Windows 11 PC is slow')
    guide.locator('#help-root').get_by_role('button', name='Message INTA', exact=True).click()
    request = page.locator('#request-dialog')
    expect(request).to_be_visible()
    draft = request.locator('[name=message]')
    expect(draft).to_have_value(re.compile('My Windows 11 PC is slow'))
    expect(draft).not_to_have_value(re.compile('reported resolved|assessment state'))
    assert not errors, errors
    assert not posts, posts
    print(f'PASS {width}px: old score, Microsoft source, state 2, and corrected private draft.', flush=True)


if __name__ == '__main__':
    serve_and_check(check)
