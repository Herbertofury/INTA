const features = {
  preferences:['Appearance and companion','inta.customer.preferences.v1'],
  discovery:['Discovery progress','inta.customer.discovery.v1'],
  workstation:['Virtual workstation setup','inta.customer.workstation.v1'],
  voices:['Companion voice settings','inta.customer.agent-voices.v1'],
  builds:['PC Builder library','inta:pc-builder:v1'],
  arcade:['Arcade high scores','inta.customer.arcade.v1'],
  capsule:['Time Capsule settings and playlist','inta.customer.time-capsule.v1'],
  environment:['Virtual environment preferences','inta.customer.environment.v1']
};

export function mountAccountSaves(host, session) {
  host.innerHTML = '<h2>Private saves</h2><p>Choose what to copy between this browser and your account. Older account versions remain available.</p><label>What to save <select></select></label> <label>Account version <input type="number" min="1" step="1" placeholder="Latest"></label><div class="account-actions"><button type="button" data-do="check">Check versions</button><button type="button" data-do="save">Save this browser version</button><button type="button" data-do="load">Restore account version here</button><button type="button" data-do="undo">Undo last restore here</button></div><p role="status"></p>';
  const select=host.querySelector('select'), revision=host.querySelector('input'), status=host.querySelector('[role=status]');
  for (const [id,[label]] of Object.entries(features)) select.add(new Option(label,id));
  let head=null, retry=null;
  async function run(action) {
    const feature=select.value, [,key]=features[feature], url='./api/saves/'+feature;
    const undo='inta.restore-original.v1:'+session.user.id+':'+feature;
    const read=async(version='')=>{
      const response=await fetch(url+(version?'?revision='+encodeURIComponent(version):''),{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error(response.status===401?'Sign in again to open private saves.':'Could not read the requested account version.');
      const data=await response.json();
      if (data.owner!==session.user.id || data.schema!==1 || !host.isConnected) throw Error('Reopen My space for the active account.');
      return data;
    };
    const controls=Array.from(host.querySelectorAll('button, input, select'));
    controls.forEach(control=>control.disabled=true);
    try {
      const local=localStorage.getItem(key);
      if (action==='check') {
        head=await read(); retry=null;
        status.textContent=(local===null?'No browser save. ':'Browser save available. ')+(head.revision?'Latest account version '+head.revision+' saved '+new Date(head.savedAt).toLocaleString()+'.':'No account version yet.');
      } else if (action==='save') {
        if (!head) throw Error('Check versions before saving.');
        if (local===null) throw Error('Use this feature on this browser first.');
        const value=JSON.parse(local);
        if (!retry || retry.local!==local || retry.base!==head.revision) retry={local,base:head.revision,id:crypto.randomUUID()};
        const response=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json','X-INTA-CSRF':session.csrfToken,'Idempotency-Key':retry.id},
          body:JSON.stringify({schema:1,owner:session.user.id,base:head.revision,value}),signal:AbortSignal.timeout(12000)});
        if (response.status===409) {head=null;throw Error('Account or version changed. Both copies remain available. Check versions before choosing again.');}
        if (!response.ok) throw Error('Could not confirm the save. Your browser copy is available. Retry saving.');
        const saved=await response.json();head=saved;retry=null;
        status.textContent='Saved account version '+saved.revision+' at '+new Date(saved.savedAt).toLocaleString()+'.';
      } else {
        const remote=await read(action==='load'?revision.value:'');
        if (localStorage.getItem(key)!==local) throw Error('Your browser save changed. Retry the restore.');
        let original;
        if (action==='undo') {
          if (localStorage.getItem(undo)===null) throw Error('There is no previous browser copy for this account.');
          original=JSON.parse(localStorage.getItem(undo));
        } else {
          if (!remote.revision) throw Error('This account has no version to restore.');
          original=remote.value===null?null:JSON.stringify(remote.value);
        }
        localStorage.setItem(undo,JSON.stringify(local));
        if (original===null) localStorage.removeItem(key); else localStorage.setItem(key,original);
        window.dispatchEvent(new StorageEvent('storage',{key,newValue:original,oldValue:local}));
        status.textContent='Browser copy restored. Reopen the feature to use it.';
      }
    } catch (error) {status.textContent=error.message;}
    finally {controls.forEach(control=>control.disabled=false);}
  }
  select.onchange=()=>{head=null;retry=null;revision.value='';void run('check');};
  host.addEventListener('click',event=>{const action=event.target.closest('[data-do]')?.dataset.do;if(action)void run(action);});
  void run('check');
}
