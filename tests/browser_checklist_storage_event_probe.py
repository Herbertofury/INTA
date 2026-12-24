#!/usr/bin/env python3
"""Source-only bounded diagnostic of same-document synthetic storage events.

This is not the Hub release gate and does not change #545/#551/#570/#571/#575.
On an authorized existing Chromium executor only, run:
  python3 tests/browser_checklist_storage_event_probe.py
  python3 tests/browser_checklist_storage_event_probe.py --engine full-chrome

One ephemeral 390px touch/light file and localhost HTTP case, each with a
fresh no-listener control and passive writer-document event arm. The exact
existing plain matrix is used, no Hub, extra tabs, CDP, forced disconnect,
repair, sleeps, retries or changed strict gate. It captures only synthetic
key categories, presence flags and empty/nonempty source URL; no raw values,
paths, source URLs, browser profile data or backend/disk inspection.

Current Chromium source describes a *hypothesis*, not evidence about the
exact tested build: CachedStorageArea::ResetConnection reloads local cache
from its backend, dispatching differences with no source ID/null URL; session
storage takes a different recovery path. A local delta with empty event URL
in the same writer document may support that hypothesis; no events cannot
rule it out. Adding a passive listener can itself affect delivery/timing,
hence the paired unchanged control. Never infer disk durability or a
confirmed disconnect from these observations alone.

https://chromium.googlesource.com/chromium/src/+/refs/heads/main/third_party/blink/renderer/modules/storage/cached_storage_area.cc
https://chromium.googlesource.com/chromium/src/+/refs/heads/main/content/browser/dom_storage/dom_storage_context_wrapper.cc
"""
import argparse
import json
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from browser_checklist_contrast import context_options, local_server, restrict_context
from browser_checklist_storage_matrix import PLAIN

# All exact keys are from the existing isolated plain matrix. We store only
# categories/booleans in this document, never local/session storage itself.
PASSIVE = """(() => {
  const keys = new Map([
    ['inta-ci:matrix-marks','marks'],['inta-ci:matrix-local','local-probe'],
    ['inta-ci:matrix-session','session-probe'],['inta-ci:matrix-theme','theme']
  ]);
  const events=[]; let overflow=false;
  Object.defineProperty(window,'__intaPassiveStorageEventProbe',{
    get:()=>({events:events.slice(),overflow}),enumerable:false
  });
  window.addEventListener('storage',event=>{
    const category=event.key===null?'clear':keys.get(event.key);
    if(!category)return;
    if(events.length>=32){overflow=true;return;}
    let area='unknown';
    try {
      if(event.storageArea===window.localStorage)area='local';
      else if(event.storageArea===window.sessionStorage)area='session';
    }catch(_){}
    events.push({category,area,oldPresent:event.oldValue!==null,
      newPresent:event.newValue!==null,urlEmpty:event.url==='',trusted:event.isTrusted===true});
  });
})();"""

THEME = "localStorage.setItem('inta-ci:matrix-theme','light');"
SEED = """() => {
  localStorage.setItem('inta-ci:matrix-local','fixture');
  sessionStorage.setItem('inta-ci:matrix-session','fixture');
}"""
SNAPSHOT = """() => {
  const result={marksStatus:'unknown',marks:null,localProbe:'unknown',
                sessionProbe:'unknown',inputs:[],count:null,events:null};
  const nodes=Array.from(document.querySelectorAll('input'));
  if(nodes.length===9)result.inputs=nodes.map(node=>node.checked);
  const count=/^([0-9]) of 9 checks$/.exec(document.querySelector('#count')?.textContent||'');
  if(count)result.count=Number(count[1]);
  try {
    const raw=localStorage.getItem('inta-ci:matrix-marks');
    if(raw===null)result.marksStatus='missing';
    else if(raw.length>256)result.marksStatus='invalid';
    else {
      let value;
      try{value=JSON.parse(raw);}catch(_){}
      if(Array.isArray(value)&&value.length===9&&value.every(x=>typeof x==='boolean')){
        result.marksStatus='ok';result.marks=value;
      }else result.marksStatus='invalid';
    }
  }catch(_){result.marksStatus='error';}
  try{result.localProbe=localStorage.getItem('inta-ci:matrix-local')==='fixture'?'retained':'missing';}
  catch(_){result.localProbe='error';}
  try{result.sessionProbe=sessionStorage.getItem('inta-ci:matrix-session')==='fixture'?'retained':'missing';}
  catch(_){result.sessionProbe='error';}
  result.events=window.__intaPassiveStorageEventProbe||null;
  return result;
}"""


