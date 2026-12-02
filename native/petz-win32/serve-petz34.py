"""Serve the qualified Petz 3/4 startup module and stock assets on loopback."""

import argparse
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from urllib.parse import unquote, urlsplit


def serve(stage, executable, port, fonts=None):
    customer = Path(__file__).resolve().parents[2] / 'customer'
    evidence = json.loads((stage / 'lift-evidence.json').read_text(encoding='utf-8'))
    if hashlib.sha256(executable.read_bytes()).hexdigest() != evidence['executable_sha256']:
        raise SystemExit('The executable does not match the qualified translation.')
    split_resource = executable.with_name('Resource')
    resource = split_resource.resolve(strict=True) if split_resource.is_dir() else executable.parent
    edition = executable.stem[-1]
    stock_files = {f'{name} {edition} {suffix}.dll'.casefold() for name in ('Petz', 'Dogz', 'Catz')
                   for suffix in ('Rez', 'Snd')}
    stock_files.update({'intro retail.dll', 'petzsplash.txt', 'catzsplash.txt', 'dogzsplash.txt'})
    assets = {'/' + executable.name: executable}
    if fonts is not None:
        for name in ('micross.ttf', 'times.ttf'):
            font = fonts / name
            if not font.is_file():
                raise SystemExit(f'The supplied font directory lacks {name}.')
            assets[f'/Fonts/{name}'] = font

    for path in resource.iterdir():
        if path.is_file() and not path.is_symlink() and path.name.casefold() in stock_files:
            assets[f'/Resource/{path.name}'] = path

    stock_groups = {'Area': '.env', 'Catz': '.cat', 'Dogz': '.dog', 'Toyz': '.toy',
                    'Clothes': '.clo', 'Songz': '.wav', 'Wallpaper': '.bmp'}
    for directory, extension in stock_groups.items():
        folder = resource / directory
        if folder.is_dir() and not folder.is_symlink():
            for path in folder.iterdir():
                if path.is_file() and not path.is_symlink() and path.suffix.lower() == extension:
                    assets[f'/Resource/{directory}/{path.name}'] = path

    build = json.loads((stage / 'startup-evidence.json').read_text(encoding='utf-8'))
    if (build['executable_sha256'] != evidence['executable_sha256'] or
            hashlib.sha256((stage / 'petz34-browser.wasm').read_bytes()).hexdigest() != build['linked_wasm_sha256']):
        raise SystemExit('The linked startup build does not match its qualification evidence.')
    runtime_names = {'/Msvcirt.dll': 'MSVCIRT.DLL'}
    if edition == '4':
        runtime_names['/verbassert.dll'] = 'verbassert.dll'
        runtime_names['/smapi.dll'] = 'smapi.dll'
    for item in build['content']:
        original = assets.get(item['path'])
        if original is None and item['path'] in runtime_names:
            original = executable.with_name(runtime_names[item['path']])
        if original is None:
            raise SystemExit(f'The original content file is missing: {item["path"]}')
        payload = (stage / item['file']).resolve(strict=True)
        if (hashlib.sha256(original.read_bytes()).hexdigest() != item['source_sha256'] or
                not payload.is_relative_to(stage) or
                hashlib.sha256(payload.read_bytes()).hexdigest() != item['rebased_sha256']):
            raise SystemExit(f'The translated file does not match its original: {original.name}')
        assets[item['path']] = payload

    routes = {
        '/': Path(__file__).with_name('petz34-probe.html'),
        '/petz2-profile.mjs': customer / 'petz2-profile.mjs',
        '/petz-native-popup.mjs': customer / 'petz-native-popup.mjs',
        '/petz-native-popup.css': customer / 'petz-native-popup.css',
        '/petz34-browser.js': stage / 'petz34-browser.js',
        '/petz34-browser.wasm': stage / 'petz34-browser.wasm',
        **assets,
    }
    profiles = {'3': 'petz3', '4': 'catz4'}
    profile = profiles.get(edition) if build['content'] else None
    manifest = json.dumps({'title': executable.stem, 'profile': profile, 'files': sorted(assets)}).encode('utf-8')

    class ProbeHandler(SimpleHTTPRequestHandler):
        def log_request(self, code='-', size='-'):
            if str(code) != '200':
                super().log_request(code, size)

        def end_headers(self):
            self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
            self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
            self.send_header('Cache-Control', 'no-store')
            super().end_headers()

        def do_GET(self):
            url = unquote(urlsplit(self.path).path)
            if url == '/manifest.json':
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(manifest)))
                self.end_headers()
                self.wfile.write(manifest)
                return

            path = routes.get(url)
            if path is None or not path.is_file():
                self.send_error(404)
                return
            with path.open('rb') as asset:
                self.send_response(200)
                content_type = 'application/javascript' if path.suffix == '.mjs' else self.guess_type(str(path))
                self.send_header('Content-Type', content_type)
                self.send_header('Content-Length', str(path.stat().st_size))
                self.end_headers()
                shutil.copyfileobj(asset, self.wfile)

    with ThreadingHTTPServer(('127.0.0.1', port), ProbeHandler) as server:
        print(f'{executable.stem} startup probe on port {server.server_port}', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stage', required=True, type=Path)
    parser.add_argument('--executable', required=True, type=Path)
    parser.add_argument('--port', type=int, default=4283)
    parser.add_argument('--fonts', type=Path, help='optional local Windows fonts directory')
    args = parser.parse_args()
    serve(args.stage.resolve(strict=True), args.executable.resolve(strict=True), args.port,
          args.fonts.resolve(strict=True) if args.fonts is not None else None)
