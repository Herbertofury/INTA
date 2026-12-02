"""Serve a qualified Petz II startup build and original resources on loopback."""

import argparse
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from urllib.parse import unquote, urlsplit


EXE_DIGEST = '152bacbe3151bae162d827beb34fd95f235d586d3929b8bac27360ef18461b15'
DOGZ_INSTALLER_BANKS = {
    'dir_0': ('Intro Retail.dll', 'Petz II Fullscreen.dll', 'Petz II Rez.dll', 'Petz II RezX.dll',
              'Petz II Snd.dll', 'Petz II SndX.dll'),
    'dir_10': ('Dogz II Rez.dll', 'Dogz II RezX.dll', 'Dogz II Snd.dll', 'Dogz II SndX.dll',
               'dogzsplash.txt', 'petzsplash.txt'),
}
DOGZ_INSTALLER_FOLDERS = {'Dogz': 'dir_12', 'Toyz': 'dir_13', 'Wallpaper': 'dir_11'}
CATZ_KIT_BANKS = ('Intro Adopt.dll', 'Petz II Fullscreen.dll', 'Petz II Rez.dll', 'Petz II Snd.dll')
SITE = Path(__file__).resolve().parents[2] / 'customer'


def compiled_content(stage):
    evidence = stage / 'lift-evidence.json'
    if not evidence.is_file():
        return {}
    build = json.loads(evidence.read_text(encoding='utf-8'))
    modules = build.get('content', [])
    if not modules:
        return {}
    if hashlib.sha256((stage / 'hle-browser.wasm').read_bytes()).hexdigest() != build['linked_wasm_sha256']:
        raise SystemExit('The native content does not match the linked Petz II WebAssembly.')
    sources = {}
    for module in modules:
        asset = (stage / module['file']).resolve(strict=True)
        if not asset.is_relative_to(stage) or hashlib.sha256(asset.read_bytes()).hexdigest() != module['mapped_sha256']:
            raise SystemExit(f'Invalid rebased original content: {module["name"]}')
        sources[module['path']] = asset
    return sources


def resource_files(stage, resource=None, fonts=None, dogz_installer=None, catz_kit=None):
    if catz_kit is not None:
        resources = {f'/Resource/{name}': catz_kit / name for name in CATZ_KIT_BANKS}
        resources['/MMouse.VxD'] = catz_kit / 'MMouse.VxD'
        resources.update({f'/Resource/{name}': catz_kit / 'Resource' / name for name in
                          ('Catz II Rez.dll', 'Catz II Snd.dll', 'catzsplash.txt', 'petzsplash.txt')})
        if any(not source.is_file() for source in resources.values()):
            raise SystemExit('The original Catz II Adoption Kit resource banks are incomplete.')
        resource = catz_kit / 'Resource'
    elif dogz_installer is None:
        resources = {
            f'/Resource/{path.name}': path for path in resource.iterdir()
            if path.is_file() and path.suffix.lower() in {'.dll', '.txt', '.bmp'}
        }
    else:
        resources = {}
        for cabinet, filenames in DOGZ_INSTALLER_BANKS.items():
            for name in filenames:
                original = dogz_installer / cabinet / name
                if not original.is_file():
                    raise SystemExit(f'Missing original Dogz II installer resource: {cabinet}/{name}')
                resources[f'/Resource/{name}'] = original
    native = compiled_content(stage)
    if catz_kit is not None:
        native = {name: path for name, path in native.items()
                  if name == '/Msvcirt.dll' or (catz_kit / name.lstrip('/')).is_file()}
    directories = {'Wallpaper': '.bmp'}
    if not native:
        directories.update(Catz='.cat', Dogz='.dog', Toyz='.toy')
    for directory, extension in directories.items():
        if dogz_installer is not None:
            cabinet = DOGZ_INSTALLER_FOLDERS.get(directory)
            if cabinet is None:
                continue
            folder = dogz_installer / cabinet
        else:
            folder = resource / directory
        if folder.is_dir():
            resources.update({
                f'/Resource/{directory}/{path.name}': path for path in folder.iterdir()
                if path.is_file() and path.suffix.lower() == extension
            })
    resources.update(native)
    if fonts is not None:
        for name in ('micross.ttf', 'times.ttf'):
            file = fonts / name
            if not file.is_file():
                raise SystemExit(f'Missing optional local typeface: {file}')
            resources[f'/Fonts/{name}'] = file
    return resources


def serve(stage, executable, resource, port, fonts=None, dogz_installer=None, catz_kit=None):
    if hashlib.sha256(executable.read_bytes()).hexdigest() != EXE_DIGEST:
        raise SystemExit('Expected the SHA-qualified original Petz II executable.')
    resources = resource_files(stage, resource, fonts, dogz_installer, catz_kit)
    routes = {
        '/': stage / 'probe.html',
        '/petz-native-popup.mjs': SITE / 'petz-native-popup.mjs',
        '/petz-native-popup.css': SITE / 'petz-native-popup.css',
        '/petz2-profile.mjs': SITE / 'petz2-profile.mjs',
        '/hle-browser.js': stage / 'hle-browser.js',
        '/hle-browser.wasm': stage / 'hle-browser.wasm',
        '/original-petz-ii.exe': executable,
        **resources,
    }

    class ProbeHandler(SimpleHTTPRequestHandler):
        def end_headers(self):
            self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
            self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
            self.send_header('Cache-Control', 'no-store')
            super().end_headers()

        def do_GET(self):
            url = unquote(urlsplit(self.path).path)
            if url == '/manifest.json':
                payload = json.dumps(sorted(resources)).encode('utf-8')
                content_type = 'application/json'
            else:
                file = routes.get(url)
                if file is None or not file.is_file():
                    self.send_error(404)
                    return
                payload = file.read_bytes()
                content_type = 'application/javascript' if file.suffix in {'.js', '.mjs'} else self.guess_type(str(file))
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

    with ThreadingHTTPServer(('127.0.0.1', port), ProbeHandler) as server:
        print(f'Petz II startup probe at http://localhost:{port}/', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stage', type=Path, required=True)
    parser.add_argument('--executable', type=Path, required=True)
    resources = parser.add_mutually_exclusive_group(required=True)
    resources.add_argument('--resource', type=Path, help='original installed Petz II Resource directory')
    resources.add_argument('--dogz-installer', type=Path, help='extracted original Dogz II retail installer directory')
    resources.add_argument('--catz-kit', type=Path, help='extracted original Catz II Adoption Kit directory')
    parser.add_argument('--port', type=int, default=4281)
    parser.add_argument('--fonts', type=Path, help='optional local Windows fonts directory')
    options = parser.parse_args()
    serve(options.stage.resolve(), options.executable, options.resource, options.port, options.fonts,
          options.dogz_installer, options.catz_kit)