def valid(snapshot, expected, phase):
    return (snapshot["inputs"] == expected and snapshot["count"] == sum(expected)
            and snapshot["localProbe"] == "retained"
            and snapshot["sessionProbe"] == "retained"
            and ((phase == "initial" and snapshot["marksStatus"] == "missing")
                 or (snapshot["marksStatus"] == "ok" and snapshot["marks"] == expected)))


def case(browser, uri, listen):
    external, errors = [], []
    context = restrict_context(
        browser.new_context(**context_options(uri, 390, True, "light")), uri, external
    )
    phases = []
    try:
        # Identical existing theme write in both arms, with a writer-only
        # passive listener beforehand in the instrumented arm.
        context.add_init_script((PASSIVE if listen else "") + THEME)
        page = context.new_page()
        page.on("pageerror", lambda _: errors.append(True))
        if urlsplit(uri).scheme == "file":
            page.on("request", lambda req: external.append("remote request")
                    if req.url.startswith(("http:", "https:")) else None)
        page.goto(uri)
        page.evaluate(SEED)
        for phase, expected in (
            ("initial", [False]*9),
            ("selected", [i in (0, 3, 7) for i in range(9)]),
            ("cleared", [False]*9),
        ):
            if phase != "initial":
                for i in (0, 3, 7):
                    page.locator("label").nth(i).tap()
            before = page.evaluate(SNAPSHOT)
            page.reload()
            after = page.evaluate(SNAPSHOT)
            passed = valid(before, expected, phase) and valid(after, expected, phase)
            phases.append({"phase": phase, "before": before, "after": after, "pass": passed})
            # Retain the original plain-matrix screenshot/readback activity,
            # in both arms; discard the synthetic image bytes immediately.
            for box in page.locator("input").all():
                box.screenshot(animations="disabled")
        return {"pass": all(p["pass"] for p in phases) and not external and not errors,
                "phases": phases, "external_request": bool(external),
                "page_error": bool(errors)}
    except Exception as error:
        # Bounded evidence only; exception messages can contain local paths.
        return {"pass": False, "phases": phases, "error": type(error).__name__,
                "external_request": bool(external), "page_error": bool(errors)}
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=("headless-shell", "full-chrome"),
                        default="headless-shell")
    args = parser.parse_args()
    failures = []
    with sync_playwright() as runtime:
        executable = None
        if args.engine == "full-chrome":
            executable = runtime.chromium.executable_path
            assert Path(executable).is_file(), "Full Chrome for Testing not installed"
        browser = runtime.chromium.launch(executable_path=executable)
        try:
            with tempfile.TemporaryDirectory(prefix="inta-passive-storage-page-") as tmp:
                fixture = Path(tmp)/"plain.html"
                fixture.write_text(PLAIN, encoding="utf-8")
                with local_server(fixture.parent) as origin:
                    for uri in (fixture.as_uri(), origin + "/plain.html"):
                        for listen in (False, True):
                            label = {"engine": args.engine, "version": browser.version,
                                     "origin": urlsplit(uri).scheme, "profile": "ephemeral",
                                     "width": 390, "theme": "light", "listener": listen}
                            result = case(browser, uri, listen)
                            print("CHECKLIST_PASSIVE_STORAGE " + json.dumps(
                                {**label, **result}, sort_keys=True), flush=True)
                            if not result["pass"]:
                                failures.append(label)
        finally:
            browser.close()
    assert not failures, failures


if __name__ == "__main__":
    main()
