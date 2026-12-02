"""Serve a qualified Petz II startup build and original resources on loopback."""

import argparse
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from urllib.parse import unquote, urlsplit


EXE_DIGEST = '152bacbe3151bae162d827beb34fd95f235d586d3929b8bac27360ef18461b15'


def serve(stage, executable, resource, port):
    if hashlib.sha256(executable.read_bytes()).hexdigest() != EXE_DIGEST:
        raise SystemExit('Expected the SHA-qualified original Petz II executable.')

    routes = {
        '/': stage / 'probe.html',
        '/hle-browser.js': stage / 'hle-browser.js',
        '/hle-browser.wasm': stage / 'hle-browser.wasm',
        '/original-petz-ii.exe': executable,
    }
    resources = {
        f'/Resource/{path.name}': path for path in resource.iterdir()
        if path.is_file() and path.suffix.lower() in {'.dll', '.txt', '.bmp'}
    }
    for directory, extension in {'Wallpaper': '.bmp', 'Catz': '.cat', 'Dogz': '.dog', 'Toyz': '.toy'}.items():
        folder = resource / directory
        if folder.is_dir():
            resources.update({
                f'/Resource/{directory}/{path.name}': path for path in folder.iterdir()
                if path.is_file() and path.suffix.lower() == extension
            })
    routes.update(resources)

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
                content_type = 'application/javascript' if file.suffix == '.js' else self.guess_type(str(file))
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
    parser.add_argument('--resource', type=Path, required=True)
    parser.add_argument('--port', type=int, default=4281)
    options = parser.parse_args()
    serve(options.stage, options.executable, options.resource, options.port)
