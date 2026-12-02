"""Prepare the original Catz II Adoption Kit for the INTA customer website."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import re
import runpy
import struct


def package(stage, kit, output):
    source_dir = Path(__file__).parent
    server = runpy.run_path(str(source_dir / 'serve-petz2.py'))
    packaging = runpy.run_path(str(source_dir / 'package-petz5.py'))
    write_asset = packaging['write_asset']
    executable = (kit / 'Petz II.exe').read_bytes()
    if hashlib.sha256(executable).hexdigest() != server['EXE_DIGEST']:
        raise SystemExit('Expected the SHA-qualified original Petz II executable.')
    resources = server['resource_files'](stage, catz_kit=kit)
    if sum(name.startswith('/Resource/Catz/') for name in resources) != 5 or sum(
            name.startswith('/Resource/Toyz/') for name in resources) != 3 or '/Msvcirt.dll' not in resources:
        raise SystemExit('Expected all translated original Catz II Adoption Kit breeds, toys and runtime.')

    files = {'/Petz II.exe': executable, **{name: path.read_bytes() for name, path in resources.items()}}
    index = json.dumps([{'path': name, 'size': len(contents)} for name, contents in files.items()],
                       separators=(',', ':')).encode()
    media = b'INTAP2K1' + struct.pack('>I', len(index)) + index + b''.join(files.values())
    wasm = (stage / 'hle-browser.wasm').read_bytes()
    if wasm[:4] != b'\0asm':
        raise SystemExit('The linked Petz II WebAssembly is missing.')
    loader = (stage / 'hle-browser.js').read_text(encoding='utf-8')
    worker = 'new Worker(new URL("hle-browser.js", import.meta.url),'
    if loader.count(worker) != 1:
        raise SystemExit('The pinned Emscripten pthread loader has changed.')
    loader = loader.replace(worker, 'new Worker(import.meta.url,')
    worklet = re.search(r'var code = ("class R extends AudioWorkletProcessor .*?registerProcessor.*?");\s+var url = '
                        r'URL\.createObjectURL\(new Blob\(\[ code \], \{\s*type: "text/javascript"\s*\}\)\);', loader, re.S)
    if worklet is None:
        raise SystemExit('The pinned DirectSound AudioWorklet loader has changed.')
    worklet_source = ''.join(json.loads(part) for part in re.findall(r'"(?:\\.|[^"\\])*"', worklet[1]))
    loader = loader[:worklet.start()] + 'var url = Module.petz2AudioWorkletUrl;' + loader[worklet.end():]
    resume = 'document.addEventListener("click", resume);\n    document.addEventListener("keydown", resume);'
    if loader.count(resume) != 1:
        raise SystemExit('The pinned DirectSound resume callbacks have changed.')
    loader = loader.replace(resume, resume + '''
    Module.petz2CloseAudio = () => {
      document.removeEventListener("click", resume);
      document.removeEventListener("keydown", resume);
      return ctx.close();
    };''')

    output.mkdir(exist_ok=True)
    manifest = {
        'product': 'catz-ii-adoption-kit',
        'formatVersion': 1,
        'loader': write_asset(output, loader.encode(), '.js'),
        'audio': write_asset(output, worklet_source.encode(), '.js'),
        'engine': {**write_asset(output, gzip.compress(wasm, mtime=0), '.wasm.gz'), 'decodedSize': len(wasm)},
        'media': {**write_asset(output, gzip.compress(media, mtime=0), '.pack.gz'), 'decodedSize': len(media)},
    }
    packaging['write_atomic'](output / 'petz2-kit-release.json', (json.dumps(manifest, indent=2) + '\n').encode())
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stage', type=Path, required=True)
    parser.add_argument('--kit', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    manifest = package(args.stage.resolve(strict=True), args.kit.resolve(strict=True), args.out.resolve())
    print(f"Packaged {sum(manifest[role]['size'] for role in ('loader', 'audio', 'engine', 'media')):,} bytes of original content and engine.")
