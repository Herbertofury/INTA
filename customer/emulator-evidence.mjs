/* User-initiated capture of the local v86 framebuffer. No browser/desktop
 * screen permission, external request, persistence, or attachment handling. */
const MAX_EDGE=4096;
const MAX_PIXELS=4194304;
const MAX_PNG_BYTES=16*1024*1024;
const PNG_PREFIX='data:image/png;base64,';
const GUESTS=Object.freeze({
  freedos:{label:'FreeDOS',filename:'inta-freedos-screen.png'},
  kolibri:{label:'KolibriOS',filename:'inta-kolibrios-screen.png'},
  local:{label:'Visitor-supplied x86 guest',filename:'inta-local-guest-screen.png'},
});
const withinFrameLimit=(width,height)=>Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=MAX_EDGE&&height<=MAX_EDGE&&width*height<=MAX_PIXELS;

export function guestFrameWithinLimit(screen){
  const canvas=screen.querySelector('canvas');
  if(canvas&&canvas.style.display!=='none'&&!canvas.hidden)return withinFrameLimit(canvas.width,canvas.height);
  const rows=screen.querySelector('.emulator-text')?.children;
  if(!rows?.length||rows.length>MAX_EDGE/16)return false;
  let columns=0;
  for(const row of rows){
    const width=row.textContent?.length||0;
    if(width>MAX_EDGE/9)return false;
    columns=Math.max(columns,width);
  }
  return withinFrameLimit(columns*9,rows.length*16);
}

async function pngFromGuestImage(image,win){
  const value=image?.src;
  if(typeof value!=='string'||!value.startsWith(PNG_PREFIX)||value.length-PNG_PREFIX.length>Math.ceil(MAX_PNG_BYTES/3)*4){
    throw Error('This guest frame is unavailable or too large to capture.');
  }
  await image.decode();
  if(!withinFrameLimit(image.naturalWidth,image.naturalHeight))throw Error('This guest frame is too large to capture.');
  const raw=win.atob(value.slice(PNG_PREFIX.length));
  if(raw.length<8||raw.length>MAX_PNG_BYTES||raw.slice(0,8)!=='\x89PNG\r\n\x1a\n')throw Error('The guest image was not a valid PNG.');
  return new win.Blob([Uint8Array.from(raw,char=>char.charCodeAt(0))],{type:'image/png'});
}

export function mountGuestEvidence(panel,{makeScreenshot,getProfile,onPrepareHelp}){
  const win=panel.ownerDocument.defaultView;
  const controller=new win.AbortController();
  const on=(node,event,handler)=>node.addEventListener(event,handler,{signal:controller.signal});
  panel.innerHTML=`<summary>Show an issue</summary>
    <p>Take a still image of this guest only. Check it for private information before sharing; INTA does not upload it.</p>
    <button type="button" data-guest-capture disabled>Capture guest screen</button>
    <p data-guest-evidence-state role="status" aria-live="polite"></p>
    <figure data-guest-evidence-preview hidden style="margin:10px 0">
      <img alt="Guest screen capture" style="display:block;max-width:100%;max-height:210px;object-fit:contain">
      <figcaption>Local preview. Check the full image before sharing it with anyone.</figcaption>
      <a data-guest-evidence-download>Download PNG</a>
      <button type="button" data-guest-evidence-discard>Discard capture</button>
    </figure>${typeof onPrepareHelp==='function'?'<div><label>Describe what happened<textarea data-guest-symptom rows="3" maxlength="1200" placeholder="What did you expect, and what did you see instead?"></textarea></label><button type="button" data-guest-help disabled>Open help with this description</button><p>Only the text you enter and the guest name go to the help form. The image is not attached.</p></div>':''}`;
  const capture=panel.querySelector('[data-guest-capture]');
  const preview=panel.querySelector('[data-guest-evidence-preview]');
  const picture=preview.querySelector('img');
  const download=preview.querySelector('a');
  const symptom=panel.querySelector('[data-guest-symptom]');
  const help=panel.querySelector('[data-guest-help]');
  const status=panel.querySelector('[data-guest-evidence-state]');
  let ready=false,pending=false,epoch=0,url=null;

  function update(){
    capture.disabled=!ready||pending;
    if(help)help.disabled=!ready||!symptom.value.trim();
  }
  function dropImage(){
    picture.removeAttribute('src');
    download.removeAttribute('href');
    download.removeAttribute('download');
    preview.hidden=true;
    if(url)win.URL.revokeObjectURL(url);
    url=null;
  }
  function clear(){
    ++epoch;
    pending=false;
    dropImage();
    if(symptom)symptom.value='';
    status.textContent='';
    update();
  }

  on(capture,'click',async()=>{
    if(!ready||pending)return;
    const guest=GUESTS[getProfile()];
    if(!guest)return;
    dropImage();
    const request=++epoch;
    pending=true;
    update();
    status.textContent='Capturing the guest screen…';
    try{
      const png=await pngFromGuestImage(makeScreenshot(),win);
      if(request!==epoch||!ready)return;
      url=win.URL.createObjectURL(png);
      picture.src=url;
      download.href=url;
      download.download=guest.filename;
      preview.hidden=false;
      status.textContent='Guest image ready to review. Nothing has been uploaded.';
    }catch{
      if(request===epoch)status.textContent='This guest frame is unavailable or too large. Wait for the guest display and try again.';
    }finally{
      if(request===epoch){pending=false;update();}
    }
  });
  on(panel.querySelector('[data-guest-evidence-discard]'),'click',()=>{
    dropImage();
    status.textContent='Guest image discarded.';
    capture.focus({preventScroll:true});
  });
  if(help){
    on(symptom,'input',update);
    on(help,'click',()=>{
      const issue=symptom.value.trim(),guest=GUESTS[getProfile()];
      if(!ready||!issue||!guest)return;
      onPrepareHelp({message:`${guest.label} (emulated guest): ${issue.slice(0,1200)}`});
    });
  }
  update();
  return {
    setReady(value){ready=Boolean(value);update();},
    clear,
    destroy(){controller.abort();clear();},
  };
}
