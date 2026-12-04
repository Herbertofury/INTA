"""Optimize a converted original Herbie and verify the audio shipped with it."""

import argparse
from hashlib import file_digest
import json
from pathlib import Path
import re
import runpy
import subprocess
from zipfile import ZipFile


metadata = runpy.run_path(str(Path(__file__).with_name('inspect-herbie-source.py')))
audio_files = {
    'radio-snow.ogg': 'vehicles/bug/components/sounds/radio/radio-snow.ogg',
    'horn.ogg': 'vehicles/bug/components/sounds/horn/hrb/horn.ogg',
    'wipers.ogg': 'vehicles/bug/components/sounds/common/windshild-wipers.ogg',
    'glovebox-open.ogg': 'vehicles/bug/components/sounds/common/glovebox-open.ogg',
    'glovebox-close.ogg': 'vehicles/bug/components/sounds/common/glovebox-close.ogg',
    'window-down.ogg': 'vehicles/bug/components/sounds/common/window-roll-down.ogg',
    'window-up.ogg': 'vehicles/bug/components/sounds/common/window-roll-up.ogg',
    'fuel-cap-open.ogg': 'vehicles/bug/components/sounds/common/gascap-open.ogg',
    'fuel-cap-close.ogg': 'vehicles/bug/components/sounds/common/gascap-close.ogg',
    'requesting.ogg': 'vehicles/bug/components/sounds/horn/hrb/requesting1.ogg',
    'requesting-2.ogg': 'vehicles/bug/components/sounds/horn/hrb/requesting2.ogg',
    'ragtop.ogg': 'vehicles/bug/components/sounds/common/ragtop-move.ogg',
}
torque_path = 'vehicles/bug/lua/hrb/data/dynamic_torque_graph.csv'


def sha256(path):
    with path.open('rb') as stream:
        return file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('gltfpack', type=Path)
    parser.add_argument('release', type=Path)
    parser.add_argument('runtime', type=Path)
    parser.add_argument('--reuse-model', action='store_true', help='Reuse the previously verified optimized GLB for the same master')
    args = parser.parse_args()
    if sha256(args.release) != metadata['RELEASE_SHA256']:
        raise ValueError('The release does not match the published VW Type 1 v28 checksum')
    manifest = json.loads((args.runtime / 'manifest.json').read_text(encoding='utf-8'))
    configuration = manifest['configuration']
    if not re.fullmatch(r'bug_[a-z0-9_]+',configuration):
        raise ValueError('Invalid original vehicle configuration')
    source = args.runtime / f'{configuration}.glb'
    if manifest['model'] != source.name or sha256(source) != manifest['sha256']:
        raise ValueError('The master conversion does not match its manifest')
    target = args.runtime / f'{configuration}-web.glb'
    if args.reuse_model:
        previous = json.loads((args.runtime / 'web-manifest.json').read_text(encoding='utf-8'))
        if previous['sourceSha256'] != manifest['sha256'] or sha256(target) != previous['modelSha256']:
            raise ValueError('The optimized model could not be reused for the current master')
    else:
        subprocess.run([str(args.gltfpack.resolve()), '-i', str(source), '-o', str(target), '-cc', '-ce', 'ext',
                        '-kn', '-km', '-tc', 'color', '-tu', 'normal,attrib', '-tq', '10', '-vp', '16', '-vpf', '-vtf',
                        '-vn', '12', '-tj', '8', '-v'], check=True)
    shared = configuration == 'bug_hrb_1969'
    if shared:
        with ZipFile(args.release) as archive:
            for name, path in audio_files.items():
                (args.runtime / name).write_bytes(archive.read(path))
            (args.runtime / 'dynamic_torque_graph.csv').write_bytes(archive.read(torque_path))
    parts = []
    with target.open('rb') as stream:
        for index, data in enumerate(iter(lambda: stream.read(16 * 1024**2), b'')):
            name = f'{configuration}-web.part{index:02d}.bin'
            (args.runtime / name).write_bytes(data)
            parts.append(name)
    result = {
        'sourceSha256': manifest['sha256'],
        'sourceAudio': audio_files if shared else {},
        'modelParts': parts,
        'modelBytes': target.stat().st_size,
        'modelSha256': sha256(target),
        'sourceTorque': torque_path if shared else None,
        'files': {name: sha256(args.runtime / name) for name in parts},
    }
    if shared:
        result['files'].update({name: sha256(args.runtime / name) for name in (*audio_files, 'dynamic_torque_graph.csv')})
    (args.runtime / 'web-manifest.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
