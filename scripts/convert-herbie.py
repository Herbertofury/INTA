"""Build a vehicle GLB from the pinned VW Type 1 v28 release in Blender 4.3."""

from collections import defaultdict
import argparse
from hashlib import file_digest
import json
from math import radians
from pathlib import Path
import re
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import bpy
from mathutils import Euler
import numpy as np


source = runpy.run_path(str(Path(__file__).with_name('inspect-herbie-source.py')))
decode = source['decode_beamng']
CONFIGURATION = 'bug_hrb_1969'


class Conversion:
    def __init__(self, archive, scratch, configuration):
        self.archive = archive
        self.scratch = scratch
        self.configuration = configuration
        self.files = source['normalized'](archive, False)
        self.file_names = {path.casefold(): path for path in self.files}
        self.inputs = set()
        self.images = {}
        self.missing_images = set()
        self.materials = {}
        self.parts = {}
        self.part_paths = {}
        self.glow_maps = {}
        self.textures = {}
        self.material_cache = {}

        for path in sorted(self.files):
            if not path.startswith('vehicles/bug/'):
                continue
            if path.endswith('.materials.json'):
                for name, value in self.read(path).items():
                    self.materials[value.get('mapTo', name)] = value
                    self.materials.setdefault(name, value)
            elif path.endswith('.jbeam'):
                for name, part in self.read(path).items():
                    self.parts[name] = part
                    self.part_paths[name] = path
        self.config_path = f'vehicles/bug/{configuration}.pc'
        if self.config_path not in self.files:
            raise ValueError(f'The pinned release does not contain {configuration}')
        self.config = self.read(self.config_path)
        info_path = f'vehicles/bug/info_{configuration}.json'
        self.config_info = self.read(info_path)
        self.inputs.add(info_path)
        self.selected = dict(self.config['parts'])
        self.configuration_repairs = {}
        # The 2005 preset kept pre-v27 slot IDs through v28. The released
        # JBeam definitions provide the same Goodyear tires and separate lids.
        if configuration == 'bug_hrb_2005':
            for side in ('L', 'R'):
                slot = f'bug_headlight_{side}'
                if self.selected.get(slot) == f'{slot}_animated' and self.selected[slot] not in self.parts:
                    self.configuration_repairs[slot] = {'from': self.selected[slot], 'to': slot}
                    self.selected[slot] = slot
                    self.selected[f'bug_headlight_addition_{side}'] = f'bug_headlight_lid_{side}_animated'
            for axle in ('F', 'R'):
                slot = f'tire_{axle}_15x4'
                stale = f'bug_tire_goodyear_15x4_{axle}'
                current = f'bug_tire_gy_15x4_{axle}'
                if self.selected.get(slot) == stale and stale not in self.parts and current in self.parts:
                    self.configuration_repairs[slot] = {'from': stale, 'to': current}
                    self.selected[slot] = current
        self.resolve_default_slots('bug', set())
        for name in ['bug', *self.selected.values()]:
            self.glow_maps.update(self.parts.get(name, {}).get('glowMap', {}))
        self.paint = self.config.get('paints') or self.default_paint()
        self.skin = self.parts.get(self.selected.get('paint_design'), {}).get('globalSkin')

    def default_paint(self):
        metadata = f'vehicles/bug/info_{self.configuration}.json'
        model = 'vehicles/bug/info.json'
        self.inputs.update([metadata,model])
        info = self.read(metadata)
        library = {}
        presets = {}
        for path in self.files:
            if path.startswith('vehicles/common/paintLibraries/') and path.endswith('.paintLibrary.json'):
                data = self.read(path)
                library.update(data['paints'])
                presets.update(data.get('multiPaintSetups', {}))
                self.inputs.add(path)
        setting = info.get('defaultMultiPaintSetup')
        if isinstance(setting,str):
            setting = presets[setting]
        if setting:
            return [library[setting[key]] for key in ('paint1','paint2','paint3') if key in setting]
        name = info.get('defaultPaintName1') or self.read(model)['defaultPaintName1']
        return [next(paint for paint in library.values() if paint['name'] == name)]

    def resolve_default_slots(self, name, visited):
        if not name or name in visited:
            return
        visited.add(name)
        part = self.parts.get(name, {})
        for section in ('slots', 'slots2'):
            rows = part.get(section, [])
            if not rows:
                continue
            default = rows[0].index('default')
            for row in rows[1:]:
                if isinstance(row, list):
                    selected = self.selected.setdefault(row[0], row[default])
                    self.resolve_default_slots(selected, visited)

    def read(self, path):
        return decode(self.archive.read(self.files[path]))

    def extract(self, path):
        target = self.scratch / path
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(self.archive.read(self.files[path]))
        self.inputs.add(path)
        return target

    def image(self, path, color=True):
        if not path:
            return None
        path = path.lstrip('/')
        packaged = Path(path).with_suffix('.dds').as_posix()
        original = self.file_names.get(path.casefold()) or self.file_names.get(packaged.casefold())
        if original is None:
            self.missing_images.add(path)
            return None
        path = original
        key = (path, color)
        if key not in self.images:
            image = bpy.data.images.load(str(self.extract(path)), check_existing=False)
            if not color:
                image.colorspace_settings.name = 'Non-Color'
            self.images[key] = image
        return self.images[key]

    def tex_node(self, nodes, links, image, uv):
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = image
        if uv:
            mapping = nodes.new('ShaderNodeUVMap')
            mapping.uv_map = uv
            links.new(mapping.outputs['UV'], texture.inputs['Vector'])
        return texture

    def livery(self, stage, base):
        key = (stage['baseColorMap'], tuple(base))
        if key not in self.textures:
            artwork = self.image(stage['baseColorMap'])
            mask = self.image(stage['opacityMap'], False)
            if artwork is None or mask is None:
                raise ValueError(f'Original livery inputs are missing: {stage}')
            width, height = artwork.size
            mask_width, mask_height = mask.size
            pixels = np.empty(width * height * 4, dtype=np.float32)
            alpha = np.empty(mask_width * mask_height * 4, dtype=np.float32)
            artwork.pixels.foreach_get(pixels)
            mask.pixels.foreach_get(alpha)
            pixels = pixels.reshape(-1, 4)
            alpha = alpha.reshape(mask_height, mask_width, 4)[:, :, 0]
            # Sample the native mask at the original artwork's pixel centers.
            rows = (np.arange(height) + 0.5) * mask_height / height - 0.5
            columns = (np.arange(width) + 0.5) * mask_width / width - 0.5
            horizontal = np.array([np.interp(columns, np.arange(mask_width), row) for row in alpha])
            weight = np.array([np.interp(rows, np.arange(mask_height), col) for col in horizontal.T]).T.reshape(-1, 1)
            pixels[:, :3] = pixels[:, :3] * weight + np.array(base[:3]) * (1 - weight)
            pixels[:, 3] = 1
            # Blender stores byte-image color values in the image's declared encoding.
            result = bpy.data.images.new(f'{self.configuration} original livery', width, height, alpha=False)
            result.pixels.foreach_set(pixels.reshape(-1))
            result.pack()
            self.textures[key] = result
        return self.textures[key]

    def skin_material(self, name):
        if name in ('bug_body_paint', 'bug_body_interiorpaint'):
            return self.materials.get(f'{name}.skin.{self.skin}', self.materials.get(name, {}))
        slot_by_material = {
            'bug_interior1': 'skin_interior1', 'bug_interior2': 'skin_interior2',
            'bug_interior3': 'skin_interior3', 'bug_interior4': 'skin_interior4',
            'bug_interior4b': 'skin_interior4b', 'bug_interior_theme': 'skin_interior_theme',
            'bug_floor_carpet': 'skin_floor_carpet', 'bug_ragtop': 'skin_ragtop',
            'bug_console': 'skin_console', 'bug_steer': 'skin_steer',
            'bug_speedometer': 'skin_speedometer', 'bug_rollcage': 'skin_rollcage',
        }
        speedometer = self.parts.get(self.selected.get('skin_speedometer'), {}).get('skinName')
        if name in ('bug_speedometer', 'bug_speedometer_light') and speedometer:
            return self.materials[f'{name}.skin_speedometer.{speedometer}']
        skin = self.parts.get(self.selected.get(slot_by_material.get(name), ''), {}).get('skinName')
        return self.materials.get(f'{name}.skin.{skin}', self.materials.get(name, {}))

    def material(self, name, uv_names):
        key = (name, uv_names)
        if key in self.material_cache:
            return self.material_cache[key]
        glow = self.glow_maps.get(name, {})
        definition = self.skin_material(glow.get('off',name))
        stages = [stage for stage in definition.get('Stages', []) if stage]
        main = stages[0] if stages else {}
        color_layers = [stage for stage in stages if stage.get('baseColorMap')
                        and not any(channel in stage['baseColorMap'] for channel in ('.data.', '.normal.'))
                        and not stage['baseColorMap'].endswith('/default_b.color.png')]
        layer = color_layers[-1] if color_layers else None
        paint_index = 1 if 'paint2' in name else 0
        paint = self.paint[min(paint_index,len(self.paint)-1)]
        base = main.get('baseColorFactor', (0.48, 0.48, 0.48, 1))
        if 'paint' in name or name in ('bug_body_paint', 'bug_body_interiorpaint'):
            base = paint['baseColor']
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.use_backface_culling = not definition.get('doubleSided', False)
        nodes, links = m.node_tree.nodes, m.node_tree.links
        shader = nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = (*base[:3], 1)
        shader.inputs['Metallic'].default_value = paint['metallic'] if 'paint' in name else main.get('metallicFactor', 0)
        shader.inputs['Roughness'].default_value = main.get('roughnessFactor', paint['roughness'] if 'paint' in name else 0.62)
        shader.inputs['Coat Weight'].default_value = 0.38 if 'body_paint' in name else 0
        shader.inputs['Coat Roughness'].default_value = 0.23
        if 'window_glass' in name or name == 'bug_interior_glass':
            shader.inputs['Base Color'].default_value = (0.37, 0.5, 0.58, 1)
            shader.inputs['Alpha'].default_value = 0.08 if name == 'bug_interior_glass' else 0.11 if name.endswith('_int') else 0.19
            shader.inputs['Metallic'].default_value = 0
            m.surface_render_method = 'BLENDED'
        elif layer:
            uv_index = int(layer.get('diffuseMapUseUV', 0))
            uv_name = uv_names[min(uv_index, len(uv_names) - 1)] if uv_names else None
            image = self.livery(layer, base) if name == 'bug_body_paint' and layer.get('opacityMap') else self.image(layer.get('baseColorMap'))
            if image:
                texture = self.tex_node(nodes, links, image, uv_name)
                links.new(texture.outputs['Color'], shader.inputs['Base Color'])
                if definition.get('alphaTest') and image.channels == 4:
                    links.new(texture.outputs['Alpha'], shader.inputs['Alpha'])
                    m.surface_render_method = 'DITHERED'
        if 'glass' not in name and (name in ('bug_speedometer', 'bug_gauges', 'bug_gauges_needle') or
                                    name.startswith(('bug_tire','bug_rim','bug_hubcap','bug_ragtop','bug_body_paint'))):
            for field, socket in (('metallicMap', 'Metallic'), ('roughnessMap', 'Roughness')):
                image = self.image(main.get(field), False)
                if image:
                    texture = self.tex_node(nodes, links, image, None)
                    links.new(texture.outputs['Color'], shader.inputs[socket])
        if name.startswith('bug_tire') and main.get('ambientOcclusionMap'):
            image = self.image(main['ambientOcclusionMap'],False)
            if image:
                output = bpy.data.node_groups.get('glTF Material Output')
                if output is None:
                    output = bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree')
                    output.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
                occlusion = nodes.new('ShaderNodeGroup')
                occlusion.node_tree = output
                texture = self.tex_node(nodes,links,image,None)
                links.new(texture.outputs['Color'],occlusion.inputs['Occlusion'])
        if glow:
            active = self.skin_material(glow['on']) if glow.get('on') else {}
            lit = next((stage for stage in active.get('Stages', []) if stage.get('emissiveMap')), {})
            image = self.image(lit.get('emissiveMap'))
            if image:
                texture = self.tex_node(nodes, links, image, None)
                links.new(texture.outputs['Color'], shader.inputs['Emission Color'])
                shader.inputs['Emission Strength'].default_value = 1.0
        normal_path = main.get('normalMap', '')
        if normal_path and 'null_' not in normal_path and 'default_' not in normal_path:
            image = self.image(normal_path, False)
            if image:
                texture = self.tex_node(nodes, links, image, None)
                normal = nodes.new('ShaderNodeNormalMap')
                links.new(texture.outputs['Color'], normal.inputs['Color'])
                links.new(normal.outputs['Normal'], shader.inputs['Normal'])
        self.material_cache[key] = m
        return m

    def selection(self):
        meshes = defaultdict(list)
        unsupported = []
        placements = {}
        nodes = {}
        for name in dict.fromkeys(['bug', *self.selected.values()]):
            if not name:
                continue
            part = self.parts.get(name)
            if part is None:
                unsupported.append(name)
                continue
            self.inputs.add(self.part_paths[name])
            for row in part.get('nodes', [])[1:]:
                if isinstance(row, list):
                    nodes[row[0]] = row[1:4]
            for row in part.get('slots2', [])[1:]:
                if isinstance(row, list) and isinstance(row[-1], dict) and 'nodeOffset' in row[-1]:
                    placements[row[0]] = row[-1]['nodeOffset']
            for section in ('flexbodies', 'props'):
                rows = part.get(section, [])
                if not rows:
                    continue
                index = rows[0].index('mesh')
                settings = {}
                for row in rows[1:]:
                    if isinstance(row, dict):
                        settings.update(row)
                        continue
                    if len(row) <= index or not isinstance(row[index], str):
                        continue
                    if settings.get('deformMaterialDamaged') == 'glass_cracks' or row[index].endswith('_dmg'):
                        continue
                    overrides = row[-1] if isinstance(row[-1], dict) else {}
                    mesh = row[index]
                    groups = row[1] if section == 'flexbodies' and len(row) > 1 else []
                    groups = [groups] if isinstance(groups, str) else groups
                    meshes[mesh].append((groups, overrides))
        return meshes, placements, nodes, unsupported

    def import_objects(self, wanted):
        objects = {}
        for path in sorted(self.files):
            if not path.startswith('vehicles/bug/') or not path.lower().endswith('.dae'):
                continue
            data = self.archive.read(self.files[path])
            name_map = {name.decode(): name.decode() for name in re.findall(rb'<node [^>]*?name="([^"]+)"', data)}
            if not (wanted & name_map.keys()):
                continue
            bpy.ops.wm.collada_import(filepath=str(self.extract(path)))
            imported = list(bpy.context.selected_objects)
            for obj in imported:
                original = obj.name
                if obj.type == 'MESH' and original in wanted and original not in objects:
                    objects[original] = obj
                    obj.matrix_world = obj.matrix_world.copy()
                else:
                    bpy.data.objects.remove(obj, do_unlink=True)
        return objects

    @staticmethod
    def group(name, location=(0, 0, 0)):
        group = bpy.data.objects.new(name, None)
        group.location = location
        bpy.context.collection.objects.link(group)
        return group

    def export(self, target, gltf_blender):
        meshes, placements, nodes, unsupported = self.selection()
        objects = self.import_objects(set(meshes))
        missing = sorted(set(meshes) - objects.keys())
        center = self.group('Herbie')
        wheel_groups = {}
        tire_radii = {}
        for axle in ('F','R'):
            for slot, part in self.selected.items():
                if not slot.startswith(f'tire_{axle}_'):
                    continue
                wheel_data = self.parts.get(part,{}).get('pressureWheels',[])
                for row in wheel_data:
                    if isinstance(row,dict) and 'radius' in row:
                        tire_radii[axle] = float(row['radius'])
        base_wheel_meshes = {}
        # The authored rim/tire meshes sit near the wheel hub. Their slot offsets
        # put them on their own axle, with their original mirror rotations.
        for corner in ('FL', 'FR', 'RL', 'RR'):
            axle = corner[0]
            pos = placements.get(f'wheel_{axle}_5_wide') or placements[f'wheel_{axle}_5']
            track = 0.14 + self.config.get('vars', {}).get(f'$trackoffset_{corner[0]}', 0)
            value = 0.515 + track
            location = (value if corner.endswith('L') else -value, pos['y'], pos['z'])
            wheel_groups[corner] = self.group('wheel_' + corner, location)
            wheel_groups[corner].parent = center
        bpy.context.view_layer.update()
        for name, obj in objects.items():
            setups = meshes[name]
            original_transform = obj.matrix_world.copy()
            for index, (groups, setup) in enumerate(setups):
                corner = next((group[-2:] for group in groups if re.match(r'^(wheel_|hubcap_|tire_)[FR][LR]$', group)), None)
                if index and not corner:
                    continue
                overrides = dict(setup.get('materialOverride', []))
                instance = obj
                if index:
                    instance = obj.copy()
                    instance.data = obj.data.copy()
                    bpy.context.collection.objects.link(instance)
                if instance is obj:
                    base_wheel_meshes[name] = [slot.material.name for slot in obj.material_slots]
                if corner:
                    prop = setup.get('pos', {})
                    rotation = setup.get('rot', {})
                    instance.parent = wheel_groups[corner]
                    instance.location = original_transform.translation
                    instance.location.x += abs(prop.get('x', 0.515)) - 0.515
                    instance.rotation_euler = Euler(tuple(radians(rotation.get(axis, 0)) for axis in 'xyz'))
                    instance.name = f'{name}_{corner}'
                else:
                    instance.parent = center
                    instance.matrix_world = original_transform
                # COLLADA names identical UV channels after their source mesh.
                # Normalize the names so one material can serve every mesh
                # that uses the same indexed channels, with coordinates intact.
                for uv_index, uv_layer in enumerate(instance.data.uv_layers):
                    uv_layer.name = f'UV channel {uv_index + 1}'
                uv_names = tuple(uv.name for uv in instance.data.uv_layers)
                for slot, material_name in zip(instance.material_slots, base_wheel_meshes[name]):
                    material_name = re.sub(r'\.\d{3}$', '', material_name)
                    material_name = overrides.get(material_name, material_name)
                    if material_name.startswith('$='):
                        value = material_name.rsplit('.', 2)[-2]
                        material_name = self.parts['bug']['components']['wheels'][value]['material']
                    slot.material = self.material(material_name, uv_names)

        required = {'bug_hood', 'bug_body_front', 'bug_door_L', 'bug_door_R'}
        if self.selected.get('bug_console_cage') == 'bug_radio':
            required.update({'bug_radio_knobs_tune','bug_radio_needle'})
        if not required <= objects.keys():
            raise ValueError(f'Essential original model parts were not imported: {sorted(required - objects.keys())}')
        bpy.context.view_layer.update()
        if gltf_blender:
            # Blender 4.3 supplies the COLLADA importer. Export from a fresh
            # scene on current Blender to avoid 4.3's glTF shader socket crash.
            blend = target.with_suffix('.blend')
            bpy.ops.file.pack_all()
            bpy.ops.wm.save_as_mainfile(filepath=str(blend))
            command = ('import bpy; '
                       f"result = bpy.ops.export_scene.gltf(filepath={str(target)!r}, export_format='GLB', "
                       'export_yup=True, export_animations=False, export_cameras=False, export_lights=False); '
                       "assert 'FINISHED' in result")
            subprocess.run([str(gltf_blender), '--background', str(blend), '--threads', '2',
                            '--python-exit-code', '1', '--python-expr', command], check=True)
        else:
            result = bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_yup=True,
                                               export_animations=False, export_cameras=False, export_lights=False)
            if 'FINISHED' not in result:
                raise ValueError('Blender did not finish exporting the selected vehicle')
        return {
            'configuration': self.configuration,
            'model': target.name,
            'parts': len(objects),
            'missingMeshes': missing,
            'externalParts': unsupported,
            'externalTextures': sorted(self.missing_images),
            'sourcePaint':self.paint[0],
            'originalRadio':self.selected.get('bug_console_cage') == 'bug_radio',
            'selectedParts':self.selected,
            'configurationRepairs':self.configuration_repairs,
            'wheelCenters': {key: list(group.location) for key, group in wheel_groups.items()},
            'tireRadii': tire_radii,
            'hingeNodes': {key: value for key, value in nodes.items() if re.match(r'^(d[234][lr]|h[123][lr]|t[123][lr])$', key)},
            'sourceFiles': sorted(self.inputs | {self.config_path}),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('release',type=lambda value: Path(value).resolve())
    parser.add_argument('output',type=lambda value: Path(value).resolve())
    parser.add_argument('--configuration',default=CONFIGURATION)
    parser.add_argument('--gltf-blender', type=lambda value: Path(value).resolve(),
                        help='Use a separate Blender binary to export from a temporary packed .blend')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    release, output = args.release, args.output
    if not re.fullmatch(r'bug_[a-z0-9_]+',args.configuration):
        raise ValueError('Invalid original vehicle configuration')
    with release.open('rb') as stream:
        if file_digest(stream, 'sha256').hexdigest() != source['RELEASE_SHA256']:
            raise ValueError('The release does not match the published VW Type 1 v28 checksum')
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with ZipFile(release) as archive, TemporaryDirectory(prefix='intake-', dir=output) as directory:
        scratch = Path(directory)
        build = Conversion(archive,scratch,args.configuration)
        target = output / f'{args.configuration}.glb'
        candidate = scratch / target.name
        manifest = build.export(candidate, args.gltf_blender)
        candidate.replace(target)
    with target.open('rb') as stream:
        manifest['sha256'] = file_digest(stream, 'sha256').hexdigest()
    manifest['releaseSha256'] = source['RELEASE_SHA256']
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({key: value for key, value in manifest.items() if key not in ('sourceFiles','selectedParts')}))


if __name__ == '__main__':
    main()
