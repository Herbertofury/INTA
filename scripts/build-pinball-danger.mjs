// node scripts/build-pinball-danger.mjs <Danger_Oa4U1ck.blend> [blender]
// Read the supplied file once. Never run embedded scripts, touch the original,
// save a second project, or unpack the source textures to the user's drive.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const source=resolve(process.argv[2]||'Danger_Oa4U1ck.blend');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
if(hash(readFileSync(source))!=='fad36edcada2e2a0aa7fbc7e4d03b562e6d378ae00f8b070af290eaebf93a8ec')
  throw Error('Expected the supplied Danger_Oa4U1ck.blend (original revision).');
const blender=process.argv[3]||process.env.BLENDER_BINARY||'blender';
const base=new URL('../customer/assets/pinball/',import.meta.url);
const scratch=fileURLToPath(new URL('../outputs/',import.meta.url));
// bpy provides the authored rest vertices, split normals, UVs, packed images
// and weights. Strip IK widgets, demo lights, alternate rigs and constraints.
// Rest pivots are expressed in one Y-up space. Runtime transforms can then
// use simple local angles without baking in Blender-only drivers.
const exportGlb=String.raw`
import bpy, base64, struct, json, numpy as np, subprocess, sys
D=bpy.data
arm=D.objects['Danger_Rig']
bones=arm.data.bones
nodes=[]
views=[]
acc=[]
shapes=[]
textures=[]
materials=[]
blob=bytearray()
def store(b):
    blob.extend(bytes((-len(blob))%4))
    views.append(dict(buffer=0,byteOffset=len(blob),byteLength=len(b)))
    blob.extend(b)
    return len(views)-1
def add(arr,kind,**props):
    component={'<f4':5126,'|u1':5121,'<u2':5123,'<u4':5125,'<i2':5122}[arr.dtype.str]
    acc.append(dict(bufferView=store(arr.tobytes()),componentType=component,count=len(arr),type=kind,**props))
    return len(acc)-1
def vector(v):
    return np.array([v[0],v[2],-v[1]],dtype='<f4')
keys={}
pivots=[]
def bone(name,parent=None):
    piv=vector(bones[name].head_local)
    pos=piv.copy()
    if parent!=None:
        i=keys[parent];pos-=pivots[i]
        nodes[i].setdefault('children',[]).append(len(nodes))
    keys[name]=len(nodes)
    pivots.append(piv)
    nodes.append(dict(name=name,translation=pos.tolist()))
bone('G_body_root')
for n,p in [('G_pelvis','G_body_root'),('G_stomach','G_pelvis'),('G_chest','G_stomach'),('G_neck','G_chest'),('GD_head','G_neck'),('GD_CS00_hairBack_base','GD_head')]:
    bone(n,p)
for side in ['L','R']:
    for chain in [['G_pelvis','G_thigh_','G_calf_','GD_foot_'],['G_chest','GD_shldr_','G_uparm_','G_lowarm_','GD_hand_']]:
        parent=chain[0]
        for k in chain[1:]:
            bone(k+side,parent)
            parent=k+side
    for digit in 'abcde':
        n='GD_fng_'+digit+'1_'+side
        if n in bones:bone(n,'GD_hand_'+side)
    for names in [['Wing_Base','Wing_Limb','Wing_01','Wing_02','Wing_03','Wing_04','Wing_05'],['Wing_Base_B','Wing_B_01','Wing_B_02','Wing_B_03']]:
        p='G_chest'
        for n in names:
            k=side+'_'+n;bone(k,p);p=k
for side in 'LMR':
    p='GD_CS00_hairBack_base'
    for num in [2,4]:
        n='GP_CS00_hairBack_'+side+'_A0'+str(num)+'_'
        if n in bones:bone(n,p);p=n
# The upper and lower lids, pupils, jaw and fingers retain their authored
# skin weights. Other facial offsets still inherit from the nearest parent.
bone('G_jaw','GD_head')
bone('G_lip_low_base','G_jaw')
bone('G_lip_up_base','GD_head')
for side in 'LR':
    for prefix in ('GD_eyelid_up','GD_eyelid_low','GS_doubleeyelid','GD_pupil',
                   'GS_eyebrow_in','GS_eyebrow_in_tip','GS_eyebrow_mid','GS_eyebrow_out','GS_eyebrow_out_tip'):
        bone(prefix+'_'+side,'GD_head')
    bone('GS_lip_side_'+side,'G_lip_up_base')
    for digit in 'abcde':
        for j in [2,3]:
            bone('GD_fng_'+digit+str(j)+'_'+side,'GD_fng_'+digit+str(j-1)+'_'+side)
assert len(keys)<=256
def joint(n):
    if n=='GD_CS00_wep_wing_low_L_01_':return keys['L_Wing_Base_B']
    if n.startswith('GS_CS00_wep_wing_') and 'up_' not in n and 'low_' not in n:return keys['G_chest']
    if n.startswith('GS_knee_'):return keys['G_calf_'+n[-1]]
    if n.startswith('GS_anklehalf_'):return keys['GD_foot_'+n[-1]]
    if n.startswith('G_shldrhalf_'):return keys['G_uparm_'+n[-1]]
    b=bones.get(n)
    while b:
        if b.name in keys:return keys[b.name]
        b=b.parent
    return None
bind=np.tile(np.identity(4,dtype='<f4'),(len(keys),1,1))
bind[:,3,:3]=-np.array(pivots)
skin=dict(joints=list(range(len(keys))),skeleton=0,inverseBindMatrices=add(bind,'MAT4'))
def material(label,image,metal,rough,double=False):
    if image:
        raw=D.images[image].packed_file.data
        flags=subprocess.CREATE_NO_WINDOW if sys.platform=='win32' else 0
        # The inked diffuse maps are sparse and flat-coloured. Use full-size
        # lossless WebP to avoid ringing around the etched circuits and eyes.
        webp=subprocess.run(['ffmpeg','-loglevel','error','-i','pipe:0','-vf','format=rgb24','-frames:v','1','-vcodec','libwebp','-lossless','1','-compression_level','5','-f','webp','pipe:1'],input=raw,stdout=subprocess.PIPE,check=True,creationflags=flags).stdout
        assert webp[:4]==b'RIFF' and webp[8:12]==b'WEBP'
        print('texture:',label,len(webp))
        textures.append(dict(bufferView=store(webp),mimeType='image/webp'))
        pbr=dict(baseColorTexture=dict(index=len(textures)-1),metallicFactor=metal,roughnessFactor=rough)
    else:pbr=dict(baseColorFactor=[.019,.026,.064,1],metallicFactor=metal,roughnessFactor=rough)
    materials.append(dict(name=label,pbrMetallicRoughness=pbr,doubleSided=double))
material('Pearlescent','JAN_base.png.002',.32,.415,True)
material('Eyes','JAN_base (6).png',0,.33,True)
material('Trim',None,.4,.41,True)
material('Filaments','JAN_wing_base.png',.18,.27,True)
def data(coll,k,size,dtype='<f4'):
    a=np.empty(len(coll)*size,dtype=dtype)
    coll.foreach_get(k,a)
    return a.reshape((-1,size))
def convert(group,objects,mat):
    blocks=[]
    for name in objects:
        o=D.objects[name]
        assert o.parent==arm
        mesh=o.data
        mesh.calc_loop_triangles()
        uv=data(mesh.uv_layers['UVMap'].data,'uv',2)
        uv[:,1]=1-uv[:,1]
        assert uv.min()>-.001 and uv.max()<=1.001,(name,uv.min(),uv.max())
        xyz=data(mesh.vertices,'co',3)[:,[0,2,1]]
        xyz[:,2]*=-1
        normals=data(mesh.corner_normals,'vector',3)[:,[0,2,1]]
        normals[:,2]*=-1
        # Collapse dependent twist bones into the actual articulated chain
        # before pruning negligible weights. Preserve every loop normal & seam.
        js=[]
        ws=[]
        index=[joint(g.name) for g in o.vertex_groups]
        for v in mesh.vertices:
            influences={}
            for g in v.groups:
                j=index[g.group]
                if j!=None and g.weight>1e-6:influences[j]=influences.get(j,0)+g.weight
            if not influences:influences[keys['GD_head' if v.co.z>1.48 else 'G_chest']]=1
            top=sorted(influences,key=influences.get,reverse=True)[:4]
            total=sum(influences[j] for j in top)
            w=[round(influences[j]*255/total) for j in top]
            w[0]+=255-sum(w)
            js.append(top+[0]*(4-len(top)));ws.append(w+[0]*(4-len(w)))
        vtx=data(mesh.loops,'vertex_index',1,'<i4').ravel()
        tri=data(mesh.loop_triangles,'loops',3,'<i4')
        if name=='LOD0.002':
            tri=tri[data(mesh.loop_triangles,'material_index',1,'<i4').ravel()!=0]
        q=tri.ravel()
        vi=vtx[q]
        # Quantize to 0.061 mm. Storage is columnar; no UV/normal boundaries
        # or tiny model details are lost through polygon reduction.
        packed=np.empty(len(q),dtype=[('p','<i4',3),('n','<i2',4),('u','<u2',2),('j','u1',4),('w','u1',4)])
        packed['p']=np.rint(xyz[vi]*16384)
        packed['n'][:,:3]=np.rint(normals[q]*32767)
        packed['n'][:,3]=0
        packed['u']=np.rint(np.clip(uv[q],0,1)*65535)
        packed['j']=np.array(js,dtype='u1')[vi];packed['w']=np.array(ws,dtype='u1')[vi]
        blocks.append(packed)
    joined=np.concatenate(blocks)
    unique,first,inv=np.unique(joined,return_index=True,return_inverse=True)
    order=np.argsort(first)
    remap=np.empty(len(order),dtype='<u2' if len(order)<65535 else '<u4')
    remap[order]=np.arange(len(order))
    ix=remap[inv]
    points=unique[order]
    pos=points['p'].astype('<f4')/16384.
    # Normal attribute accessors need four-byte alignment for each vector.
    norm=add(points['n'],'VEC3',normalized=True)
    views[acc[norm]['bufferView']]['byteStride']=8
    attrs=dict(POSITION=add(pos,'VEC3',min=pos.min(0).tolist(),max=pos.max(0).tolist()),NORMAL=norm,
        TEXCOORD_0=add(points['u'],'VEC2',normalized=True),JOINTS_0=add(points['j'],'VEC4'),WEIGHTS_0=add(points['w'],'VEC4',normalized=True))
    shapes.append(dict(name=group,primitives=[dict(attributes=attrs,indices=add(ix,'SCALAR'),material=mat)]))
    print('mesh:',group,len(points),len(ix)//3)
convert('Hull',['LOD0.002','Face','LOD0','LOD0.001','LOD0.006','LOD0.007'],0)
convert('Iris',['LOD0.003'],1)
convert('Inlay',['LOD0.004','LOD0.005','LOD0.012'],2)
convert('Vanes',['Wings'],3)
roots=[0]
for i,shape in enumerate(shapes):
    roots.append(len(nodes));nodes.append(dict(name=shape['name'],mesh=i,skin=0))
ext=['KHR_mesh_quantization','EXT_texture_webp']
doc=dict(asset=dict(version='2.0',generator='INTA / Danger rig baker v1'),extensionsRequired=ext,extensionsUsed=ext,
         scene=0,scenes=[dict(nodes=roots)],nodes=nodes,meshes=shapes,skins=[skin],images=textures,materials=materials,
         textures=[dict(extensions=dict(EXT_texture_webp=dict(source=i))) for i in range(len(textures))],
         bufferViews=views,accessors=acc,buffers=[dict(byteLength=len(blob))])
header=json.dumps(doc,separators=(',',':')).encode('ascii')
header+=b' '*((-len(header))%4)
blob.extend(bytes((-len(blob))%4))
glb=struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(blob),len(header),b'JSON')+header+struct.pack('<I4s',len(blob),b'BIN\0')+blob
print('DANGER-DATA:'+base64.b64encode(glb).decode())
`;
const {stdout,stderr,error,status}=spawnSync(blender,['--background','--factory-startup','--disable-autoexec',source,
  '--python-exit-code','8','--python-expr',exportGlb],{encoding:'utf8',windowsHide:true,maxBuffer:48<<20,env:{...process.env,TEMP:scratch,TMP:scratch}});
if(error||status)throw error||new Error(stderr.slice(-300)+'\n'+stdout.slice(-790));
const glb=Buffer.from(stdout.match(/DANGER-DATA:([A-Za-z0-9+/=]+)/)?.[1]||'','base64');
if(glb.toString('ascii',0,4)!=='glTF'||glb.readUInt32LE(8)!==glb.length)throw Error('Missing or invalid GLB.');
const out=gzipSync(glb,{level:9});
if(!gunzipSync(out).equals(glb))throw Error('Compression failed.');
writeFileSync(new URL('danger.bin',base),out);
console.log(stdout.match(/^(?:texture|mesh):.*/gm).join('\n'),glb.length,out.length,hash(out));
