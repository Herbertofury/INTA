"""Exercise Petz 5 browser save transfer with a synthetic file, not a player's save."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

SAMPLE = b'\xb8\x0b' + b'PfMaGiCpEtZIII' + bytes(range(65))
NAME = 'Practice-fixture.pet'
SECOND = 'Practice second.pet'
THIRD = 'Practice third.pet'
FIXTURE = """<!doctype html><meta charset=utf-8><button id=open>Open Petz files</button><p id=error role=status></p>
<script type=module>
import {managePetz5Files} from './petz5-profile.mjs';
const open=document.querySelector('#open'), error=document.querySelector('#error');
open.addEventListener('click',()=>managePetz5Files().catch(e=>{error.textContent=e.message;}));
</script>"""


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def open_page(ctx, url):
    page=ctx.new_page()
    page.route('**/file-fixture',lambda route:route.fulfill(content_type='text/html',body=FIXTURE))
    page.goto(url+'file-fixture')
    page.get_by_role('button',name='Open Petz files').click()
    return page


def saved_file(name, data):
    return {'name':name,'mimeType':'application/octet-stream','buffer':data}


def download(dialog, name=NAME):
    with dialog.page.expect_download() as event:
        dialog.get_by_role('button',name='Download '+name,exact=True).click()
    result=event.value
    assert result.suggested_filename==name
    return Path(result.path()).read_bytes()


def roundtrip(browser, url):
    first=browser.new_context(accept_downloads=True)
    page=first.new_page()
    media=[]
    page.on('request',lambda req: media.append(req.url) if '/petz5-media/' in req.url else None)
    page.goto(url+'?petz=5#home')
    page.get_by_role('button',name='Pet files',exact=True).click()
    dialog=page.get_by_role('dialog',name='Petz 5 files')
    expect(dialog).to_contain_text('Your adopted Petz will appear here.')
    blocked=open_page(first,url)
    expect(blocked.locator('#error')).to_contain_text('Close Petz 5 in the other tab')
    blocked.close()
    picker=dialog.get_by_label('Import .pet files')
    picker.set_input_files({'name':NAME,'mimeType':'application/octet-stream','buffer':SAMPLE})
    expect(dialog.get_by_role('status')).to_contain_text('imported into this browser')
    expect(dialog.get_by_role('status')).to_contain_text('Petz 5 will check it')
    payload=download(dialog)
    assert payload==SAMPLE
    picker.set_input_files({'name':NAME.upper(),'mimeType':'application/octet-stream',
                            'buffer':SAMPLE[:-1]+b'x'})
    expect(dialog.get_by_role('status')).to_contain_text('already lives in this profile')
    assert download(dialog)==SAMPLE
    picker.set_input_files({'name':'Not-a-save.pet','mimeType':'application/octet-stream','buffer':b'x'*90})
    expect(dialog.get_by_role('status')).to_contain_text('Choose a compatible Petz 5 save')
    expect(dialog.get_by_role('list',name='Adopted Petz').get_by_role('listitem')).to_have_count(1)
    picker.focus()
    second_bytes, third_bytes = SAMPLE+b'other', SAMPLE+b'third'
    picker.set_input_files([
        saved_file(SECOND,second_bytes),
        saved_file(NAME.upper(),SAMPLE+b'wrong'),
        saved_file('Damaged.pet',b'x'*90),
        saved_file(THIRD,third_bytes),
    ])
    expect(dialog.get_by_role('status')).to_contain_text('2 imported, 2 not imported.')
    expect(picker).to_be_focused()
    results=dialog.get_by_role('list',name='Import results')
    expect(results.get_by_role('listitem')).to_have_count(4)
    expect(results).to_contain_text('Practice second.pet: Imported.')
    expect(results).to_contain_text('already lives in this profile')
    expect(results).to_contain_text('Damaged.pet: Choose a compatible Petz 5 save.')
    assert download(dialog,SECOND)==second_bytes
    assert download(dialog,THIRD)==third_bytes
    assert download(dialog)==SAMPLE
    picker.set_input_files([saved_file(f'Extra-{i}.pet',SAMPLE) for i in range(17)])
    expect(dialog.get_by_role('status')).to_contain_text('No Petz were imported.')
    expect(results).to_be_hidden()
    expect(dialog.get_by_role('list',name='Adopted Petz').get_by_role('listitem')).to_have_count(3)
    picker.evaluate("""input=>{
      const dt=new DataTransfer();
      for(let i=0;i<3;i++)dt.items.add(new File([new Uint8Array(23*1024*1024)],'Too large '+i+'.pet'));
      input.files=dt.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }""")
    expect(dialog.get_by_role('status')).to_contain_text('No Petz were imported.')
    expect(picker).to_have_js_property('value','')
    expect(dialog.get_by_role('list',name='Adopted Petz').get_by_role('listitem')).to_have_count(3)
    assert not media, media
    dialog.get_by_role('button',name='Back to INTA').click()
    expect(dialog).to_be_hidden()
    first.close()

    second=browser.new_context(accept_downloads=True,viewport={'width':390,'height':844},has_touch=True)
    phone=open_page(second,url).get_by_role('dialog',name='Petz 5 files')
    expect(phone).to_contain_text('Your adopted Petz will appear here.')
    phone.get_by_label('Import .pet files').set_input_files([saved_file(NAME,payload),saved_file(THIRD,third_bytes)])
    expect(phone.get_by_role('status')).to_contain_text('2 imported, 0 not imported.')
    assert download(phone)==SAMPLE
    assert download(phone,THIRD)==third_bytes
    second.close()
    unsupported=browser.new_context()
    unsupported.add_init_script("Object.defineProperty(navigator,'locks',{value:undefined});")
    blocked=open_page(unsupported,url)
    expect(blocked.locator('#error')).to_contain_text('This browser cannot safely open local Petz 5 files.')
    expect(blocked.get_by_role('dialog',name='Petz 5 files')).to_have_count(0)
    unsupported.close()
    print('PASS synthetic Petz batch: desktop and phone imports, exact byte downloads, mixed results, limits and cross-tab lock',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,required=True)
    args=ap.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=args.browser)
            roundtrip(b,f'http://127.0.0.1:{server.server_port}/')
            b.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
