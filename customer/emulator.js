/* Real, optional x86 emulation. The guest has no connection to the visitor's PC. */
import {MAX_CHECKPOINT_BYTES, CHECKPOINT_PROFILE_FILES, CHECKPOINT_GUEST_CONFIG, CHECKPOINT_DISK_SLOT, supportsPortableCheckpoint, readPortableCheckpoint, writePortableCheckpoint} from './emulator-checkpoint.mjs';
import {guestFrameWithinLimit,mountGuestEvidence} from './emulator-evidence.mjs';
import {createGuestDeskInput} from './emulator-desk-input.mjs';
const BASE=new URL('./assets/emulator/',import.meta.url);
let runtimePromise;
const STARTUP_TIMEOUT=45000;
function loadRuntime(){
  if(typeof window.V86==='function')return Promise.resolve(window.V86);
  if(!runtimePromise)runtimePromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=new URL('libv86.js',BASE).href;script.async=true;
    let settled=false;
    const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();runtimePromise=null;reject(error);}else resolve(window.V86);};
    const timer=setTimeout(()=>finish(new Error('The vintage computer runtime took too long to load. Try Start again.')),20000);
    script.onload=()=>finish(typeof window.V86==='function'?null:new Error('The vintage computer runtime did not load. Try Start again.'));
    script.onerror=()=>finish(new Error('The vintage computer could not load. Try Start again.'));document.head.append(script);
  });
  return runtimePromise;
}
async function loadBinary(name,signal){
  const response=await fetch(new URL(name,BASE),{signal,credentials:'same-origin'});
  if(!response.ok)throw new Error(`A computer file could not load (${name}). Try Start again.`);
  const bytes=await response.arrayBuffer();
  if(!bytes.byteLength)throw new Error(`A computer file is empty (${name}). Try Start again.`);
  return bytes;
}
export function validateDisk(file,type='boot'){
  if(!file||!Number.isSafeInteger(file.size)||file.size<512||file.size>4*1024**3)return 'Choose an image from 512 bytes up to 4 GB.';
  const formats=type==='disc'?/\.iso$/i:/\.(img|iso|bin)$/i;
  if(!formats.test(file.name||''))return type==='disc'?'Choose an .iso disc image.':'Choose an .img, .iso or .bin disk image.';
  if(file.size%(file.name.toLowerCase().endsWith('.iso')?2048:512))return 'The image is missing a complete disk sector. Choose a raw disk or ISO image.';
  return '';
}
export function mountEmulator(container,{settings={},onPrepareHelp}={}){
  const root=document.createElement('section');root.className='inta-emulator';
  root.innerHTML=`<div class="emulator-intro"><strong>A real computer, inside your browser.</strong><p>Boot a tiny graphical desktop or visit the DOS prompt. This vintage machine runs locally, with its own memory and disk.</p></div><div class="emulator-toolbar"><label>System <select aria-label="Vintage computer operating system"><option value="kolibri">KolibriOS · graphical desktop</option><option value="freedos">FreeDOS · command line</option><option value="local">My own disk image</option></select></label><label class="emulator-disk" hidden>Disk image <input type="file" accept=".img,.iso,.bin" aria-label="Choose a local boot disk image"></label><button type="button" data-emulator="start">Start computer</button><button type="button" data-emulator="pause" disabled>Pause</button><button type="button" data-emulator="fullscreen">Full screen</button><button type="button" data-emulator="exit-expanded" hidden>Return to workstation</button><button type="button" data-emulator="release" disabled>Release keyboard</button><button type="button" data-emulator="desk-connect" aria-pressed="false" disabled>Connect desk controls</button></div><p class="emulator-status" role="status" aria-live="polite">Powered off. Nothing runs until you press Start.</p><div class="emulator-display" tabindex="0" role="group" aria-label="Vintage computer screen. Click to control it. Escape releases the keyboard."><div class="emulator-text"></div><canvas style="display:none"></canvas></div><div class="emulator-controls" hidden><form><label>Type into the guest <input type="text" maxlength="240" autocomplete="off" spellcheck="false" placeholder="Try VER or DIR in FreeDOS" aria-label="Text to type into the vintage computer"></label><button>Type & Enter</button></form><div><button type="button" data-key="enter">Enter</button><button type="button" data-key="escape">Escape</button><button type="button" data-key="up">Up</button><button type="button" data-key="down">Down</button><button type="button" data-key="left">Left</button><button type="button" data-key="right">Right</button><button type="button" data-key="tab">Tab</button></div></div><details class="emulator-diagnostics" data-emulator-evidence></details><details class="emulator-diagnostics emulator-checkpoint"><summary>Session checkpoint</summary><p>Keep one restore point for this running computer. Restarting, closing the window or reloading clears it. It stays in this tab and is not a disk backup.</p><button type="button" data-emulator="save-checkpoint" disabled>Save checkpoint</button> <button type="button" data-emulator="restore-checkpoint" disabled>Restore checkpoint</button><p data-emulator="checkpoint-status" role="status">Start the computer first.</p><div class="emulator-portable"><strong>Take a checkpoint with you</strong><p>FreeDOS and KolibriOS only. Save a session checkpoint, then download it. To reopen it later, first start the same guest and choose the file. A checkpoint can contain guest memory and private data. It is not a backup of your computer or its files. Open only files you created. Nothing is uploaded or saved here automatically.</p><button type="button" data-emulator="download-checkpoint" disabled>Download checkpoint</button> <label>Restore from checkpoint file <input type="file" accept=".inta-vm,application/octet-stream" data-emulator="import-checkpoint" disabled></label><p data-emulator="portable-status" role="status"></p></div></details><details class="emulator-diagnostics"><summary>Computer status</summary><p data-emulator="diagnostics" role="status">Powered off.</p><button type="button" data-emulator="check">Check computer</button></details><p class="emulator-footnote">Click the screen to use its keyboard and mouse; press Escape to return to INTA. Leaving this activity pauses the computer. Guest changes last for this session. <a href="https://github.com/copy/v86" target="_blank" rel="noopener">Powered by v86</a> · <a href="emulator-sources.html" target="_blank" rel="noopener">Software & sources</a></p>`;
  const media=document.createElement('div');media.className='emulator-media';
  media.innerHTML=`<p class="emulator-local-note">Use a raw boot disk (IMG or BIN) or a bootable CD (ISO). To attach a separate disc, choose a boot disk first. Your files stay on this device.</p><label>Optional CD image <input type="file" accept=".iso" aria-label="Choose an optional local CD image"></label><label><input type="checkbox" name="sound"> Enable guest audio on start</label>`;
  const diskLabel=root.querySelector('.emulator-disk');
  const toolbar=root.querySelector('.emulator-toolbar');
  toolbar?.after(media);
  const saveDisk=document.createElement('button');saveDisk.type='button';saveDisk.textContent='Download updated disk';saveDisk.disabled=true;
  const diskStatus=document.createElement('p');diskStatus.setAttribute?.('role','status');
  media.insertAdjacentElement?.('afterend',saveDisk);
  saveDisk.after?.(diskStatus);
  container.append(root);
  const $=s=>root.querySelector(s),system=$('select'),disk=$('.emulator-disk input'),screen=$('.emulator-display'),status=$('.emulator-status'),start=$('[data-emulator=start]'),pauseButton=$('[data-emulator=pause]'),releaseButton=$('[data-emulator=release]');
  const cd=media.querySelector?.('input[type=file]'),sound=media.querySelector?.('input[name=sound]');
  function syncLocalMedia(){
    const local=system.value==='local';
    diskLabel.hidden=!local;media.hidden=!local;saveDisk.hidden=!local;diskStatus.hidden=!local;
    if(cd)cd.disabled=!local||!!disk.files?.[0]?.name.toLowerCase().endsWith('.iso');
  }
  syncLocalMedia();
  let emulator=null,dead=false,paused=false,running=false,loading=false,ready=false,epoch=0,controlled=false,expanded=false,placeholder=null,startupTimer=null,diagnosticsTimer=null,videoWrites=0,graphical=false,bootController=null,stopTask=Promise.resolve(),operation=0,typing=false,checkpoint=null,checkpointBusy=false,guestProfile=null,portableBusy=false;
  const fileDownloads=new Map();
  const controller=new AbortController(),on=(el,event,fn,options={})=>el.addEventListener(event,fn,{...options,signal:controller.signal});
  const message=text=>{if(!dead)status.textContent=text;};
  const current=(instance,token)=>!dead&&token===epoch&&instance===emulator;
  const deskButton=$('[data-emulator=desk-connect]');
  const deskInput=createGuestDeskInput({
    getAllowedGuest:()=>!dead&&ready&&running&&!loading&&!paused&&!document.hidden&&!checkpointBusy&&!portableBusy?emulator:null,
    onConnection:syncDeskButton,
  });
  function syncDeskButton(){
    if(!deskButton)return;
    const connected=deskInput.isConnected();
    deskButton.disabled=!deskInput.canConnect();
    deskButton.setAttribute('aria-pressed',String(connected));
    deskButton.textContent=connected?'Disconnect desk controls':'Connect desk controls';
  }
  if(deskButton)on(deskButton,'click',()=>{
    if(deskInput.disconnect()){message('Desk controls disconnected.');return;}
    release();
    if(deskInput.connect())message('Desk controls connected to this guest. Press Escape outside the guest or disconnect to release them.');
  });
  const evidencePanel=$('[data-emulator-evidence]');
  const evidence=evidencePanel?mountGuestEvidence(evidencePanel,{
    getProfile:()=>guestProfile,
    onPrepareHelp,
    makeScreenshot:()=>{
      if(dead||!ready||loading||checkpointBusy||portableBusy||!guestFrameWithinLimit(screen))return null;
      return emulator?.screen_make_screenshot?.();
    },
  }):null;
  function release(){
    controlled=false;emulator?.keyboard_set_status?.(false);emulator?.mouse_set_status?.(false);releaseButton.disabled=true;screen.classList.remove('controlling');
    if(document.pointerLockElement&&screen.contains(document.pointerLockElement))document.exitPointerLock?.();
  }
  // The pinned v86 build exposes hard disks through its IDE device. A local
  // File source uses copy-on-write sectors and can produce an updated File.
  const hardDisk=()=>emulator?.v86?.cpu?.devices?.ide?.primary?.master?.buffer;
  function updateDiskExport(){saveDisk.disabled=!ready||typeof hardDisk()?.get_as_file!=='function'||loading||checkpointBusy||portableBusy;}
  async function exportDisk(){
    if(saveDisk.disabled)return;
    const instance=emulator,token=epoch;
    saveDisk.disabled=true;
    diskStatus.textContent='Preparing a copy of the guest disk…';
    await stop();
    if(!current(instance,token))return;
    try{
      if(instance.is_running?.())throw Error();
      const name='inta-guest-saved.img';
      const file=hardDisk().get_as_file(name);
      if(!(file instanceof Blob)||!file.size)throw Error();
      const url=URL.createObjectURL(file),link=document.createElement('a');
      fileDownloads.set(url,setTimeout(()=>discardDownload(url),60000));
      link.href=url;link.download=name;link.hidden=true;root.append(link);link.click();link.remove();
      diskStatus.textContent='Download requested. Start from the downloaded disk next time.';
      message('Paused after export. Choose Resume to continue.');
    }catch{diskStatus.textContent='The disk could not be copied. Your session is still open.';}
    finally{updateDiskExport();}
  }
  const saveCheckpoint=$('[data-emulator=save-checkpoint]'),restoreCheckpoint=$('[data-emulator=restore-checkpoint]'),checkpointStatus=$('[data-emulator=checkpoint-status]');
  const downloadCheckpoint=$('[data-emulator=download-checkpoint]'),importCheckpoint=$('[data-emulator=import-checkpoint]'),portableStatus=$('[data-emulator=portable-status]');
  const supported=()=>typeof emulator?.save_state==='function'&&typeof emulator?.restore_state==='function';
  function updateCheckpoint(){
    saveCheckpoint.disabled=!ready||!supported()||checkpointBusy||portableBusy;
    restoreCheckpoint.disabled=saveCheckpoint.disabled||!checkpoint;
    const portable=saveCheckpoint.disabled||!supportsPortableCheckpoint(guestProfile);
    downloadCheckpoint.disabled=portable||!checkpoint;
    importCheckpoint.disabled=portable;
    updateDiskExport();
    syncDeskButton();
    evidence?.setReady(ready&&!loading&&!checkpointBusy&&!portableBusy);
  }
  async function changeCheckpoint(restore, fromFile=null){
    if(!ready||!supported()||checkpointBusy||restore&&!checkpoint&&!fromFile)return false;
    if(restore&&!window.confirm('Restore the checkpoint? Current guest changes may be lost.'))return false;
    const instance=emulator,token=epoch,wasRunning=running;
    let rollbackSucceeded=false, request;
    checkpointBusy=true;start.disabled=true;pauseButton.disabled=true;updateCheckpoint();
    checkpointStatus.textContent=restore?'Restoring your checkpoint…':'Saving your checkpoint…';
    try{
      const stopped=stop();request=operation;await stopped;
      if(!current(instance,token))return;
      if(instance.is_running?.())throw Error();
      if(restore){
        const before=fromFile?await instance.save_state():null;
        if(!current(instance,token))return false;
        if(fromFile&&(!(before instanceof ArrayBuffer)||!before.byteLength||before.byteLength>MAX_CHECKPOINT_BYTES))throw Error();
        try{await instance.restore_state(fromFile||checkpoint);}catch(error){
          if(before&&current(instance,token)){await instance.restore_state(before);rollbackSucceeded=true;}
          throw error;
        }
        if(!current(instance,token))return false;
        if(fromFile)checkpoint=fromFile;
        checkpointStatus.textContent='Checkpoint restored.';
      }
      else{
        const bytes=await instance.save_state();
        if(!current(instance,token))return;
        if(!(bytes instanceof ArrayBuffer)||!bytes.byteLength||bytes.byteLength>MAX_CHECKPOINT_BYTES)throw Error();
        checkpoint=bytes;checkpointStatus.textContent='Checkpoint saved for this session.';
      }
      if(wasRunning&&request===operation&&!paused&&!document.hidden)await runGuest(instance,token);
      else message('Paused. Choose Resume when you’re ready.');
      return true;
    }catch{
      if(current(instance,token)){
        checkpointStatus.textContent=restore?'Could not restore the checkpoint. You can retry or restart.':'Could not save a checkpoint. Any previous checkpoint is still available.';
        if(rollbackSucceeded&&wasRunning&&request===operation&&!paused&&!document.hidden){
          await runGuest(instance,token);
          if(current(instance,token))checkpointStatus.textContent='This file could not be restored. Your previous session recovered.';
        }else message('Paused. Choose Resume when you’re ready.');
      }
      return false;
    }finally{
      if(current(instance,token)){checkpointBusy=false;start.disabled=false;pauseButton.disabled=false;updateCheckpoint();}
    }
  }
  function discardDownload(url) {
    clearTimeout(fileDownloads.get(url));fileDownloads.delete(url);URL.revokeObjectURL(url);
  }
  async function exportCheckpoint() {
    if(downloadCheckpoint.disabled||!checkpoint||!supportsPortableCheckpoint(guestProfile))return;
    const profile=guestProfile,token=epoch,instance=emulator,snapshot=checkpoint;
    portableBusy=true;updateCheckpoint();portableStatus.textContent='Preparing the checkpoint file…';
    try{
      const blob=await writePortableCheckpoint(snapshot,profile);
      if(!current(instance,token))return;
      const a=document.createElement('a'),url=URL.createObjectURL(blob);
      fileDownloads.set(url,setTimeout(()=>discardDownload(url),10000));
      a.href=url;a.download=`inta-${profile}.inta-vm`;a.hidden=true;root.append(a);a.click();a.remove();
      portableStatus.textContent='Download requested. Keep this file private.';
    }catch(error){if(current(instance,token))portableStatus.textContent=error?.message||'Could not prepare the download.';}
    finally{if(current(instance,token)){portableBusy=false;updateCheckpoint();}}
  }
  async function importCheckpointFile(file) {
    if(!file||importCheckpoint.disabled||!supportsPortableCheckpoint(guestProfile))return;
    const profile=guestProfile,token=epoch,instance=emulator;
    portableBusy=true;updateCheckpoint();portableStatus.textContent='Checking this file before touching your guest…';
    try{
      const bytes=await readPortableCheckpoint(file,profile);
      if(!current(instance,token))return;
      const restored=await changeCheckpoint(true,bytes);
      if(current(instance,token))portableStatus.textContent=restored?'Checkpoint file restored.':'The checkpoint file was not restored.';
    }catch(error){if(current(instance,token))portableStatus.textContent=error?.message||'Could not read the checkpoint file.';}
    finally{if(current(instance,token)){portableBusy=false;updateCheckpoint();}}
  }
  function reportDiagnostics(){
    if(dead)return;
    const output=$('[data-emulator=diagnostics]');
    const instructions=Number(emulator?.get_instruction_counter?.())||0,engineRunning=!!emulator?.is_running?.();
    // The bundled v86 version flips the screen adapter's canvas itself;
    // not all graphical transitions emit screen-set-mode on the public bus.
    const canvas=screen.querySelector?.('canvas');
    const graphics=Boolean(graphical||(ready&&canvas?.style.display!=='none'&&canvas?.width&&canvas?.height));
    output.dataset.instructions=String(instructions);output.dataset.running=String(engineRunning);output.dataset.videoWrites=String(videoWrites);output.dataset.graphical=String(graphics);output.dataset.paused=String(paused);output.dataset.ready=String(ready);output.dataset.uiRunning=String(running);output.dataset.controlled=String(controlled);
    output.textContent=!emulator?'Powered off. Start the computer to explore.':loading?'The computer is loading.':!engineRunning?'The computer is paused. Use Resume to continue.':graphics?'The computer is running and has opened its graphical display.':videoWrites?'The computer is running and has produced text on its display.':'The computer is running, but its display has not appeared yet. Try restarting if it stays blank.';
  }
  function setExpanded(value){
    if(expanded===value)return;expanded=value;
    if(value){placeholder=document.createElement('span');placeholder.hidden=true;root.parentNode?.insertBefore(placeholder,root);(root.closest?.('dialog')||document.body).append(root);}
    else{if(placeholder?.parentNode)placeholder.parentNode.insertBefore(root,placeholder);else container.append(root);placeholder?.remove();placeholder=null;}
    root.classList.toggle('emulator-expanded',value);document.body.classList.toggle('inta-emulator-expanded',value);$('[data-emulator=exit-expanded]').hidden=!value;$('[data-emulator=fullscreen]').textContent=value?'Exit full screen':'Full screen';
    if(!dead)$('[data-emulator=fullscreen]').focus();
  }
  function clearDiagnostics(){clearTimeout(diagnosticsTimer);diagnosticsTimer=null;}
  function clearStartup(){clearTimeout(startupTimer);startupTimer=null;bootController?.abort();bootController=null;}
  async function dispose(instance){
    if(!instance)return;
    try{instance.keyboard_set_status?.(false);instance.mouse_set_status?.(false);await instance.destroy?.();}catch{/* A partially initialized v86 instance may have no CPU yet. Its late-ready callback also disposes it. */}
  }
  function stop(){
    operation++;running=false;deskInput.disconnect();syncDeskButton();release();clearDiagnostics();pauseButton.textContent='Resume';
    const instance=emulator,token=epoch;
    if(!instance||!ready)return stopTask;
    stopTask=Promise.resolve().then(()=>instance.stop?.()).catch(()=>{if(current(instance,token))message('The computer could not pause cleanly. Restart it to continue.');});
    return stopTask;
  }
  async function runGuest(instance,token){
    const request=++operation;await stopTask;
    if(!current(instance,token)||request!==operation||paused||document.hidden||!ready)return;
    if(typeof instance.run!=='function'){message('The computer runtime is unavailable. Restart it to try again.');return;}
    try{await instance.run();if(current(instance,token)&&request===operation&&!paused&&!document.hidden){running=true;syncDeskButton();pauseButton.textContent='Pause';message('Running. Click the screen to control it.');clearDiagnostics();diagnosticsTimer=setTimeout(()=>{diagnosticsTimer=null;reportDiagnostics();},2000);}}
    catch{if(current(instance,token)){running=false;message('The computer could not run. Restart it to try again.');}}
  }
  function fail(token,error){
    if(dead||token!==epoch)return;
    epoch++;operation++;clearStartup();clearDiagnostics();loading=false;running=false;ready=false;guestProfile=null;portableBusy=false;portableStatus.textContent='';release();
    evidence?.clear();deskInput.disconnect();
    const failed=emulator;emulator=null;void dispose(failed);
    start.disabled=false;start.textContent='Start computer';system.disabled=false;disk.disabled=false;syncLocalMedia();pauseButton.disabled=true;pauseButton.textContent='Pause';$('.emulator-controls').hidden=true;
    checkpointStatus.textContent='Start the computer first.';updateCheckpoint();message(error?.message||'The computer could not start. Try Start again.');
  }
  async function boot(){
    if(loading||dead)return;
    const chosenSystem=system.value,file=disk.files?.[0];
    const local=chosenSystem==='local',disc=local&&!cd?.disabled?cd?.files?.[0]:null;
    if(local){const error=validateDisk(file)||(disc?validateDisk(disc,'disc'):'');if(error){message(error);return;}}
    evidence?.clear();deskInput.disconnect();
    // Claim this boot before awaiting teardown so two restart clicks cannot create two CPUs.
    const token=++epoch;operation++;checkpoint=null;checkpointBusy=false;guestProfile=null;portableBusy=false;portableStatus.textContent='';importCheckpoint.value='';checkpointStatus.textContent='Checking checkpoint support…';loading=true;running=false;ready=false;videoWrites=0;graphical=false;clearDiagnostics();release();clearStartup();updateCheckpoint();
    start.disabled=true;system.disabled=true;disk.disabled=true;if(cd)cd.disabled=true;diskStatus.textContent='';pauseButton.disabled=true;$('.emulator-controls').hidden=true;
    bootController=new AbortController();const signal=bootController.signal;
    startupTimer=setTimeout(()=>fail(token,new Error('The computer took too long to start. Check your connection and press Start to retry.')),STARTUP_TIMEOUT);
    const previous=emulator;emulator=null;message('Preparing the vintage computer…');
    try{
      await dispose(previous);if(dead||token!==epoch)return;
      // Fetch under our own abort signal. v86's built-in loader retries some failures
      // indefinitely; buffer inputs make timeout, cancellation and retries predictable.
      const [V86,wasm,bios,vga,diskBytes]=await Promise.all([
        loadRuntime(),loadBinary('v86.wasm',signal),loadBinary('seabios.bin',signal),loadBinary('vgabios.bin',signal),
        local?null:loadBinary(CHECKPOINT_PROFILE_FILES[chosenSystem],signal)
      ]);
      if(dead||token!==epoch)return;
      const wasmModule=await WebAssembly.compile(wasm);if(dead||token!==epoch)return;
      const config={wasm_path:new URL('v86.wasm',BASE).href,...CHECKPOINT_GUEST_CONFIG,screen_container:screen,bios:{buffer:bios},vga_bios:{buffer:vga}};
      // wasm_fn is v86's supported constructor hook; compile errors reach our UI
      // rather than its asynchronous fallback loader.
      config.wasm_fn=imports=>{
        if(dead||token!==epoch)return new Promise(()=>{});
        try{return Promise.resolve(new WebAssembly.Instance(wasmModule,imports).exports);}
        catch(error){queueMicrotask(()=>fail(token,error));return new Promise(()=>{});}
      };
      if(local){
        const drive=/\.iso$/i.test(file.name)?'cdrom':file.size<=2880*1024?'fda':'hda';
        config[drive]={buffer:file,async:drive!=='fda'};
        if(disc)config.cdrom={buffer:disc,async:true};
        config.disable_speaker=!sound?.checked;
      }else config[CHECKPOINT_DISK_SLOT]={buffer:diskBytes};
      const instance=emulator=new V86(config);
      instance.add_listener('emulator-ready',()=>{
        if(!current(instance,token)){void dispose(instance);return;}
        // Input adapters are created asynchronously. Disabling them immediately
        // after new V86() is ineffective, so release again when they actually exist.
        release();clearStartup();loading=false;ready=true;guestProfile=chosenSystem;start.disabled=false;system.disabled=false;disk.disabled=false;syncLocalMedia();start.textContent='Restart computer';pauseButton.disabled=false;$('.emulator-controls').hidden=false;updateCheckpoint();checkpointStatus.textContent=supported()?'No checkpoint saved for this session.':'This computer runtime cannot make a checkpoint.';
        if(!paused&&!document.hidden)void runGuest(instance,token);else{pauseButton.textContent='Resume';message('Ready and paused. Resume when you return.');}
      });
      instance.add_listener('screen-put-char',()=>{if(current(instance,token))videoWrites++;});
      instance.add_listener('screen-set-mode',value=>{if(current(instance,token))graphical=!!value;});
      instance.add_listener('download-progress',event=>{if(!current(instance,token))return;message(event.total?`Loading the guest · ${Math.round(event.loaded/event.total*100)}%`:'Loading the guest…');});
      instance.add_listener('download-error',()=>fail(token,new Error('A computer file could not load. Check your connection and press Start to retry.')));
    }catch(error){fail(token,error);}
  }
  on(system,'change',syncLocalMedia);
  on(disk,'change',syncLocalMedia);
  on(saveDisk,'click',exportDisk);
  on(start,'click',async()=>{if(loading||dead)return;if(emulator&&!window.confirm('Restart this vintage computer? Its current session and any checkpoint will be lost.'))return;await boot();});
  on(pauseButton,'click',async()=>{if(!emulator||loading||!ready)return;if(running){const token=epoch;await stop();if(!dead&&token===epoch)message('Paused. Your vintage computer will wait here.');}else if(!paused&&!document.hidden)await runGuest(emulator,epoch);});
  on($('[data-emulator=fullscreen]'),'click',async()=>{
    if(expanded){setExpanded(false);return;}
    try{if(document.fullscreenElement===root)await document.exitFullscreen();else await root.requestFullscreen();}
    catch{setExpanded(true);message('Expanded inside this page. Choose Return to workstation when you are done.');}
  });
  on($('[data-emulator=exit-expanded]'),'click',()=>setExpanded(false));
  on($('[data-emulator=check]'),'click',reportDiagnostics);
  on(saveCheckpoint,'click',()=>changeCheckpoint(false));
  on(restoreCheckpoint,'click',()=>changeCheckpoint(true));
  on(downloadCheckpoint,'click',exportCheckpoint);
  on(importCheckpoint,'change',()=>{const file=importCheckpoint.files?.[0];importCheckpoint.value='';return importCheckpointFile(file);});
  on(document,'fullscreenchange',()=>{$('[data-emulator=fullscreen]').textContent=document.fullscreenElement===root?'Exit full screen':'Full screen';});
  on(releaseButton,'click',()=>{release();message('Keyboard released. You can use the INTA website normally.');});
  function activateControls(){
    if(!emulator||!ready){message(loading?'The computer is still loading.':'Start the computer before controlling it.');return;}
    if(paused||document.hidden||!running){message('The computer is paused. Choose Resume before controlling it.');return;}
    if(typeof emulator.keyboard_set_status!=='function'||typeof emulator.mouse_set_status!=='function'){message('Keyboard and mouse controls are unavailable. Restart this computer to try again.');return;}
    deskInput.disconnect();screen.focus();controlled=true;emulator.keyboard_set_status(true);emulator.mouse_set_status(true);releaseButton.disabled=false;screen.classList.add('controlling');message('Controlling the guest. Press Escape to release your keyboard.');
  }
  on(screen,'pointerdown',activateControls);on(screen,'click',activateControls);
  on(screen,'keydown',event=>{if(!controlled&&(event.key==='Enter'||event.key===' ')){event.preventDefault();event.stopPropagation();activateControls();}});
  on(screen,'focusout',release);on(window,'blur',release);
  on(document,'keydown',event=>{if(controlled&&event.key==='Escape'){release();event.stopPropagation();message('Keyboard released. Click the screen to enter again.');}else if(event.key==='Escape'&&deskInput.disconnect()){event.stopPropagation();message('Desk controls disconnected.');}else if(event.key==='Escape'&&expanded){setExpanded(false);event.stopPropagation();}},{capture:true});
  on($('.emulator-controls form'),'submit',async event=>{
    event.preventDefault();if(!emulator||!running||!ready||typing)return;
    const input=$('.emulator-controls input'),instance=emulator,token=epoch,action=operation;
    const inputText=input.value;
    if(!inputText.trim())return;
    typing=true;input.readOnly=true;
    try{
      if(typeof instance.keyboard_send_text!=='function'||typeof instance.keyboard_set_status!=='function')throw Error();
      // The BIOS buffer fits only a handful of keystrokes. Pace input while
      // releasing the host keyboard between individual guest characters.
      const chars=[...inputText,'\n'];
      for(let i=0;i<chars.length;i++){
        if(!current(instance,token)||!running||action!==operation){if(current(instance,token))message('Typing stopped; some text may already be in the guest.');return;}
        let sent;instance.keyboard_set_status(true);
        try{sent=instance.keyboard_send_text(chars[i]);}
        finally{instance.keyboard_set_status(current(instance,token)&&controlled);}
        await sent;
        if(i+1<chars.length)await new Promise(resolve=>window.setTimeout(resolve,18));
      }
      if(current(instance,token)&&input.value===inputText)input.value='';
    }catch{if(current(instance,token))message('The guest keyboard is unavailable. Click its screen to type directly.');}
    finally{typing=false;input.readOnly=false;}
  });
  on(root,'click',async event=>{const name=event.target.closest('[data-key]')?.dataset.key;if(!name||!emulator||!running||!ready)return;const codes={enter:[0x1c,0x9c],escape:[1,0x81],tab:[0x0f,0x8f],up:[0xe0,0x48,0xe0,0xc8],down:[0xe0,0x50,0xe0,0xd0],left:[0xe0,0x4b,0xe0,0xcb],right:[0xe0,0x4d,0xe0,0xcd]};if(!codes[name])return;try{if(typeof emulator.keyboard_send_scancodes!=='function')throw Error();await emulator.keyboard_send_scancodes(codes[name]);}catch{message('The guest keyboard is unavailable. Click its screen to type directly.');}});
  on(document,'visibilitychange',()=>{if(document.hidden)void stop();});
  return {deskInput,pause(){paused=true;evidence?.clear();void stop();},resume(){paused=false;/* Guests resume only by explicit choice. */},setSettings(value){settings={...settings,...value};},getState(){return {loaded:!!emulator,running,loading,paused,controlled,expanded,system:system.value};},destroy(){if(dead)return;dead=true;epoch++;operation++;clearStartup();clearDiagnostics();if(expanded)setExpanded(false);controller.abort();deskInput.disconnect();evidence?.destroy();release();for(const url of fileDownloads.keys())discardDownload(url);checkpoint=null;const previous=emulator;emulator=null;void dispose(previous);root.remove();}};
}
