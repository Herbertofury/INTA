"""Inventory the two pinned Bug Type 1 source archives without duplicating their contents."""

import argparse
from collections import Counter, defaultdict
from contextlib import ExitStack
from hashlib import file_digest, sha256
import json
from pathlib import Path, PurePosixPath
import re
from xml.etree import ElementTree
from zipfile import ZipFile


DEVELOPMENT_COMMIT = 'd58489f4667c14415ad5d01ea0a3ea97c945c940'
DEVELOPMENT_SHA256 = '29de88167e5ebe938ec1b1b84c1d8c544dbf1df3aebd8730de74148bfbd3669e'
RELEASE_SHA256 = '5b0a3feaff6a0ab8379844cf52f6a6dae62c7d2c8d9680ad9ba5c2ccf3e1e78c'
SOURCE_URL = 'https://github.com/MrX13415/beamng-bug-type1'
VEHICLE = 'vehicles/bug/'
ADAPTERS = {
    'lua/controller/bug/odometer.lua': (
        'Original unit conversion, drum angles and carry use shared browser vehicle mileage',
        'scripts/herbie-odometer.mjs and scripts/free-roam-herbie.mjs', 'customer/tests/herbie-trust.test.mjs'),
    'lua/controller/bug/eyelids.lua': (
        'Original bounded lid animation uses the 2005 configuration’s JBeam speed and angle',
        'scripts/free-roam-herbie-lights.mjs', 'scripts/test-herbie-browser.mjs'),
    'lua/controller/bug/radio.lua': (
        'FM controls, presets and spatial audio mapped to browser media APIs. Original FMOD playback, visualizer and station banks remain open',
        'scripts/free-roam-herbie-radio.mjs', 'scripts/test-herbie-browser.mjs'),
    'lua/hrb/hrb.lua': (
        'Clean driving, limit and torque calculations adapted. Damage scoring and other personality states remain open',
        'scripts/herbie-trust.mjs', 'customer/tests/herbie-trust.test.mjs'),
    'lua/hrb/animatronics.lua': (
        'Original excitement timing and suspension events adapted. Anger and other responses remain open',
        'scripts/herbie-excitement.mjs', 'customer/tests/herbie-trust.test.mjs'),
    'lua/hrb/follow.lua': (
        'Call and stay actions use the shared Rapier car. BeamNG pathfinding parity remains open',
        'scripts/free-roam-herbie-follow.mjs', 'scripts/test-herbie-browser.mjs'),
}
TOKEN = re.compile(r'//[^\n]*|/\*[\s\S]*?\*/|"(?:[^"\\]|\\.)*"|[{}\[\]:,]|-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|true|false|null')


def decode_beamng(raw):
    """Parse the mod's JSON dialect, which supports missing commas and comments."""
    text = raw.decode('utf-8-sig').strip()
    tokens = []
    end = 0
    for match in TOKEN.finditer(text):
        if text[end:match.start()].strip():
            raise ValueError(f'Unsupported token at {end}: {text[end:match.start() + 35]}')
        end = match.end()
        value = match.group()
        if value != ',' and not value.startswith(('//','/*')):
            tokens.append(value)
    if text[end:].strip():
        raise ValueError(f'Trailing input at {end}')
    index = 0

    def take():
        nonlocal index
        if index >= len(tokens):
            raise ValueError('Unexpected end of input')
        token = tokens[index]
        index += 1
        return token

    def value():
        token = take()
        if token == '{':
            result = {}
            while index < len(tokens) and tokens[index] != '}':
                key = json.loads(take())
                if not isinstance(key,str) or take() != ':':
                    raise ValueError('Expected a quoted object key and colon')
                result[key] = value()
            if take() != '}':
                raise ValueError('Expected end of object')
            return result
        if token == '[':
            output = []
            while index < len(tokens) and tokens[index] != ']':
                output.append(value())
            if take() != ']':
                raise ValueError('Expected end of array')
            return output
        try:
            return json.loads(token)
        except json.JSONDecodeError:
            if re.fullmatch(r'-?(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?',token):
                return float(token)
            raise

    document = value()
    if index != len(tokens):
        raise ValueError(f'Unexpected token {tokens[index]} after document')
    return document


