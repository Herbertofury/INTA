"""Portable session checkpoint smoke using the real v86 browser runtime."""
import argparse
import functools
import http.server
from pathlib import Path
import tempfile
import threading
from playwright.sync_api import expect, sync_playwright

class Fixture(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

def boot(browser, address, size, profile):
    width,height=size
    page=browser.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500,
                          reduced_motion='reduce',accept_downloads=True)
    page.set_default_timeout(10_000)
    page.route('**/*',lambda req: req.continue_() if req.request.url.startswith(address) and req.request.method=='GET' else req.abort())
    page.goto(address+'#workstation')
    page.locator('[data-ws-app=emulator]:visible').first.click()
    guest=page.locator('.inta-emulator')
    guest.locator('select').select_option(profile)
    src=lambda key:guest.locator(f'[data-emulator="{key}"]')
    expect(src('import-checkpoint')).to_be_disabled()
    expect(src('download-checkpoint')).to_be_disabled()
    src('start').click()
    if profile=='freedos':
        expect(guest.locator('.emulator-text')).to_contain_text('Welcome to the INTA Computer Club.',timeout=25_000)
    else:
        expect(guest.locator('canvas')).to_be_visible(timeout=25_000)
    guest.locator('.emulator-checkpoint summary').click()
    expect(src('download-checkpoint')).to_be_disabled()
    expect(src('import-checkpoint')).to_be_enabled()
    return page,guest,src

def command(guest,value):
    screen=guest.locator('.emulator-text')
    box=guest.get_by_role('textbox',name='Text to type into the vintage computer')
    box.fill(value)
    guest.get_by_role('button',name='Type & Enter').click()
    expect(box).to_have_value('')
    expect(screen).to_contain_text('A:\\>'+value)

def echo(guest,value):
    command(guest,'ECHO %INTA_PROOF%')
    # Assert the actual DOS command output, not the command line or snapshot UI.
    expect(guest.locator('.emulator-text')).to_contain_text(__import__('re').compile(r'ECHO %INTA_PROOF%\s*'+value))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser',required=True)
    parser.add_argument('--client',type=Path,default=Path('dist/client'))
    args=parser.parse_args()
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Fixture,directory=args.client.resolve())) as server, tempfile.TemporaryDirectory() as tmp:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        address=f'http://127.0.0.1:{server.server_port}/'
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=args.browser)
            for size in [(1366,900),(390,844)]:
                page,guest,src=boot(browser,address,size,'freedos')
                command(guest,'SET INTA_PROOF=EARLY')
                src('save-checkpoint').click()
                expect(src('checkpoint-status')).to_have_text('Checkpoint saved for this session.')
                with page.expect_download(timeout=12_000) as result:
                    src('download-checkpoint').click()
                dl=result.value
                assert dl.suggested_filename=='inta-freedos.inta-vm'
                snapshot=Path(tmp)/dl.suggested_filename
                dl.save_as(snapshot)
                assert snapshot.stat().st_size>4096
                assert snapshot.read_bytes()[:8]==b'INTAVM1\n'
                page.close()
                # Separate browser context, deliberate state change, no auto restore.
                page,guest,src=boot(browser,address,size,'freedos')
                command(guest,'SET INTA_PROOF=LATER')
                assert src('restore-checkpoint').is_disabled()
                corrupt=Path(tmp)/'damaged.inta-vm'
                damage=bytearray(snapshot.read_bytes());damage[-1]^=0x80;corrupt.write_bytes(damage);del damage
                src('import-checkpoint').set_input_files(corrupt)
                expect(src('portable-status')).to_contain_text('incomplete or changed')
                expect(src('pause')).to_have_text('Pause')
                echo(guest,'LATER')
                page.once('dialog',lambda d:d.dismiss())
                src('import-checkpoint').set_input_files(snapshot)
                expect(src('portable-status')).to_have_text('The checkpoint file was not restored.')
                echo(guest,'LATER')
                page.once('dialog',lambda d:d.accept())
                src('import-checkpoint').set_input_files(snapshot)
                expect(src('portable-status')).to_have_text('Checkpoint file restored.',timeout=15_000)
                expect(src('pause')).to_have_text('Pause')
                echo(guest,'EARLY')
                page.close()
                # Existing FreeDOS file must not stop the running graphical guest.
                page,guest,src=boot(browser,address,size,'kolibri')
                src('import-checkpoint').set_input_files(snapshot)
                expect(src('portable-status')).to_contain_text('came from (FreeDOS)')
                expect(src('pause')).to_have_text('Pause')
                expect(guest.locator('canvas')).to_be_visible()
                page.close()
                # The second bundled guest also exports/restores its real state.
                page,guest,src=boot(browser,address,size,'kolibri')
                src('save-checkpoint').click()
                expect(src('checkpoint-status')).to_have_text('Checkpoint saved for this session.')
                with page.expect_download(timeout=12_000) as result:
                    src('download-checkpoint').click()
                assert result.value.suggested_filename=='inta-kolibri.inta-vm'
                graphical=Path(tmp)/result.value.suggested_filename
                result.value.save_as(graphical)
                page.close()
                page,guest,src=boot(browser,address,size,'kolibri')
                page.once('dialog',lambda d:d.accept())
                src('import-checkpoint').set_input_files(graphical)
                expect(src('portable-status')).to_have_text('Checkpoint file restored.',timeout=15_000)
                expect(src('pause')).to_have_text('Pause')
                expect(guest.locator('canvas')).to_be_visible()
                page.close()
                print(f'PASS {size}: real local DOS and Kolibri downloads/restores in new browser contexts; corrupt/cancel preserve DOS RAM; wrong guest rejected')
            browser.close()

if __name__=='__main__':main()

