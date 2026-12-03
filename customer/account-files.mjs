import {readPortableCheckpoint} from './emulator-checkpoint.mjs';

const chunkSize=1024*1024;
const hex=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
const profiles={'freedos':'FreeDOS checkpoint','kolibri':'KolibriOS checkpoint','pet-file':'Petz 5 save'};
const maxFile=129*1024*1024;
export function mountPrivateFiles(host,session){
  host.innerHTML='<h2>Private game files</h2><p>Choose a game save to copy to your account. Download a version to restore it in the matching guest or Petz profile.</p><label>Format <select></select></label> <label>Choose save <input type="file"></label> <label>Download version <input type="number" min="1" placeholder="Latest"></label><div class="account-actions"><button type="button" data-file="check">Check account version</button><button type="button" data-file="upload">Save chosen file</button><button type="button" data-file="download">Download file</button></div><p role="status"></p>';
  const select=host.querySelector('select'), picker=host.querySelector('[type=file]'), version=host.querySelector('[type=number]'), status=host.querySelector('[role=status]');
  for(const [id,label] of Object.entries(profiles))select.add(new Option(label,id));
  let base=null;
  const check=async(url)=>{
    const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw Error('Account storage is unavailable. Check your sign-in and retry.');
    return r;
  };
  async function run(action){
    const feature=select.value, url='./api/saves/'+feature;
    const controls=Array.from(host.querySelectorAll('input,select,button'));
    controls.forEach(e=>e.disabled=true);
    try{
      const meta=await (await check(url+(action==='download'&&version.value?'?revision='+encodeURIComponent(version.value):''))).json();
      if(meta.owner!==session.user.id||!host.isConnected)throw Error('Reopen My space for this account.');
      if(action==='check'){
        base=meta.revision;
        status.textContent=base?'Account version '+base+' saved '+new Date(meta.savedAt).toLocaleString(): 'No account copy yet.';
      }else if(action==='upload'){
        if(base!==meta.revision)throw Error('Check the current account version before saving.');
        const file=picker.files[0];
        if(!file||!file.size||file.size>maxFile)throw Error('Choose a supported game save.');
        if(feature==='pet-file'){
          if(!/\.pet$/iu.test(file.name)||file.size>32*chunkSize)throw Error('Choose a Petz 5 .pet save.');
          const marker=new Uint8Array(await file.slice(0,2).arrayBuffer());
          if(marker[0]!==184||marker[1]!==11)throw Error('Unexpected Petz file format.');
        }else await readPortableCheckpoint(file,feature);
        const chunks=[];
        for(let offset=0;offset<file.size;offset+=chunkSize){
          const bytes=await file.slice(offset,offset+chunkSize).arrayBuffer(), digest=await hex(bytes);
          const response=await fetch('./api/save-chunks/'+digest,{method:'PUT',headers:{'Content-Type':'application/octet-stream','X-INTA-CSRF':session.csrfToken,'X-INTA-Owner':session.user.id},body:bytes,signal:AbortSignal.timeout(45000)});
          if(!response.ok)throw Error('Chunk upload failed. Keep your file and retry.');
          chunks.push(digest);status.textContent='Uploaded '+chunks.length+' of '+Math.ceil(file.size/chunkSize)+' chunks.';
        }
        const result=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json','X-INTA-CSRF':session.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({schema:1,owner:session.user.id,base,value:{schema:1,feature,name:file.name,size:file.size,chunks}})});
        if(!result.ok)throw Error('Could not confirm a new account version. Check versions before retrying.');
        base=(await result.json()).revision;status.textContent='Saved private file version '+base+'.';
      }else{
        const m=meta.value;
        if(m?.schema!==1||m.feature!==feature||!Number.isSafeInteger(m.size)||m.size<1||m.size>maxFile||!Array.isArray(m.chunks)||m.chunks.length!==Math.ceil(m.size/chunkSize))throw Error('No compatible saved file at this version.');
        const buffers=[];
        for(const digest of m.chunks){
          if(!/^[0-9a-f]{64}$/u.test(digest))throw Error('Invalid file manifest.');
          const bytes=await (await check('./api/save-chunks/'+digest)).arrayBuffer();
          if(await hex(bytes)!==digest)throw Error('File integrity check failed.');
          buffers.push(bytes);
        }
        const blob=new Blob(buffers);
        if(blob.size!==m.size)throw Error('File length mismatch.');
        if(!host.isConnected)return;
        const link=document.createElement('a'), href=URL.createObjectURL(blob);
        link.href=href;link.download=feature==='pet-file'?String(m.name).replace(/[^\w .-]/gu,'_').replace(/\.pet$/iu,'')+'.pet':feature+'.intavm';
        link.click();setTimeout(()=>URL.revokeObjectURL(href),30000);status.textContent='Verified version '+meta.revision+' and started its download.';
      }
    }catch(error){status.textContent=error.message;}
    finally{controls.forEach(e=>e.disabled=false);}
  }
  select.onchange=()=>{base=null;version.value='';picker.value='';void run('check');};
  host.onclick=event=>{const action=event.target.closest('[data-file]')?.dataset.file;if(action)void run(action);};
  void run('check');
}
