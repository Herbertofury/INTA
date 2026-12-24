#!/usr/bin/env python3
"""Exercise portable progress files, explicit restore, scope, and refusal."""
import argparse
import json
import tempfile
from pathlib import Path
from urllib.parse import quote, urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_checklist_contrast import local_server
from browser_checklist_storage_guidance import DENY_CHECKLIST_WRITE


def scope_controls(page):
    region=page.locator('[data-checkpoint-controls]')
    if region.get_attribute('open') is None:
        region.locator('summary').click()
    return region


def upload(page, path):
    scope_controls(page).locator('[data-checkpoint-file]').set_input_files(str(path))


def marks(page, selector):
    return page.locator(selector).evaluate_all('(nodes)=>nodes.map(n=>n.checked)')


def save(page, root):
    with page.expect_download() as received:
        scope_controls(page).locator('[data-checkpoint-save]').click()
    download=received.value
    payload=json.loads(Path(download.path()).read_text(encoding='utf-8'))
    target=root/download.suggested_filename
    target.write_text(json.dumps(payload),encoding='utf-8')
    return target,payload


def check(browser,base,route,denied):
    is_file=urlsplit(base).scheme=='file'
    with tempfile.TemporaryDirectory(prefix='inta-checkpoint-fixture-') as tmp, \
            browser.new_context(offline=is_file,service_workers='block',accept_downloads=True,
                                reduced_motion='reduce',viewport={'width':1280,'height':844}) as ctx:
        if denied:
            ctx.add_init_script(DENY_CHECKLIST_WRITE)
        remote=[]
        local=urlsplit(base)
        def route_only(intercept):
            address=urlsplit(intercept.request.url)
            if (address.scheme,address.netloc)==(local.scheme,local.netloc):
                return intercept.continue_()
            remote.append('remote request');return intercept.abort()
        if not is_file:
            ctx.route('**/*',route_only)
        page=ctx.new_page()
        if is_file:
            page.on('request',lambda request:remote.append('remote request')
                    if request.url.startswith(('http:','https:')) else None)
        # Seed independent *synthetic* visible progress in another job and in a
        # full-only verification row. Never read or write a real job/profile.
        page.goto(base+'#job/backup-restore')
        other=page.locator('input[data-check-job]').first
        other.focus();page.keyboard.press('Space');expect(other).to_be_checked()
        if route=='#checklist':
            page.goto(base+'#job/client-handoff')
            outside=page.locator('input[data-check-type=verify]').first
            outside.focus();page.keyboard.press('Space');expect(outside).to_be_checked()
        page.goto(base+route)
        selector='.mission-check > input' if route=='#checklist' else 'input[data-check-job]'
        boxes=page.locator(selector)
        box=boxes.first;box.focus();page.keyboard.press('Space');expect(box).to_be_checked()
        selected=marks(page,selector)
        path,payload=save(page,Path(tmp))
        assert payload['format']=='inta-checklist-progress' and payload['version']==1
        assert payload['jobId']=='client-handoff'
        assert payload['scope']==('focused' if route=='#checklist' else 'full')
        assert [entry[1] for entry in payload['entries']]==selected
        assert all(type(entry[1]) is bool for entry in payload['entries'])
        assert set(payload)=={'format','version','jobId','scope','entries'}
        box.focus();page.keyboard.press('Space');expect(box).not_to_be_checked()
        cleared=marks(page,selector)
        # File selection only previews, never modifies a mark.
        upload(page,path)
        preview=page.locator('[data-checkpoint-preview]')
        expect(preview).to_contain_text('Review restore:')
        assert marks(page,selector)==cleared
        preview.locator('[data-checkpoint-cancel]').click()
        expect(preview).to_be_hidden()
        assert marks(page,selector)==cleared
        # Wrong job/scope, duplicated key, non-boolean value, malformed data.
        for serial,mutant in enumerate((
            {**payload,'jobId':'backup-restore'},
            {**payload,'scope':'full' if payload['scope']=='focused' else 'focused'},
            {**payload,'entries':[payload['entries'][0]]*len(payload['entries'])},
            {**payload,'entries':[[payload['entries'][0][0],'true'],*payload['entries'][1:]]},
            None,
        )):
            invalid=Path(tmp)/f'invalid-{serial}.json'
            invalid.write_text(json.dumps(mutant) if mutant is not None else '{',encoding='utf-8')
            upload(page,invalid)
            expect(preview).to_contain_text('Nothing changed.')
            assert marks(page,selector)==cleared
        upload(page,path)
        expect(preview).to_contain_text('Review restore:')
        preview.locator('[data-checkpoint-apply]').click()
        expect(boxes.first).to_be_checked()
        assert marks(page,selector)==selected
        page.get_by_role('button',name='Undo',exact=True).click()
        assert marks(page,selector)==cleared
        upload(page,path)
        page.locator('[data-checkpoint-apply]').click()
        expect(boxes.first).to_be_checked()
        assert marks(page,selector)==selected
        # Hash navigation keeps the same visit's in-memory fallback when the
        # synthetic write fails; no recovery is claimed across browser restart.
        if denied:
            expect(page.locator('#progress-note')).to_contain_text('browser storage is unavailable')
        if route=='#checklist':
            page.goto(base+'#job/client-handoff')
            expect(page.locator('input[data-check-type=verify]').first).to_be_checked()
        page.goto(base+'#job/backup-restore')
        expect(page.locator('input[data-check-job]').first).to_be_checked()
        assert not remote,remote
        print(f'PASS portable checkpoint {local.scheme} {route} denied={denied}: preview, refusal, explicit restore, Undo and scope',flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html',type=Path,default=Path('site/index.html'))
    args=parser.parse_args()
    html=args.html.resolve()
    with sync_playwright() as runtime:
        browser=runtime.chromium.launch()
        try:
            with local_server(html.parent) as origin:
                for base in (html.as_uri(),origin+'/'+quote(html.name)):
                    for route in ('#checklist','#job/client-handoff'):
                        for denied in (False,True):
                            check(browser,base,route,denied)
        finally:
            browser.close()


if __name__=='__main__':
    main()
