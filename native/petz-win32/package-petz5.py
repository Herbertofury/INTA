"""Package the stock Petz 5 AOT build without putting installer media into Git."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile


CHUNK_BYTES = 8 * 1024 * 1024
EXECUTABLE_SHA256 = '908052f1321f70533e1369c748c92462da24089af6b1fd97939a2b2caa6872ab'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_atomic(path, data):
    with NamedTemporaryFile(dir=path.parent, suffix='.partial', delete=False) as pending:
        temporary = Path(pending.name)
        try:
            pending.write(data)
            pending.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def write_asset(output, data, extension):
    sha256 = digest(data)
    name = f'{sha256}{extension}'
    path = output / name
    if path.exists():
        if path.stat().st_size != len(data) or digest(path.read_bytes()) != sha256:
            raise SystemExit(f'Modified content-addressed asset: {name}')
    else:
        write_atomic(path, data)
    return {'file': name, 'size': len(data), 'sha256': sha256}


def package_stream(output, inputs):
    chunks = []
    work = bytearray()

    def finish_chunk():
        stored = gzip.compress(work, compresslevel=6, mtime=0)
        chunks.append({**write_asset(output, stored, '.gz'), 'decodedSize': len(work)})
        work.clear()

    for source in inputs:
        with source.open('rb') as stream:
            while data := stream.read(CHUNK_BYTES - len(work)):
                work.extend(data)
                if len(work) == CHUNK_BYTES:
                    finish_chunk()
    if work:
        finish_chunk()
    return chunks


def media_paths(index, executable):
    files = []
    names = set()
    sources = {}
    offset = 0
    records = [*index['files'], {'path': 'Petz 5.exe', 'source': str(executable), 'size': executable.stat().st_size}]
    for entry in sorted(records, key=lambda item: item['path'].casefold()):
        name = entry['path']
        key = name.casefold()
        if (key in names or len(name) > 260 or '\\' in name or ':' in name or any(ord(c) < 32 for c in name)
                or any(part in ('', '.', '..') for part in name.split('/'))):
            raise SystemExit(f'Unexpected original install path: {name}')
        names.add(key)
        source = Path(entry['source']).resolve(strict=True)
        size = source.stat().st_size
        if size != entry['size'] or not source.is_file():
            raise SystemExit(f'Original installer entry changed: {name}')
        with source.open('rb') as stream:
            sha256 = hashlib.file_digest(stream, 'sha256').hexdigest()
        if name == 'Petz 5.exe' and sha256 != EXECUTABLE_SHA256:
            raise SystemExit('The original executable does not match the qualified Petz 5 edition.')
        if sha256 not in sources:
            sources[sha256] = (offset, source)
            offset += size
        files.append({'path': name, 'offset': sources[sha256][0], 'size': size, 'sha256': sha256})
    return files, (source for _, source in sources.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', type=Path, required=True)
    parser.add_argument('--installer-map', type=Path, required=True)
    parser.add_argument('--executable', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--release', type=int, default=1)
    args = parser.parse_args()
    if args.release < 1:
        parser.error('--release must be a positive integer')
    build = args.build.resolve(strict=True)
    output = args.out.resolve()
    output.mkdir(exist_ok=True)
    engine = build / 'Catz5Recomp.wasm'
    with engine.open('rb') as stream:
        if stream.read(4) != b'\0asm':
            raise SystemExit('The Petz 5 build does not contain a WebAssembly module.')
    index = json.loads(args.installer_map.read_text(encoding='utf-8'))
    files, sources = media_paths(index, args.executable)
    manifest = {
        'product': 'petz-5',
        'formatVersion': 1,
        'loader': write_asset(output, (build / 'Catz5Recomp.js').read_bytes(), '.js'),
        'data': write_asset(output, (build / 'Catz5Recomp.data').read_bytes(), '.data'),
        'engine': package_stream(output, [engine]),
        'media': package_stream(output, sources),
        'files': files,
    }
    manifest_name = 'petz5-release.json' if args.release == 1 else f'petz5-release-v{args.release}.json'
    write_atomic(output / manifest_name, (json.dumps(manifest, separators=(',', ':')) + '\n').encode('utf-8'))
    stored = sum(item['size'] for role in ('engine', 'media') for item in manifest[role])
    print(f"Packaged {len(files)} original paths and {len(manifest['engine']) + len(manifest['media'])} chunks ({stored:,} bytes).")


if __name__ == '__main__':
    main()
