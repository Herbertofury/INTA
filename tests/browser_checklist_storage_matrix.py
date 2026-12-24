#!/usr/bin/env python3
"""Diagnose Chromium local storage across rapid reload and a clean profile reopen."""
import argparse
import json
import tempfile
from pathlib import Path
from urllib.parse import quote, urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_checklist_contrast import context_options, local_server, persistent_reopen, restrict_context


PLAIN = """<!doctype html><meta charset="utf-8"><title>INTA synthetic storage matrix</title>
<p id="count"></p><div id="checks"></div><script>
const key = 'inta-ci:matrix-marks', chosen = new Array(9).fill(false);
const raw = localStorage.getItem(key);
if (raw !== null) {
  const parsed = JSON.parse(raw);
  for (let i=0;i<9;i++) chosen[i] = parsed[i] === true;
}
function render() { document.querySelector('#count').textContent = chosen.filter(Boolean).length + ' of 9 checks'; }
for (let i=0;i<9;i++) {
  const label=document.createElement('label'), box=document.createElement('input');
  box.type='checkbox'; box.checked=chosen[i]; label.append(box, 'Synthetic check '+i);
  document.querySelector('#checks').append(label);
  box.addEventListener('change',()=>{chosen[i]=box.checked;localStorage.setItem(key,JSON.stringify(chosen));render();});
}
render();
</script>"""


def plain_state(page):
    return page.evaluate("""() => {
      try {
        const raw=localStorage.getItem('inta-ci:matrix-marks');
        const marks=raw===null ? null : JSON.parse(raw);
        return {marks, sentinel:localStorage.getItem('inta-ci:matrix-local')==='fixture',
                session:sessionStorage.getItem('inta-ci:matrix-session')==='fixture',
                inputs:Array.from(document.querySelectorAll('input'),x=>x.checked)};
      } catch (_) { return {error:'storage-read'}; }
    }""")


def profile_metadata(profile):
    # Known scratch profile only; no data contents or original user profiles.
    folder = Path(profile) / 'Default' / 'Local Storage'
    if not folder.is_dir() or folder.is_symlink():
        return {'present':False}
    files = [p for p in folder.rglob('*') if p.is_file() and not p.is_symlink()]
    return {'present':True,'files':len(files),'bytes':sum(p.stat().st_size for p in files)}


def plain_rapid(browser_type, executable, uri, theme):
    """Match real input/reload/clear transitions without any authored Hub code."""
    phases, external = [], []
    expected = [i in (0,3,7) for i in range(9)]
    with tempfile.TemporaryDirectory(prefix='inta-matched-storage-') as profile:
        def launch():
            context = browser_type.launch_persistent_context(
                profile, executable_path=executable, **context_options(uri, 1280, False, theme))
            return restrict_context(context, uri, external)

        def open_page(context, seed=False):
            context.add_init_script(f"localStorage.setItem('inta-ci:matrix-theme', '{theme}')")
            page = context.new_page()
            page.goto(uri)
            if seed:
                page.evaluate("""() => {
                    localStorage.setItem('inta-ci:matrix-local','fixture');
                    sessionStorage.setItem('inta-ci:matrix-session','fixture');
                }""")
            return page

        def toggle(page):
            for index in (0,3,7):
                box=page.locator('input').nth(index)
                box.focus()
                page.keyboard.press('Space')

        ctx=launch()
        try:
            page=open_page(ctx, seed=True)
            for phase, marks in (('initial',[False]*9),('selected',expected),('cleared',[False]*9)):
                if phase!='initial':
                    toggle(page)
                before=plain_state(page)
                page.reload()
                after=plain_state(page)
                ok=before.get('inputs')==marks and after.get('inputs')==marks
                if phase!='initial':
                    ok=ok and before.get('marks')==marks and after.get('marks')==marks
                ok=ok and before.get('sentinel') is True and after.get('sentinel') is True
                phases.append({'phase':phase,'before':before,'after':after,'pass':ok})
                # Match the real browser test's screenshot/readback activity.
                for box in page.locator('input').all():
                    box.screenshot(animations='disabled')
            # Set known true values explicitly if an earlier probe failed. This is
            # independent plain-only instrumentation, never a product-state repair.
            for index in (0,3,7):
                box=page.locator('input').nth(index)
                if not box.is_checked():
                    box.focus();page.keyboard.press('Space')
            before=plain_state(page)
        finally:
            ctx.close()
        disk=profile_metadata(profile)
        ctx=launch()
        try:
            page=open_page(ctx)
            after=plain_state(page)
        finally:
            ctx.close()
        final=profile_metadata(profile)
    ok=(all(p['pass'] for p in phases) and not external and before.get('marks')==expected
        and after.get('marks')==expected and after.get('inputs')==expected
        and before.get('sentinel') is True and after.get('sentinel') is True)
    return {'phases':phases,'before_close':before,'after_reopen':after,'after_close_disk':disk,
            'final_disk':final,'pass':ok}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html',type=Path,default=Path('site/index.html'))
    args=parser.parse_args()
    html=args.html.resolve()
    failures=[]
    with sync_playwright() as runtime:
        full=runtime.chromium.executable_path
        assert Path(full).is_file(), 'Full Chrome for Testing is required for the comparison'
        with tempfile.TemporaryDirectory(prefix='inta-storage-matrix-page-') as tmp:
            fixture=Path(tmp)/'plain.html'
            fixture.write_text(PLAIN, encoding='utf-8')
            with local_server(fixture.parent) as blank_server, local_server(html.parent) as hub_server:
                for engine, executable in (('headless-shell',None),('full-chrome',full)):
                    for scheme, plain, hub in (
                        ('file',fixture.as_uri(),html.as_uri()+'#checklist'),
                        ('http',blank_server+'/plain.html',hub_server+'/'+quote(html.name)+'#checklist'),
                    ):
                        for theme in ('light','dark'):
                            label={'engine':engine,'origin':scheme,'theme':theme}
                            try:
                                result=plain_rapid(runtime.chromium,executable,plain,theme)
                            except Exception as error:
                                result={'pass':False,'error':type(error).__name__}
                            print('CHECKLIST_MATCHED_PLAIN '+json.dumps({**label,**result},sort_keys=True),flush=True)
                            if not result['pass']:
                                failures.append(('plain',label))
                            try:
                                # Strict actual application check, identical to the
                                # release gate; catch only to finish the comparison.
                                persistent_reopen(runtime.chromium,executable,hub,theme)
                                passed=True
                            except Exception as error:
                                print('CHECKLIST_MATRIX_ERROR '+json.dumps({**label,'error':type(error).__name__}),flush=True)
                                passed=False
                            print('CHECKLIST_MATRIX_REAL '+json.dumps({**label,'pass':passed},sort_keys=True),flush=True)
                            if not passed:
                                failures.append(('real',label))
    assert not failures, failures


if __name__=='__main__':
    main()
