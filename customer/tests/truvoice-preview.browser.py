"""User-visible original voice vs. fallback on the built customer page."""
import argparse
import base64
import functools
import io
import threading
import wave
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


TOKEN = 'A' * 32
MODE = 'ca141fd0-ac7f-11d1-97a3-006008273000'
ORIGINAL = 'Original L&H TruVoice · Local Windows SAPI4'
FALLBACK = 'Original TruVoice preview did not play. '


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def stub_wav():
    data = io.BytesIO()
    with wave.open(data, 'wb') as pcm:
        pcm.setparams((1, 2, 8000, 0, 'NONE', 'not compressed'))
        pcm.writeframes(bytes(1600))
    return base64.b64encode(data.getvalue()).decode()


def verify(page, url):
    page.add_init_script("""(() => {
      window.deviceLines = [];
      window.previewCalls = [];
      window.fixtureResponse = null;
      const realFetch = window.fetch.bind(window);
      window.fetch = (url, options) => {
        if (url !== 'http://127.0.0.1:5194/tts') return realFetch(url, options);
        previewCalls.push([options.headers.Authorization, JSON.parse(options.body)]);
        if (fixtureResponse === null) return Promise.reject(new TypeError('test: local network access denied'));
        return Promise.resolve(new Response(JSON.stringify(fixtureResponse), {status:200}));
      };
      window.fixtureVoices = [{name:'Test local voice',voiceURI:'test:local',lang:'en-US',localService:true,default:true}];
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      Object.defineProperty(window, 'speechSynthesis', {value:Object.assign(new EventTarget(),{
        getVoices:() => fixtureVoices,
        speak:line => { deviceLines.push(line.text); queueMicrotask(() => line.onend?.()); },
        cancel(){}
      })});
      window.wavStarts = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) { wavStarts++; return start.apply(this,args); };
    })()""")
    page.goto(url)
    page.locator('.page-companion .companion-menu-toggle').click()
    page.get_by_role('menuitem',name='Characters & animations…').click()
    studio = page.get_by_role('dialog',name='Companion characters and animations')
    studio.locator('.companion-studio-select').select_option('genie')
    expect(page.locator('.page-companion')).to_have_attribute('data-loaded','true')
    studio.get_by_text('Voice and captions', exact=True).click()
    studio.get_by_label('Speech provider').select_option('truvoice-preview')
    studio.get_by_label('Local voice pairing token').fill(TOKEN)
    status = studio.locator('.companion-voice-status')
    preview = studio.get_by_role('button',name='Preview voice')
    studio.get_by_label('Installed voice').select_option('test:local')
    preview.click()
    expect(status).to_have_text(FALLBACK + 'On-device speech · Test local voice')
    calls = page.evaluate('previewCalls')
    assert len(calls) == 1 and calls[0][0] == 'Bearer ' + TOKEN and calls[0][1]['voice']['engineModeId'] == MODE
    assert page.evaluate('[deviceLines.length,wavStarts]') == [1,0]
    page.evaluate("speechSynthesis.dispatchEvent(new Event('voiceschanged'))")
    expect(status).to_have_text(FALLBACK + 'On-device speech · Test local voice')
    page.evaluate('data => { fixtureResponse = data; }', {
        'engine':'L&H TruVoice via SAPI4','engineModeId':MODE,
        'audioWavBase64':stub_wav(),'mouthTimeline':[]
    })
    preview.click()
    expect(status).to_have_text(ORIGINAL)
    assert page.evaluate('previewCalls.length') == 2 and page.evaluate('[deviceLines.length,wavStarts]') == [1,1]
    page.evaluate("speechSynthesis.dispatchEvent(new Event('voiceschanged'))")
    expect(status).to_have_text(ORIGINAL)
    studio.get_by_label('Installed voice').select_option('')
    page.evaluate('fixtureVoices = []; fixtureResponse = null')
    preview.click()
    expect(status).to_have_text(FALLBACK + 'Captions are active.')
    assert page.evaluate('previewCalls.length') == 3 and page.evaluate('[deviceLines.length,wavStarts]') == [1,1]
    studio.press('Escape')
    page.locator('#home-problem-text').fill('Printer not connecting')
    page.get_by_role('button',name='Find a fix',exact=True).click()
    expect(page.locator('#help-dialog')).to_be_visible()
    page.keyboard.press('Escape')
    page.locator('.hero-actions [data-action=schedule]').click()
    expect(page.locator('#request-dialog')).to_be_visible()
    assert page.evaluate('previewCalls.length') == 3, 'ordinary help or booking contacted the helper'
    print('PASS Genie preview distinguishes a decoded mock WAV, the local voice, and captions; help and request still open')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', type=Path, required=True)
    parser.add_argument('--served-root', type=Path, required=True)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=args.served_root))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=str(args.browser))
            for width, height, motion in [(1280,900,'no-preference'),(390,844,'reduce')]:
                page = browser.new_page(viewport={'width':width,'height':height}, reduced_motion=motion)
                verify(page,f'http://127.0.0.1:{server.server_port}/')
                page.close()
            browser.close()
    finally:
        server.shutdown()
