"""Render Relay Fleet hulls from the pinned Kenney Space Kit archive."""
from hashlib import file_digest
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile

import bpy
from mathutils import Vector

source, output = map(lambda value: Path(value).resolve(), sys.argv[sys.argv.index('--') + 1:])
with source.open('rb') as handle:
    assert file_digest(handle, 'sha256').hexdigest() == '9b96df4925fffb1b460d6479766fb977b604d391a7d7f4f074beab1cc9104512'

fleet = {
    'lantern': ('spaceCraft3', (.19, .64, .72)),
    'copperwake': ('stationLarge', (.9, .45, .16)),
    'nightglass': ('spaceCraft6', (.52, .32, .82)),
}
for name, (model, accent) in fleet.items():
    with ZipFile(source) as archive:
        mesh_file = source.parent / f'pinball-{model}.obj'
        material_file = mesh_file.with_suffix('.mtl')
        material_file.write_bytes(archive.read(f'Models/{model}.mtl'))
        mesh_file.write_bytes(archive.read(f'Models/{model}.obj').replace(
            f'{model}.mtl'.encode(), material_file.name.encode()))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.obj_import(filepath=str(mesh_file))
    scene = bpy.context.scene
    corners = [obj.matrix_world @ Vector(corner) for obj in scene.objects if obj.type == 'MESH' for corner in obj.bound_box]
    low = Vector(tuple(min(point[axis] for point in corners) for axis in range(3)))
    high = Vector(tuple(max(point[axis] for point in corners) for axis in range(3)))
    center, span = (low+high)*.5, max(high-low)
    for material in bpy.data.materials:
        material.use_nodes = True
        shader = material.node_tree.nodes.get('Principled BSDF')
        if shader is None:
            continue
        key = material.name.lower()
        if 'glass' in key:
            shader.inputs['Base Color'].default_value = (*accent, 1)
            shader.inputs['Emission Color'].default_value = (*accent, 1)
            shader.inputs['Emission Strength'].default_value = .8
        elif 'metal' in key:
            tree = material.node_tree
            noise = tree.nodes.new('ShaderNodeTexNoise')
            noise.inputs['Scale'].default_value = 36
            noise.inputs['Detail'].default_value = 2
            paint = tree.nodes.new('ShaderNodeValToRGB')
            paint.color_ramp.elements[0].position = .28
            paint.color_ramp.elements[0].color = (*[value*.15 for value in accent], 1)
            paint.color_ramp.elements[1].position = .71
            paint.color_ramp.elements[1].color = (*[value*.58 for value in accent], 1)
            tree.links.new(noise.outputs['Fac'], paint.inputs['Fac'])
            tree.links.new(paint.outputs['Color'], shader.inputs['Base Color'])
            bump = tree.nodes.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value = .26
            bump.inputs['Distance'].default_value = span*.006
            tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
            tree.links.new(bump.outputs['Normal'], shader.inputs['Normal'])
        else:
            shader.inputs['Base Color'].default_value = (.22,.28,.35,1)
        shader.inputs['Metallic'].default_value = .42
        shader.inputs['Roughness'].default_value = .32
    bpy.ops.object.camera_add(location=center+Vector((1.45,-2.8,2.6))*span)
    camera = bpy.context.object
    camera.rotation_euler = (center-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = span*1.52
    scene.camera = camera
    for offset,color,energy in [((-.6,-1,2), (1,.86,.73), 430), ((1,.7,1.3), accent, 690), ((-1,.8,.4),(.42,.66,1),390)]:
        bpy.ops.object.light_add(type='AREA', location=center+Vector(offset)*span)
        lamp = bpy.context.object
        lamp.rotation_euler = (center-lamp.location).to_track_quat('-Z','Y').to_euler()
        lamp.data.color = color
        lamp.data.energy = energy*span*span
        lamp.data.size = span*1.2
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.view_settings.exposure = -1.25
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = scene.render.resolution_y = 384
    raster = source.parent / f'pinball-{name}.png'
    scene.render.filepath = str(raster)
    bpy.ops.render.render(write_still=True)
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(raster),'-c:v','libwebp','-q:v','90',
                    str(output/f'fleet-{name}.webp')], check=True)
