"""Bake top-down sprites from the pinned Visual Pinball Engine FBX assemblies."""

import argparse
from hashlib import file_digest
from pathlib import Path
import sys

import bpy
from mathutils import Vector


SOURCES = {
    'flipper': 'a816706cdefc0491045669e4a3eb82b5ad3d1288a8d3291edc9ec6f6e38c0e51',
    'pop-bumper': 'f581b3205729a790ab828cca4beb22985fa7454706c473c1d65abdcf23893e31',
}


def finish(name, color, metallic, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    surface = material.node_tree.nodes.get('Principled BSDF')
    surface.inputs['Base Color'].default_value = (*color, 1)
    surface.inputs['Metallic'].default_value = metallic
    surface.inputs['Roughness'].default_value = roughness
    return material


def bake(source, name, destination):
    with source.open('rb') as handle:
        if file_digest(handle, 'sha256').hexdigest() != SOURCES[name]:
            raise ValueError(f'{source.name} does not match the pinned Visual Pinball assembly')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(source))
    metal = finish('Brushed aluminum', (.26, .34, .39), .82, .25)
    plastic = finish('Amber molded plastic', (.62, .22, .045), .08, .24)
    rubber = finish('Charcoal rubber', (.035, .042, .055), 0, .42)
    lens = finish('Ice-blue bumper cap', (.08, .29, .55), .2, .24)
    for mesh in (obj for obj in bpy.context.scene.objects if obj.type == 'MESH'):
        if name == 'pop-bumper' and not any(part in mesh.name for part in (' Cap ',' Ring',' Skirt')):
            mesh.hide_render = True
        material = rubber if 'Rubber' in mesh.name else lens if 'Cap ' in mesh.name else plastic if 'Bat ' in mesh.name or 'Skirt ' in mesh.name else metal
        mesh.data.materials.clear()
        mesh.data.materials.append(material)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.exposure = -.55
    scene.world = bpy.data.worlds.new('Arcade ambient')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.28, .34, .47, 1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .40
    bpy.ops.object.camera_add(location=(.029 if name == 'flipper' else 0, 0, .34))
    scene.camera = bpy.context.object
    scene.camera.rotation_euler = (0,0,0)
    scene.camera.data.type = 'ORTHO'
    scene.camera.data.ortho_scale = .092 if name == 'flipper' else .125
    scene.render.resolution_x = 320 if name == 'flipper' else 256
    scene.render.resolution_y = 128 if name == 'flipper' else 256
    for location, color, energy, size in [((-.08,.065,.15), (1,.83,.68), 3,.065),
                                           ((.08,-.03,.10), (.5,.82,1), 1.65,.05),
                                           ((0,.06,.07), (1,1,1), .75,.05)]:
        bpy.ops.object.light_add(type='AREA', location=location)
        lamp=bpy.context.object
        lamp.rotation_euler=(-Vector(location)).to_track_quat('-Z','Y').to_euler()
        lamp.data.energy=energy
        lamp.data.color=color
        lamp.data.shape='DISK'
        lamp.data.size=size
    scene.render.filepath=str(destination)
    bpy.ops.render.render(write_still=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources',type=lambda value:Path(value).resolve())
    parser.add_argument('output',type=lambda value:Path(value).resolve())
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    args.output.mkdir(parents=True,exist_ok=True)
    for name in SOURCES:
        bake(args.sources/f'pinball-vpe-{name}.fbx', name, args.output/f'vpe-{name}.png')


if __name__=='__main__':
    main()
