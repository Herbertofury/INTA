const entry = new URL('./open-cadet/index.html', import.meta.url);

export function mountOpenCadet(host, {settings, react}) {
  host.innerHTML = `<section class="open-cadet" aria-label="Open Cadet pinball">
    <div class="inta-arcade-intro"><div><h3>Open Cadet<span>.</span></h3><p>Space Cadet pinball with the Open Cadet table.</p></div></div>
    <div class="open-cadet-slot"></div>
    <div class="open-cadet-controls" role="group" aria-label="Open Cadet controls">
      <button type="button" data-cadet-start>Play Open Cadet</button>
      <button type="button" data-cadet-pause hidden>Pause</button>
      <button type="button" data-cadet-key="left" hidden>Left flipper</button>
      <button type="button" data-cadet-key="launch" hidden>Launch</button>
      <button type="button" data-cadet-key="right" hidden>Right flipper</button>
      <button type="button" data-cadet-focus hidden>Focus table</button>
    </div>
    <p data-cadet-status role="status">Hold Space to charge the plunger. Use Z and / for the flippers.</p>
    <p class="open-cadet-credits"><a href="https://github.com/andrewnakas/open-cadet" target="_blank" rel="noopener">Open Cadet table credits</a> ·
      <a href="https://github.com/k4zmu2a/SpaceCadetPinball" target="_blank" rel="noopener">SpaceCadetPinball engine</a></p>
  </section>`;
  const start = host.querySelector('[data-cadet-start]');
  const pauseButton = host.querySelector('[data-cadet-pause]');
  const status = host.querySelector('[data-cadet-status]');
  const slot = host.querySelector('.open-cadet-slot');
  const win = host.ownerDocument.defaultView;
  const cleanup = new AbortController();
  const signal = cleanup.signal;
  let frame, loadTimeout, prefs = settings;
  let ready = false, playing = false;
  const held = new Map();
  const send = (type, value, extra = {}) => frame?.contentWindow?.postMessage({type, value, ...extra}, entry.origin);
  function pause() {
    for (const key of held.values()) send('inta:cadet-key', key, {pressed:false});
    held.clear();
    playing = false;
    send('inta:cadet-playing', false);
    pauseButton.textContent = 'Resume';
  }
  function focusTable() {
    frame?.contentWindow?.focus();
    frame?.contentDocument?.querySelector('canvas')?.focus({preventScroll:true});
  }
  function resume() {
    playing = true;
    send('inta:cadet-playing', true);
    pauseButton.textContent = 'Pause';
    focusTable();
  }
  function startGame() {
    resume();
    send('inta:cadet-new');
  }
  start.addEventListener('click', () => {
    if (ready) { startGame(); return; }
    start.disabled = true;
    frame = host.ownerDocument.createElement('iframe');
    frame.title = 'Open Cadet pinball table';
    frame.src = entry.href;
    slot.replaceChildren(frame);
    status.textContent = 'Loading the Open Cadet table…';
    loadTimeout = win.setTimeout(failed, 25000);
  }, {signal});
  function failed() {
    win.clearTimeout(loadTimeout);
    frame?.remove();
    frame = undefined;
    start.disabled = false;
    status.textContent = 'The table could not load. Try again or play Packet Pinball.';
  }
  win.addEventListener('message', event => {
    if (event.source !== frame?.contentWindow || event.origin !== entry.origin) return;
    if (event.data?.type === 'inta:cadet-error') failed();
    if (event.data?.type === 'inta:cadet-ready') {
      win.clearTimeout(loadTimeout);
      ready = true;
      start.disabled = false;
      start.textContent = 'New game';
      for (const button of host.querySelectorAll('.open-cadet-controls button')) button.hidden = false;
      send('inta:cadet-sound', prefs.sound === true);
      status.textContent = 'Hold Space or Launch, then release. Use Z and / or the flipper buttons.';
      if (!host.hidden && !host.closest('[hidden]')) startGame();
    }
    if (event.data?.type === 'inta:cadet-start' && playing) react('start');
    if (event.data?.type === 'inta:cadet-launch' && playing) react('launch');
  }, {signal});
  pauseButton.addEventListener('click', () => playing ? pause() : resume(), {signal});
  host.querySelector('[data-cadet-focus]').addEventListener('click', focusTable, {signal});
  host.ownerDocument.addEventListener('visibilitychange', () => {
    if (host.ownerDocument.hidden) pause();
  }, {signal});
  for (const button of host.querySelectorAll('[data-cadet-key]')) {
    const key = button.dataset.cadetKey;
    button.addEventListener('pointerdown', event => {
      if (!playing || event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      held.set(event.pointerId,key);
      send('inta:cadet-key', key, {pressed:true});
    }, {signal});
    const release = event => {
      if (!held.delete(event.pointerId)) return;
      send('inta:cadet-key', key, {pressed:false});
    };
    for (const type of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(type, release, {signal});
    for (const type of ['keydown','keyup']) button.addEventListener(type, event => {
      if (!playing || !['Enter',' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
      send('inta:cadet-key', key, {pressed:type === 'keydown'});
    }, {signal});
    button.addEventListener('blur', () => send('inta:cadet-key', key, {pressed:false}), {signal});
  }
  return {pause, setSettings(next) {prefs = next; send('inta:cadet-sound', prefs.sound === true);},
    destroy() {pause(); cleanup.abort(); win.clearTimeout(loadTimeout); frame?.remove();}};
}
