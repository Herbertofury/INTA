"""Run the complete FreeDOS window and checkpoint workflow through the built site."""
import argparse
import functools
import http.server
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser',required=True)
parser.add_argument('--client',type=Path,default=Path('dist/client'))
parser.add_argument('--graphical',action='store_true',help='Boot KolibriOS and verify its real graphical display.')
args=parser.parse_args()

class Fixture(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Fixture,directory=args.client.resolve())) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    address=f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=args.browser)
        for width,height in [(1366,900),(390,844)]:
            page=b.new_page(viewport={'width':width,'height':height})
            page.set_default_timeout(8_000)
            page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(address) and route.request.method=='GET' else route.abort())
            page.goto(address+'#workstation')
            page.locator('[data-ws-app=emulator]:visible').first.click()
            guest=page.locator('.inta-emulator')
            if args.graphical:
                guest.locator('select').select_option('kolibri')
                guest.locator('[data-emulator=start]').click()
                expect(guest.locator('[data-emulator=pause]')).to_be_enabled(timeout=18000)
                expect(guest.locator('.emulator-display canvas')).to_be_visible(timeout=16000)
                guest.locator('.emulator-diagnostics:not(.emulator-checkpoint) summary').click()
                guest.locator('[data-emulator=check]').click()
                expect(guest.locator('[data-emulator=diagnostics]')).to_have_attribute('data-graphical','true')
                print(f'{width}×{height}: real KolibriOS graphical display',flush=True)
                page.close()
                continue
            guest.locator('select').select_option('freedos')
            guest.locator('[data-emulator=start]').click()
            screen=guest.locator('.emulator-text')
            expect(screen).to_contain_text('Welcome to the INTA Computer Club.',timeout=20_000)
            # Since the guest opens maximized, use the Start launcher to open another app.
            page.locator('[data-ws-action=start]:visible').first.click()
            page.locator('.ws-start-menu [data-ws-app=notes]').click()
            expect(guest.locator('[data-emulator=pause]')).to_have_text('Resume')
            notes=page.locator('.ws-window[data-app=notes]')
            notes.get_by_role('textbox',name='Your note').fill('Test foreground draft')
            notes.locator('[data-ws-action=close-window]').click()
            expect(page.locator('[data-ws-task=emulator]')).to_have_attribute('aria-pressed','true')
            guest.locator('.emulator-diagnostics:not(.emulator-checkpoint) summary').click()
            check=guest.locator('[data-emulator=check]')
            check.click()
            d=guest.locator('[data-emulator=diagnostics]')
            expect(d).to_have_attribute('data-running','false')
            print('Before explicit resume',width,d.get_attribute('data-paused'),d.get_attribute('data-running'),flush=True)
            guest.locator('[data-emulator=pause]').click()
            check.click()
            print('After explicit resume',width,d.get_attribute('data-paused'),d.get_attribute('data-running'),flush=True)
            expect(d).to_have_attribute('data-paused','false')
            expect(d).to_have_attribute('data-running','true')
            def command(value):
                guest.get_by_role('textbox',name='Text to type into the vintage computer').fill(value)
                guest.get_by_role('button',name='Type & Enter').click()
            # This RAM-only state change distinguishes real restore from a fake UI receipt.
            command('SET INTA_PROOF=EARLY')
            expect(screen).to_contain_text('SET INTA_PROOF=EARLY')
            guest.locator('.emulator-checkpoint summary').click()
            guest.get_by_role('button',name='Save checkpoint').click()
            checkpoint=guest.locator('[data-emulator=checkpoint-status]')
            expect(checkpoint).to_have_text('Checkpoint saved for this session.')
            expect(guest.locator('[data-emulator=pause]')).to_have_text('Pause')
            command('SET INTA_PROOF=LATER')
            expect(screen).to_contain_text('SET INTA_PROOF=LATER')
            page.once('dialog',lambda dialog:dialog.accept())
            guest.get_by_role('button',name='Restore checkpoint').click()
            expect(checkpoint).to_have_text('Checkpoint restored.')
            expect(guest.locator('[data-emulator=pause]')).to_have_text('Pause')
            command('ECHO %INTA_PROOF%')
            expect(screen).to_contain_text(r'A:\>ECHO %INTA_PROOF%')
            expect(screen).to_contain_text(r'ECHO %INTA_PROOF%')
            expect(screen).not_to_contain_text('SET INTA_PROOF=LATER')
            assert screen.inner_text().count('EARLY')>=2,screen.inner_text()
            # Windows-style active task toggles minimize and restore without a restart.
            task=page.locator('[data-ws-task=emulator]')
            task.click()
            expect(guest).not_to_be_visible()
            task.click()
            expect(guest).to_be_visible()
            expect(guest.locator('[data-emulator=pause]')).to_have_text('Resume')
            expect(guest.get_by_role('button',name='Restore checkpoint')).to_be_enabled()
            print(f'{width}×{height}: real FreeDOS resumes after foreground close, restores RAM state, and minimizes/restores',flush=True)
            page.close()
    server.shutdown()
