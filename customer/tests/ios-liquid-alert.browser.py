"""Verify iPhone connector guidance and draft correction in real customer UI."""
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
    page.locator('#home-problem-text').fill('My iPhone says Liquid Detected')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    expect(guide.locator('#help-guide-title')).to_contain_text('let the connector dry')
    expect(guide.locator('.help-first li')).to_have_count(3)
    expect(guide.locator('.help-current')).to_contain_text('Do not override')
    expect(guide.locator('.help-step-sources a').first).to_have_attribute('href', 'https://support.apple.com/en-us/102643')
    dry = guide.get_by_role('button', name='Let the iPhone and cable dry')
    dry.tap() if touch else dry.click()
    expect(guide.locator('.help-current')).to_contain_text('24 hours')
    expect(guide.locator('.help-current')).to_contain_text('No rice')
    guide.get_by_role('button', name='That fixed it').click()
    expect(guide.locator('.help-success')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('My iPhone says Liquid Detected after I spilled water on it')
    guide.locator('#help-root').get_by_role('button', name='Request a time', exact=True).click()
    request = page.locator('#request-dialog')
    expect(request).to_be_visible()
    draft = request.locator('[name=message]')
    expect(draft).to_have_value(re.compile('spilled water'))
    expect(draft).not_to_have_value(re.compile('reported resolved|Let the iPhone and cable dry'))
    assert not errors, errors
    assert not posts, posts
    print(f'PASS {width}px: isolated alert, Apple source, dry-first checks, and no stale draft.', flush=True)


if __name__ == '__main__':
    serve_and_check(check)
