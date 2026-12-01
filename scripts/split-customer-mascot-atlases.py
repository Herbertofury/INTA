"""Split original oversized sprite atlases on cell boundaries, without rescaling."""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / 'customer' / 'assets' / 'mascots'
LIMIT = 2048
for name in ('dot', 'saeko'):
    folder = ROOT / name
    data = json.loads((folder / 'agent.json').read_text())
    width, height = data['framesize']
    cells = [cell for animation in data['animations'].values() for frame in animation['frames'] for cell in frame.get('images', [])]
    with Image.open(folder / 'map.png') as atlas:
        assert atlas.width <= LIMIT and atlas.width % width == 0 and atlas.height % height == 0
        step = LIMIT // height * height
        entries = []
        for top in range(0, atlas.height, step):
            bottom = min(top + step, atlas.height)
            filename = f'map-strip-{len(entries)}.png'
            piece = atlas.crop((0, top, atlas.width, bottom))
            piece.save(folder / filename, optimize=True)
            entries.append({'top': top, 'bottom': bottom, 'file': filename})
        for left, top in set(map(tuple, cells)):
            entry = next(x for x in entries if x['top'] <= top < x['bottom'])
            assert 0 <= left and left + width <= atlas.width and top + height <= entry['bottom']
        (folder / 'map-strips.json').write_text(json.dumps(entries, separators=(',', ':')) + '\n')
