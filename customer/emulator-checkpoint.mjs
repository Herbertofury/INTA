/* Portable, user-owned checkpoint format for the two pinned built-in guests.
 * This is a v86 state snapshot, not a disk backup or a generic V86 importer. */
export const MAX_CHECKPOINT_BYTES=128*1024*1024;
export const CHECKPOINT_PROFILE_FILES=Object.freeze({
  freedos:'freedos-minimal.img',
  kolibri:'kolibri.img',
});
export const CHECKPOINT_FIRMWARE_FILES=Object.freeze(['libv86.js','v86.wasm','seabios.bin','vgabios.bin','v86-scheduler.js']);
export const CHECKPOINT_GUEST_CONFIG=Object.freeze({memory_size:64*1024*1024,vga_memory_size:4*1024*1024,autostart:false,disable_speaker:true});
export const CHECKPOINT_DISK_SLOT='fda';
// SHA-256 of the exact pinned v86/firmware/guest hashes + the constructor options.
// Changes to those inputs require regenerating the IDs (see the fixture test).
export const CHECKPOINT_PROFILES=Object.freeze({
  freedos:'578bb2e67c902166688fb36e6701e144fe64601839a204a68c5ae3f86d77840d',
  kolibri:'1d5bcd05b1dcc05329817145eddd579af0ccbc74af2f294449800651c9028933',
});
const MAGIC='INTAVM1\n', PREFIX=12, MAX_HEADER=1024, V86_MAGIC=-2039052682;
const digestPattern=/^[0-9a-f]{64}$/u;
const invalid=()=>new Error('This file is not a valid INTA checkpoint.');
export function supportsPortableCheckpoint(profile) {
  return Object.hasOwn(CHECKPOINT_PROFILES,profile) && typeof globalThis.crypto?.subtle?.digest==='function';
}
export function validateRawV86Checkpoint(bytes) {
  if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<20||bytes.byteLength>MAX_CHECKPOINT_BYTES)throw invalid();
  const v=new DataView(bytes), length=v.getInt32(12,true), dataStart=Math.ceil((16+length)/4)*4;
  if(v.getInt32(0,true)!==V86_MAGIC||v.getInt32(4,true)!==6||v.getInt32(8,true)!==bytes.byteLength||
    length<1||length>1024*1024||dataStart>bytes.byteLength)throw invalid();
  let m;
  try{m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(bytes,16,length)));}catch{throw invalid();}
  if(!Array.isArray(m?.state)||!Array.isArray(m.buffer_infos)||m.buffer_infos.length<1||m.buffer_infos.length>8192)throw invalid();
  let end=0;
  for(const b of m.buffer_infos){
    if(!Number.isSafeInteger(b?.offset)||b.offset!==end||!Number.isSafeInteger(b.length)||b.length<0||b.length>bytes.byteLength-dataStart-b.offset)throw invalid();
    end=Math.ceil((b.offset+b.length)/4)*4;
  }
  if(end+dataStart!==bytes.byteLength)throw invalid();
  const arrayTypes={Uint8Array:1,Int8Array:1,Uint16Array:2,Int16Array:2,Uint32Array:4,Int32Array:4,Float32Array:4,Float64Array:8};
  let nodes=0;
  function valid(value,depth=0){
    if(++nodes>100000||depth>64)return false;
    if(value===null||typeof value==='string'||typeof value==='boolean')return true;
    if(typeof value==='number')return Number.isFinite(value);
    if(Array.isArray(value))return value.every(x=>valid(x,depth+1));
    if(!value||typeof value!=='object'||!Object.hasOwn(value,'__state_type__')||Object.keys(value).length!==2)return false;
    if(value.__state_type__==='Map')return Array.isArray(value.args)&&value.args.every(pair=>Array.isArray(pair)&&pair.length===2&&valid(pair,depth+1));
    const id=value.buffer_id,type=value.__state_type__;
    return Object.hasOwn(arrayTypes,type)&&Number.isInteger(id)&&id>=0&&id<m.buffer_infos.length&&m.buffer_infos[id].length%arrayTypes[type]===0;
  }
  if(!valid(m.state))throw invalid();
  return bytes;
}
async function sha256(bytes){
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function writePortableCheckpoint(bytes,profile) {
  if(!supportsPortableCheckpoint(profile))throw new Error('Portable checkpoints require a built-in guest and a secure browser context.');
  validateRawV86Checkpoint(bytes);
  const header=new TextEncoder().encode(JSON.stringify({profile,compatibility:CHECKPOINT_PROFILES[profile],bytes:bytes.byteLength,sha256:await sha256(bytes)}));
  const prefix=new Uint8Array(PREFIX);prefix.set(new TextEncoder().encode(MAGIC));
  new DataView(prefix.buffer).setUint32(8,header.byteLength,true);
  return new Blob([prefix,header,bytes],{type:'application/octet-stream'});
}
export async function readPortableCheckpoint(file,profile) {
  if(!supportsPortableCheckpoint(profile))throw new Error('Start FreeDOS or KolibriOS before restoring a checkpoint.');
  if(!file||!Number.isSafeInteger(file.size)||file.size<PREFIX+20||file.size>PREFIX+MAX_HEADER+MAX_CHECKPOINT_BYTES)throw invalid();
  const prefix=await file.slice(0,PREFIX).arrayBuffer();
  if(new TextDecoder().decode(prefix.slice(0,8))!==MAGIC)throw invalid();
  const length=new DataView(prefix).getUint32(8,true);
  if(!length||length>MAX_HEADER||PREFIX+length>=file.size)throw invalid();
  let m;
  try{m=JSON.parse(await file.slice(PREFIX,PREFIX+length).text());}catch{throw invalid();}
  if(!m||typeof m!=='object'||Object.keys(m).length!==4||typeof m.profile!=='string'||!Object.hasOwn(CHECKPOINT_PROFILES,m.profile)||
    typeof m.compatibility!=='string'||!digestPattern.test(m.compatibility)||typeof m.sha256!=='string'||!digestPattern.test(m.sha256)||
    !Number.isSafeInteger(m.bytes)||m.bytes<20||m.bytes!==file.size-PREFIX-length||m.bytes>MAX_CHECKPOINT_BYTES)throw invalid();
  if(m.profile!==profile)throw new Error(`This checkpoint needs the starter guest it came from (${m.profile==='freedos'?'FreeDOS':'KolibriOS'}).`);
  if(m.compatibility!==CHECKPOINT_PROFILES[profile])throw new Error('This checkpoint was made for a different INTA emulator build.');
  const bytes=await file.slice(PREFIX+length).arrayBuffer();
  if(await sha256(bytes)!==m.sha256)throw new Error('This checkpoint is incomplete or changed. The guest was not touched.');
  return validateRawV86Checkpoint(bytes);
}
