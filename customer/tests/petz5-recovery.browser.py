"""Reinstall the verified Petz 5 package into an empty browser profile, offline."""
import argparse
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy','same-origin')
        self.send_header('Cross-Origin-Embedder-Policy','require-corp')
        super().end_headers()


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,required=True)
    args=ap.parse_args()
    manifest=json.loads((args.served_root/'petz5-media/petz5-release-v2.json').read_bytes())
    engine=[manifest['loader'],manifest['data'],*manifest['engine'],*manifest['media']]
    files={x['file'] for x in engine}
    assert all((args.served_root/'petz5-media'/name).is_file() for name in files)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser)
            ctx=browser.new_context(viewport={'width':1280,'height':800})
            page=ctx.new_page()
            external=[]
            def route_request(route):
                if not route.request.url.startswith(url):
                    external.append(route.request.url);route.abort()
                else:
                    route.continue_()
            page.route('**/*',route_request)
            page.route('**/recovery-fixture',lambda route:route.fulfill(content_type='text/html',
                headers={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'},
                body='<!doctype html><title>Local Petz 5 recovery</title>'))
            page.goto(url+'recovery-fixture')
            result=page.evaluate("""async ()=>{
              const {openPetz5Release}=await import('./petz5-assets.mjs');
              if(!crossOriginIsolated)throw Error('Fixture isolation not established');
              let prepared=0;
              const release=await openPetz5Release('./petz5-media/petz5-release-v2.json',{
                signal:AbortSignal.timeout(95000),progress:n=>{prepared=n;}
              });
              const [wasm,data]=await Promise.all([release.readEngine(),release.readData(),release.install('inta-petz5-restore-test')]);
              if(!WebAssembly.validate(wasm))throw Error('Restored engine is not valid Wasm');
              const local=await navigator.storage.getDirectory();
              const install=await local.getDirectoryHandle('inta-petz5-restore-test');
              const game=await install.getDirectoryHandle('game');
              const executable=await (await game.getFileHandle('Petz 5.exe')).getFile();
              const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await executable.arrayBuffer())),
                b=>b.toString(16).padStart(2,'0')).join('');
              const profile=await install.getDirectoryHandle('profile');
              let profileFiles=0;for await(const entry of profile.values())profileFiles++;
              return {engineBytes:wasm.length,dataBytes:data.length,checkedInstallBytes:prepared,executable:hash,profileFiles};
            }""")
            assert not external,external
            assert result['executable']=='908052f1321f70533e1369c748c92462da24089af6b1fd97939a2b2caa6872ab',result
            assert result['profileFiles']==0,result
            assert result['checkedInstallBytes']==sum(part['decodedSize'] for part in manifest['media']),result
            assert result['engineBytes']==sum(part['decodedSize'] for part in manifest['engine']),result
            assert result['dataBytes']==manifest['data']['size'],result
            print(json.dumps({'offlineReinstall':True,'gameplayVerified':False,**result}),flush=True)
            ctx.close()
            browser.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
