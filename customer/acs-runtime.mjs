import { parseAcs } from './acs/parse.js';

const MAX_ACS_BYTES = 16 * 1024 * 1024;
const MOUTHS = ['No overlay', 'Closed', 'Wide 1', 'Wide 2', 'Wide 3', 'Wide 4', 'Medium', 'Narrow'];

export function validateAcsFile(file) {
  if (!file || !/\.acs$/i.test(file.name || '')) throw new Error('Choose a Microsoft Agent .ACS character file.');
  if (!Number.isSafeInteger(file.size) || file.size < 36 || file.size > MAX_ACS_BYTES) throw new Error('The .ACS file must be between 36 bytes and 16 MB.');
  return true;
}
function weightedNext(frame, index) {
  const branches = (frame.branches || []).filter(b => Number.isInteger(b.frameIndex) && b.frameIndex >= 0);
  if (!branches.length) return index + 1;
  const total = branches.reduce((sum, b) => sum + Math.max(0, Number(b.probability) || 0), 0);
  if (!total) return index + 1;
  let roll = Math.random() * total;
  for (const branch of branches) { roll -= Math.max(0, Number(branch.probability) || 0); if (roll <= 0) return branch.frameIndex; }
  return index + 1;
}
export function mountAcsStudio(root) {
  if (!root) return { destroy() {} };
  root.innerHTML = '<section class="acs-studio"><div class="acs-studio-heading"><div><span class="eyebrow">ORIGINAL CHARACTER FILES</span><h3>Bring your own Agent</h3><p>Open a .ACS file locally. Your character stays on this device.</p></div><label class="button secondary acs-file-label">Choose .ACS file<input class="acs-file" type="file" accept=".acs,application/octet-stream" hidden></label></div><div class="acs-studio-workspace"><div class="acs-stage"><canvas width="360" height="260" aria-label="Microsoft Agent character preview"></canvas><p class="acs-status" role="status">No character loaded yet.</p></div><div class="acs-controls"><label>Original animation<select class="acs-animation" disabled><option>Load a character first</option></select></label><label>Mouth overlay<select class="acs-mouth" disabled>'+MOUTHS.map((m,i)=>'<option value="'+i+'">'+m+'</option>').join('')+'</select></label><label class="acs-sound-toggle"><input type="checkbox" class="acs-sounds"> Play original frame sounds</label><div class="acs-buttons"><button type="button" class="button primary acs-play" disabled>Play animation</button><button type="button" class="button secondary acs-stop" disabled>Stop</button></div><p class="field-note">Original frame timing, layered images, weighted branches and embedded sounds are retained. Voice synthesis and full desktop-agent behavior are separate integrations.</p></div></div></section>';
  const $ = selector => root.querySelector(selector);
  const fileInput=$('.acs-file'), canvas=$('canvas'), ctx=canvas.getContext('2d');
  const animationSelect=$('.acs-animation'), mouthSelect=$('.acs-mouth'), soundsToggle=$('.acs-sounds');
  const playButton=$('.acs-play'), stopButton=$('.acs-stop'), status=$('.acs-status');
  let model=null, imageCanvases=[], timer=0, stopped=true, currentAnimation=null, audio=null, audioUrls=[];
  const clearAudio=()=>{if(audio){audio.pause();audio=null;} for(const url of audioUrls)URL.revokeObjectURL(url);audioUrls=[];};
  const stop=()=>{stopped=true;clearTimeout(timer);timer=0;clearAudio();};
  function drawFrame(frame) {
    ctx.clearRect(0,0,canvas.width,canvas.height); if(!model||!frame)return;
    const width=model.info.width,height=model.info.height;
    const scale=Math.min(1,2048/Math.max(width,height),canvas.width/Math.max(width,1),canvas.height/Math.max(height,1));
    const ox=(canvas.width-width*scale)/2,oy=(canvas.height-height*scale)/2;
    for(const layer of frame.images||[]){const image=imageCanvases[layer.imageIndex];if(image)ctx.drawImage(image,ox+layer.x*scale,oy+layer.y*scale,image.width*scale,image.height*scale);}
    const mouthType=Number(mouthSelect.value)-1;
    if(mouthType>=0)for(const overlay of frame.mouth?.overlays||[]){if(overlay.type!==mouthType)continue;const image=imageCanvases[overlay.imageIndex];if(image)ctx.drawImage(image,ox+overlay.x*scale,oy+overlay.y*scale,image.width*scale,image.height*scale);break;}
  }
  function playSound(frame) {
    if(!soundsToggle.checked||!Number.isInteger(frame.soundIndex))return;
    const sound=model.sounds[frame.soundIndex];if(!sound?.wav)return;
    try{clearAudio();const url=URL.createObjectURL(new Blob([sound.wav],{type:'audio/wav'}));audioUrls.push(url);audio=new Audio(url);audio.play().catch(()=>{});}catch{}
  }
  function step(index, animation, count=0) {
    if(stopped||currentAnimation!==animation)return;
    if(count>20000){stop();status.textContent='Animation stopped safely after its frame limit.';return;}
    const frames=animation.frames;if(!frames.length){stop();return;}
    if(index<0||index>=frames.length)index=0;
    const frame=frames[index];drawFrame(frame);playSound(frame);
    const next=weightedNext(frame,index),delay=Math.max(20,Math.min(10000,Number(frame.durationMs)||100));
    timer=setTimeout(()=>step(next,animation,count+1),delay);
  }
  async function loadFile(file) {
    stop();status.textContent='Reading character locally…';model=null;imageCanvases=[];animationSelect.disabled=true;mouthSelect.disabled=true;playButton.disabled=true;stopButton.disabled=true;
    try{
      validateAcsFile(file);const parsed=parseAcs(await file.arrayBuffer());
      if(!parsed.animations?.length||!parsed.images?.length)throw new Error('This character has no usable animation or image data.');
      if(parsed.images.length>4096||parsed.animations.length>2048)throw new Error('This character exceeds the safe preview limits.');
      model=parsed;
      imageCanvases=parsed.images.map(image=>{
        if(image.width>2048||image.height>2048||image.rgba.byteLength>2048*2048*4)throw new Error('A character image exceeds the safe preview limits.');
        const c=document.createElement('canvas');c.width=image.width;c.height=image.height;c.getContext('2d').putImageData(new ImageData(image.rgba,image.width,image.height),0,0);return c;
      });
      animationSelect.replaceChildren(...parsed.animations.map(animation=>{const o=document.createElement('option');o.value=animation.name;o.textContent=animation.name;return o;}));
      animationSelect.disabled=false;mouthSelect.disabled=false;playButton.disabled=false;stopButton.disabled=false;
      status.textContent=(parsed.info.name||file.name)+' · '+parsed.animations.length+' animations · '+parsed.images.length+' images · '+parsed.sounds.length+' sounds';
      currentAnimation=parsed.animations.find(a=>/rest|idle|show/i.test(a.name))||parsed.animations[0];animationSelect.value=currentAnimation.name;drawFrame(currentAnimation.frames[0]);
    }catch(error){stop();model=null;status.textContent=error instanceof Error?error.message:'This character file could not be read.';ctx.clearRect(0,0,canvas.width,canvas.height);}
  }
  fileInput.addEventListener('change',()=>{const file=fileInput.files?.[0];if(file)loadFile(file);});
  animationSelect.addEventListener('change',()=>{stop();currentAnimation=model?.animations.find(a=>a.name===animationSelect.value)||null;if(currentAnimation)drawFrame(currentAnimation.frames[0]);});
  mouthSelect.addEventListener('change',()=>{if(currentAnimation)drawFrame(currentAnimation.frames[0]);});
  playButton.addEventListener('click',()=>{if(!currentAnimation)return;stop();stopped=false;step(0,currentAnimation);});
  stopButton.addEventListener('click',()=>{stop();if(currentAnimation)drawFrame(currentAnimation.frames[0]);});
  return {destroy(){stop();root.replaceChildren();}};
}