def normalized(z, is_source):
    files = {}
    for item in z.infolist():
        if item.is_dir():
            continue
        path = PurePosixPath(item.filename)
        if path.is_absolute() or '..' in path.parts or '\\' in item.filename or any(':' in p for p in path.parts):
            raise ValueError(f'Unexpected archive member: {item.filename}')
        parts = path.parts[1:] if is_source else path.parts
        if is_source and parts[0] == 'bug':
            parts = parts[1:]
        if is_source and path.parts[1] != 'bug':
            parts = ('repository', *parts)
        key = '/'.join(parts)
        if key in files:
            raise ValueError(f'Duplicate archive member: {key}')
        files[key] = item
    return files


def detail(path, data):
    name = path.lower()
    if name.endswith('.dae'):
        root = ElementTree.fromstring(data)
        return {'nodes':[x.get('name') or x.get('id') for x in root.findall('.//{*}visual_scene//{*}node')],
                'meshes':[x.get('name') or x.get('id') for x in root.findall('.//{*}geometry')],
                'materials':[x.get('name') or x.get('id') for x in root.findall('.//{*}material')],
                'animationCount':len(root.findall('.//{*}library_animations/{*}animation'))}
    if name.endswith('.pc'):
        value = decode_beamng(data)
        return {'parts':value.get('parts',{}),'paints':value.get('paints',[]),'variables':value.get('vars',{})}
    if name.endswith(('.jbeam','.interaction.json','.materials.json')):
        value = decode_beamng(data)
        if name.endswith('.jbeam'):
            return {'parts':{key:list(part) if isinstance(part,dict) else [] for key,part in value.items()}}
        if name.endswith('.interaction.json'):
            return {'actions':list(value.get('actions',{}))}
        return {'materials':list(value)}
    if name.endswith('.lua'):
        text = data.decode('utf-8-sig')
        return {'lines':len(text.splitlines()),'functions':re.findall(r'(?:local )?function\s+([\w.:]+)',text),
                'imports':sorted(set(re.findall(r'require\s*\(?[\s\'"]+([^\'"\s)]+)',text))),
                'engineAPIs':sorted(set(re.findall(r'\b(obj|v|electrics|powertrain|beamstate|controller|sounds|FMOD|ai|guihooks|hydros)\s*[.:]',text)))}
    return {}


def classify(path):
    if path.startswith('repository/bug-aw/'):
        return 'inapplicable','Alternate AW branding. The original VW build is the target.'
    extension = PurePosixPath(path).suffix.lower()
    categories = {
        '.dae':'Geometry, pivots and materials', '.dds':'Material texture', '.pc':'Vehicle configuration',
        '.jbeam':'Parts, mechanics and physical interactions', '.lua':'Runtime controller',
        '.ogg':'Mod audio', '.png':'Material or reference artwork', '.jpg':'Configuration or reference artwork',
        '.json':'Materials, interactions, localization or metadata',
    }
    return 'not started',categories.get(extension,'Build utility or reference')


