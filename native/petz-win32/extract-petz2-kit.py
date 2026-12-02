"""Extract the supplied three-volume original Catz II Adoption Kit."""

import argparse
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
import sys


def extract(kit, pcrecomp, output):
    sys.path.insert(0, str(pcrecomp / 'tools' / 'assets'))
    import isextract

    paths = [kit / f'disk{number}' / f'data{number}.cab' for number in (1, 2, 3)]
    if not all(path.is_file() for path in paths):
        raise SystemExit('The original Catz II Adoption Kit requires all three cabinet volumes.')

    # The original InstallShield 5 table is embedded in the first volume.
    # These media keep consecutive cabinets in separate disk directories.
    isextract.discover_volumes = lambda _: [isextract.Volume(str(path)) for path in paths]
    archive = isextract.ISCabinet(str(paths[0]), str(paths[0]))
    files = [record for record in archive.files if record.is_compressed and not record.is_invalid]
    if archive.major_version != 5 or len(files) != 23:
        raise SystemExit('Unexpected original Catz II Adoption Kit cabinet listing.')

    handles = {}
    try:
        for record in files:
            components = [*filter(None, record.directory.split('\\')), record.name]
            if any(not part or part in {'.', '..'} or '/' in part or '\\' in part or ':' in part for part in components):
                raise SystemExit('Unexpected path in the original Adoption Kit.')
            destination = output.joinpath(*components)
            destination.parent.mkdir(parents=True, exist_ok=True)
            if record.is_split:
                stream, descriptor = archive._join_split(handles, record)
            else:
                stream = isextract._volume_handle(handles, archive.volume_for(record.index))
                descriptor = record
            # The old file descriptors do not contain the newer MD5 field.
            with redirect_stdout(StringIO()):
                archive._extract_compressed(stream, descriptor, destination)
            if destination.stat().st_size != record.expanded_size:
                raise SystemExit(f'The original file was truncated: {record.name}')
    finally:
        for stream in handles.values():
            stream.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--kit', type=Path, required=True)
    parser.add_argument('--pcrecomp', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    extract(args.kit.resolve(strict=True), args.pcrecomp.resolve(strict=True), args.out.resolve())
