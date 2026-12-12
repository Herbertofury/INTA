// Convert only the face, eyes and hands from Blender Studio's CC0 bundle.
// Usage: node scripts/build-pinball-pilot.mjs <human_base_meshes_bundle.blend> [blender executable]
// No external Blender scripts, auto-execution or user startup add-ons.
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';

const input=resolve(process.argv[2]||'outputs/packet-pinball/human-base.blend');
const blender=process.argv[3]||process.env.BLENDER_BINARY||'blender';
const sha=b=>createHash('sha256').update(b).digest('hex');
if(sha(readFileSync(input))!=='3c121505651140ceb4d69fd1d8923f7788ffadd81672f5be14845a5f2c75c137')
  throw Error('Expected the original human_base_meshes_bundle.blend from v1.4.1.');
// Blender's embedded Python API is used solely to evaluate subdivision
// and extract the chosen surfaces. Game runtime and tooling are web-native.
const convert=String.raw`
import bpy,mathutils,struct,base64
assert 'public domain under the CC0 license' in bpy.data.texts['README'].as_string()
head=bpy.data.objects['GEO-body_female_realistic']
hand=bpy.data.objects['Hand  - Realistic']
head.modifiers[0].levels=1
hand.modifiers[0].levels=0
bpy.context.view_layer.update()
dep=bpy.context.evaluated_depsgraph_get()
result=bytearray(b'ION1')
for part in [head,bpy.data.objects[head.name+'.eye.L'],bpy.data.objects[head.name+'.eye.R'],hand]:
    obj=part.evaluated_get(dep)
    mesh=obj.data
    mesh.calc_loop_triangles()
    matrix=mathutils.Matrix.Identity(4) if part==hand else head.matrix_world.inverted()@part.matrix_world
    points={}
    for v in mesh.vertices:
        x,y,z=matrix@v.co
        if part!=hand:
            if z<1.413: continue
            z-=1.53444
            y+=.061
        # Y up, negative Z forward. Resolution 1/125 mm.
        points[v.index]=(round(x*125000),round(z*125000),round(y*125000))
    ids={}
    triangles=[]
    for tri in mesh.loop_triangles:
        if all(i in points for i in tri.vertices):
            triangles.extend(ids.setdefault(i,len(ids)) for i in tri.vertices)
    assert len(ids)<65536
    result.extend(struct.pack('<II',len(ids),len(triangles)))
    for key in ids:
        result.extend(struct.pack('<hhh',*points[key]))
    result.extend(struct.pack('<%dH'%len(triangles),*triangles))
    print('mesh:',part.name,len(ids),len(triangles)//3)
print('ION-DATA:'+base64.b64encode(result).decode())
`;
const {stdout,stderr,status,error}=spawnSync(blender,['--background','--factory-startup','--disable-autoexec',input,
  '--python-exit-code','8','--python-expr',convert],{windowsHide:true,encoding:'utf8',maxBuffer:8<<20,
  env:{...process.env,TMP:dirname(input),TEMP:dirname(input)}});
if(error||status!==0)throw error||new Error(stderr+'\n'+stdout.slice(-600));
const result=Buffer.from(stdout.match(/ION-DATA:([a-z0-9+/=]+)/i)?.[1]||'','base64');
if(result.toString('ascii',0,4)!=='ION1'||result.length<40000)throw Error('No valid surfaces in Blender output');
writeFileSync(new URL('../customer/assets/pinball/iona.bin',import.meta.url),result);
console.log(stdout.match(/mesh:.*/g).join('\n'),result.length,sha(result));