def inventory(source, release):
    digests = []
    for path in [source,release]:
        with path.open('rb') as handle:
            digests.append(file_digest(handle,'sha256').hexdigest())
    if digests[0] != DEVELOPMENT_SHA256:
        raise ValueError('The development archive does not match the pinned commit')
    if digests[1] != RELEASE_SHA256:
        raise ValueError('The release does not match the published v28 checksum')
    with ExitStack() as stack:
        archives = [stack.enter_context(ZipFile(path)) for path in [source,release]]
        source_files, release_files = [normalized(z,i == 0) for i,z in enumerate(archives)]
        rows = []
        for path in sorted(source_files.keys() | release_files.keys()):
            data = [z.read(files[path]) if path in files else None for z,files in zip(archives,[source_files,release_files])]
            status, feature = classify(path)
            dependencies = ['BeamNG vehicle APIs'] if path.endswith(('.lua','.jbeam','.interaction.json')) else []
            row = {'path':path,'feature':feature,'status':status,'dependencies':dependencies,'reuse':None,'integration':None,'tests':[],
                   'sourceSha256':sha256(data[0]).hexdigest() if data[0] is not None else None,
                   'releaseSha256':sha256(data[1]).hexdigest() if data[1] is not None else None}
            try:
                row.update(detail(path,data[0] if data[0] is not None else data[1]))
            except (ValueError, ElementTree.ParseError) as error:
                row['observation'] = str(error)
            rows.append(row)
    return {'source':{'url':SOURCE_URL,'commit':DEVELOPMENT_COMMIT,'sha256':digests[0]},
            'release':{'url':f'{SOURCE_URL}/releases/tag/v28','sha256':digests[1]},'files':rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('release',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--conversion',type=Path,action='append',default=[],help='Generated Blender conversion manifest')
    parser.add_argument('--web',type=Path,action='append',default=[],help='Generated browser package manifest')
    args = parser.parse_args()
    data = inventory(args.source,args.release)
    conversions = [json.loads(path.read_text(encoding='utf-8')) for path in args.conversion]
    packages = [json.loads(path.read_text(encoding='utf-8')) for path in args.web]
    models = {manifest['sha256']:manifest for manifest in conversions}
    if any(package['sourceSha256'] not in models for package in packages):
        raise ValueError('The web package and conversion manifests describe different models')
    packages_by_source = {package['sourceSha256']:package for package in packages}
    entries = data['files']
    model_files = defaultdict(set)
    for manifest in conversions:
        for path in manifest['sourceFiles']:
            model_files[path].add(manifest['configuration'])
    audio = {path for package in packages for path in package.get('sourceAudio',{}).values()}
    torque = {package.get('sourceTorque') for package in packages}
    for row in entries:
        path = row['path']
        if path in audio:
            row.update(status='adapted',reuse='Original Ogg bytes copied without transcoding',
                       integration='scripts/free-roam-herbie.mjs and scripts/free-roam-herbie-radio.mjs',
                       tests=['SHA-256 verified against the pinned release'])
        elif path in torque:
            row.update(status='adapted',reuse='Original 14,000 samples per torque curve delivered directly',
                       integration='scripts/herbie-trust.mjs and scripts/free-roam-herbie.mjs',
                       tests=['customer/tests/herbie-trust.test.mjs'])
        elif path.startswith(VEHICLE) and path[len(VEHICLE):] in ADAPTERS:
            reuse, integration, test = ADAPTERS[path[len(VEHICLE):]]
            row.update(status='adapted',reuse=reuse,integration=integration,tests=[test])
        elif path in model_files:
            row.update(status='adapted',reuse='Selected data for the GLB build',
                       configurations=sorted(model_files[path]),
                       integration='scripts/convert-herbie.py',
                       tests=['Pinned release verified and selected parts exported'])
    headers = {key:value for key,value in data.items() if key != 'files'}
    headers['conversions'] = []
    for manifest in conversions:
        conversion = {key:manifest[key] for key in ('configuration','parts','missingMeshes','externalParts','externalTextures')}
        conversion['configurationRepairs'] = manifest.get('configurationRepairs',{})
        conversion['masterSha256'] = manifest['sha256']
        package = packages_by_source.get(manifest['sha256'])
        if package:
            conversion['browserModel'] = {'bytes':package['modelBytes'],'sha256':package['modelSha256'],'files':package['files']}
        headers['conversions'].append(conversion)
    with args.output.open('w',encoding='utf-8',newline='\n') as handle:
        handle.write(json.dumps(headers,ensure_ascii=False)[:-1] + ',\n  "files": [\n')
        handle.write(',\n'.join('    ' + json.dumps(row,ensure_ascii=False,separators=(',',':')) for row in entries))
        handle.write('\n  ]\n}\n')
    print(json.dumps({'rows':len(entries),'source':sum(bool(x['sourceSha256']) for x in entries),
          'release':sum(bool(x['releaseSha256']) for x in entries),
          'differences':dict(Counter('same' if x['sourceSha256']==x['releaseSha256'] else 'different' if x['sourceSha256'] and x['releaseSha256'] else 'source only' if x['sourceSha256'] else 'release only' for x in entries)),
          'parseObservations':[x['path'] for x in entries if 'observation' in x]}))


if __name__ == '__main__':
    main()
