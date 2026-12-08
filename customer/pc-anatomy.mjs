import {BUILD_SLOTS, getBuildPart} from './pc-builder-catalog.mjs';

const entry = new URL('./flagship/pc-anatomy/index.html', import.meta.url);
const component = {case:'pc-case',motherboard:'motherboard',cpu:'cpu',memory:'ram',gpu:'gpu',bootStorage:'m2-ssd',powerSupply:'power-supply',cooler:'cpu-cooler'};

export function mountAnatomy(root, initial = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  root.innerHTML = `<details><summary>Inspect the 3D hardware</summary>
    <p data-anatomy-build></p><label>View <select aria-label="3D hardware view"></select></label>
    <label><input type="checkbox"> Explode tower</label>
    <p>PC Anatomy uses credited reference geometry. Exact dimensions and fit depend on the selected part.</p>
    <div data-anatomy-view></div>
    <a href="https://github.com/brickshow/pc-anatomy/tree/f73dce974db8f6c7ca4c0244d855c4f472557289" target="_blank" rel="noopener">PC Anatomy source</a>
    <a data-credits hidden target="_blank" rel="noopener">Model credits</a></details>`;
  const details = root.querySelector('details'), select = root.querySelector('select');
  const explode = root.querySelector('input'), view = root.querySelector('[data-anatomy-view]');
  const credits = root.querySelector('[data-credits]');
  credits.href = new URL('./credits.txt',entry);
  let state = initial, frame = null, generation = 0;
  function update(next) {
    state = next;
    const value = select.value;
    select.replaceChildren();
    const option = (value,label) => select.add(new win.Option(label,value));
    option('tower','Assembled tower');
    for (const [key,label] of Object.entries(BUILD_SLOTS)) {
      const part = getBuildPart(state.build?.parts?.[key]);
      option(key, part ? label+' · '+part.name : label);
    }
    option('assembly','Step-by-step assembly guide');
    if ([...select.options].some(item => item.value === value)) select.value = value;
    root.querySelector('[data-anatomy-build]').textContent = state.build?.name || 'Reference tower';
    send();
  }
  function send() {
    const missing = state.build ? Object.keys(BUILD_SLOTS).filter(key=>!state.build.parts?.[key]) : [];
    frame?.contentWindow?.postMessage({type:'inta:anatomy',explode:explode.checked,missing:[...missing,...(state.disconnected || [])]},entry.origin);
  }
  function ready(event) {
    if (event.origin === entry.origin && event.source === frame?.contentWindow && event.data?.type === 'inta:anatomy-ready') send();
  }
  async function load() {
    const id = ++generation;
    frame = null;
    view.replaceChildren();
    if (!details.open) return;
    view.textContent = 'Loading PC Anatomy…';
    try {
      const response = await win.fetch(entry,{method:'HEAD'});
      if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error();
      if (generation !== id) return;
      const url = new URL(entry);
      if (select.value === 'assembly') url.searchParams.set('assembly','1');
      else url.searchParams.set('part',component[select.value] || 'pc-case');
      frame = doc.createElement('iframe');
      frame.title = 'PC Anatomy · '+select.selectedOptions[0].text;
      frame.style.cssText = 'border:0;width:100%;height:min(72vh,740px);min-height:350px';
      frame.src = url.href;
      frame.referrerPolicy = 'same-origin';
      credits.hidden = false;
      view.replaceChildren(frame);
    } catch {
      if (generation !== id) return;
      const fallback = doc.createElement('a');
      fallback.href = 'https://pc-anatomy.brickshow.site/'+(select.value === 'assembly' ? 'assembly' : 'explore');
      fallback.textContent = 'Open the original PC Anatomy workspace';
      fallback.target = '_blank'; fallback.rel = 'noopener';
      view.replaceChildren('Local 3D assets are unavailable. ',fallback);
    }
  }
  win.addEventListener('message',ready);
  details.addEventListener('toggle',load);
  select.addEventListener('change',load);
  explode.addEventListener('change',send);
  update(initial);
  return {update,destroy() {
    generation++;
    win.removeEventListener('message',ready);
    root.replaceChildren();
    frame = null;
  }};
}
