#!/usr/bin/env python3
"""Separate timing probe: storage before the theme write and before the Hub starts."""
import argparse
import json
import tempfile
from pathlib import Path
from urllib.parse import quote, urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_checklist_contrast import (
    check, context_options, isolated_context, local_server, mark_is_painted,
    persistent_reopen, reload_probe, restrict_context, seed_sentinels,
)


# The only write below is the original fixture's theme preference, performed
# after recording the new document's raw view. The snapshot lives only in JS.
INIT = """() => {
  const keys=['step:anchor:step-closeout-protect','step:anchor:step-closeout-drivers',
              'step:anchor:step-closeout-billing'];
  const snapshot={read:'ok',marks:[null,null,null],localProbe:'unknown',sessionProbe:'unknown'};
  try {
    snapshot.localProbe=localStorage.getItem('inta-ci:checklist-local')==='fixture'?'retained':'missing';
  } catch (_) {snapshot.localProbe='error';}
  try {
    snapshot.sessionProbe=sessionStorage.getItem('inta-ci:checklist-session')==='fixture'?'retained':'missing';
  } catch (_) {snapshot.sessionProbe='error';}
  try {
    const raw=localStorage.getItem('inta:job-checklists:v1');
    if(raw===null) snapshot.read='missing-key';
    else {
      let saved;
      try {saved=JSON.parse(raw);} catch (_) {snapshot.read='invalid-json';}
      if(snapshot.read==='ok') {
        if(!saved||typeof saved!=='object'||Array.isArray(saved)) snapshot.read='invalid-shape';
        else {
          const job=saved['client-handoff'];
          if(job==null) snapshot.read='missing-job';
          else if(typeof job!=='object'||Array.isArray(job)) snapshot.read='invalid-shape';
          else snapshot.marks=keys.map(key=>typeof job[key]==='boolean'?job[key]:null);
        }
      }
    }
  } catch(error) {snapshot.read=error?.name==='SecurityError'?'security-error':'read-error';}
  Object.defineProperty(window,'__intaStoragePreApp',{
    value:Object.freeze(snapshot),writable:false,enumerable:false
  });
  localStorage.setItem('inta:theme:v1',THEME_JSON);
}"""


def open_instrumented(ctx, uri, theme, external, errors):
    script = INIT.replace('THEME_JSON', json.dumps(json.dumps(theme)))
    ctx.add_init_script('(' + script + ')()')
    page = ctx.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    if urlsplit(uri).scheme == 'file':
        page.on('request', lambda req: external.append('remote request')
                if req.url.startswith(('https:', 'http:')) else None)
    page.goto(uri)
    expect(page.locator('html')).to_have_attribute('data-theme',theme)
    assert page.evaluate("matchMedia('(forced-colors: active)').matches")
    return page


def raw_view(snapshot):
    return [snapshot.get('read'),snapshot.get('marks'),snapshot.get('localProbe')]


def observe(label, phase, before, page, marks):
    current = reload_probe(page)
    pre = page.evaluate('window.__intaStoragePreApp')
    assert isinstance(pre, dict), 'Pre-app read was not installed'
    same_before = raw_view(before)==raw_view(pre)
    same_after = raw_view(pre)==raw_view(current)
    correct = current.get('inputs') == [i in marks for i in (0,3,7)]
    interval = ('prior-to-startup' if not same_before else 'startup-interval' if not same_after
                else 'render-or-hydration' if not correct else 'unchanged')
    print('CHECKLIST_PREAPP '+json.dumps({**label,'phase':phase,'before':before,
          'pre_app':pre,'after':current,'interval':interval},sort_keys=True),flush=True)
    count=page.locator('#progress-count')
    expect(count).to_have_text(f'{len(marks)} of 9 checks')
    boxes=page.locator('.mission-check > input')
    ticks=page.locator('.mission-check .mission-tick')
    for i in range(9):
        assert boxes.nth(i).is_checked()==(i in marks),i
        assert mark_is_painted(ticks.nth(i))==(i in marks),i


def select_three(page,touch):
    boxes=page.locator('.mission-check > input')
    labels=page.locator('.mission-check')
    for i in (0,3,7):
        if touch:
            labels.nth(i).tap()
        else:
            boxes.nth(i).focus()
            page.keyboard.press('Space')
            expect(boxes.nth(i)).to_be_focused()


def run_phases(page,label,touch):
    seed_sentinels(page)
    for phase,marks in (('initial',set()),('selected',{0,3,7}),('cleared',set())):
        if phase!='initial':
            select_three(page,touch)
        expect(page.locator('#progress-count')).to_have_text(f'{len(marks)} of 9 checks')
        before=reload_probe(page)
        page.reload()
        observe(label,phase,before,page,marks)


def instrumented(browser_type,browser,uri,width,touch,theme,persistent):
    label={'origin':urlsplit(uri).scheme,'theme':theme,'profile':'persistent' if persistent else 'ephemeral',
           'width':width}
    external,errors=[],[]
    if not persistent:
        ctx=isolated_context(browser,uri,width,touch,theme,external)
        try:
            page=open_instrumented(ctx,uri,theme,external,errors)
            run_phases(page,label,touch)
            assert not external and not errors,(external,errors)
        finally:
            ctx.close()
        return
    with tempfile.TemporaryDirectory(prefix='inta-preapp-storage-') as profile:
        def launch():
            ctx=browser_type.launch_persistent_context(profile,**context_options(uri,width,touch,theme))
            return restrict_context(ctx,uri,external)
        ctx=launch()
        try:
            page=open_instrumented(ctx,uri,theme,external,errors)
            run_phases(page,label,touch)
            select_three(page,touch)
            expect(page.locator('#progress-count')).to_have_text('3 of 9 checks')
            before=reload_probe(page)
            assert before['read']=='ok' and before['marks']==[True,True,True],before
        finally:
            ctx.close()
        ctx=launch()
        try:
            # Do not seed sentinels or marks here: the init callback's first read
            # must be of the freshly reopened profile's existing state.
            page=open_instrumented(ctx,uri,theme,external,errors)
            observe(label,'clean-reopen',before,page,{0,3,7})
            assert not external and not errors,(external,errors)
        finally:
            ctx.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html',type=Path,default=Path('site/index.html'))
    args=parser.parse_args()
    html=args.html.resolve()
    failures=[]
    with sync_playwright() as runtime:
        browser=runtime.chromium.launch()
        try:
            with local_server(html.parent) as origin:
                for uri in (html.as_uri()+'#checklist',origin+'/'+quote(html.name)+'#checklist'):
                    for width,touch,theme,persistent in ((1280,False,'light',True),(390,True,'dark',False)):
                        for mode in ('control','pre-app'):
                            label={'origin':urlsplit(uri).scheme,'profile':'persistent' if persistent else 'ephemeral',
                                   'theme':theme,'width':width,'mode':mode}
                            try:
                                if mode=='pre-app':
                                    instrumented(runtime.chromium,browser,uri,width,touch,theme,persistent)
                                elif persistent:
                                    persistent_reopen(runtime.chromium,None,uri,theme)
                                else:
                                    check(browser,uri,width,touch,theme)
                                passed=True
                            except Exception as error:
                                print('CHECKLIST_PREAPP_CASE_ERROR '+json.dumps({**label,'error':type(error).__name__}),flush=True)
                                passed=False
                            print('CHECKLIST_PREAPP_CASE '+json.dumps({**label,'pass':passed},sort_keys=True),flush=True)
                            if not passed:
                                failures.append(label)
        finally:
            browser.close()
    assert not failures,failures


if __name__=='__main__':
    main()
