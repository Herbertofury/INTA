const status = document.getElementById('status');
const canvas = document.getElementById('canvas');
const keys = {
  left: ['z', 'KeyZ', 90], right: ['/', 'Slash', 191], launch: [' ', 'Space', 32], new: ['F2', 'F2', 113],
};
let booted = false;
let playing = false;
let sound = false;
let announcedLaunch = false;
let launchHeldSince = 0;
const down = new Set();
function tell(type) {
  if (parent !== window) parent.postMessage({type}, location.origin);
}
function key(action, pressed) {
  if (!Object.hasOwn(keys, action) || down.has(action) === pressed) return;
  const [key, code, keyCode] = keys[action];
  if (pressed) down.add(action);
  else down.delete(action);
  canvas.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup',
    {key, code, keyCode, which:keyCode, bubbles:true, cancelable:true}));
}
function audio() {
  const context = Module.SDL2?.audioContext;
  if (!context || context.state === 'closed') return;
  const wanted = sound && playing ? 'running' : 'suspended';
  if (context.state !== wanted) void (wanted === 'running' ? context.resume() : context.suspend()).catch(() => {});
}
function setPlaying(next) {
  if (!booted || playing === next) return;
  playing = next;
  if (!next) {
    for (const action of down) key(action, false);
    launchHeldSince = 0;
  }
  if (playing) Module.resumeMainLoop?.();
  else Module.pauseMainLoop?.();
  audio();
}
function start() {
  announcedLaunch = false;
  launchHeldSince = 0;
  setPlaying(true);
  key('new', true);
  key('new', false);
  tell('inta:cadet-start');
}
var Module = {
  canvas,
  setStatus(message) { status.hidden = !message; status.textContent = message; },
  onAbort() { tell('inta:cadet-error'); },
  onRuntimeInitialized() {
    // Emscripten calls this before main installs the SDL main loop.
    setTimeout(() => {
      booted = true;
      playing = true;
      setPlaying(false);
      tell('inta:cadet-ready');
    }, 0);
  },
  preMainLoop: audio,
};
addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== parent || !event.data || !booted) return;
  const {type, value, pressed} = event.data;
  if (type === 'inta:cadet-playing') setPlaying(value === true && !document.hidden);
  else if (type === 'inta:cadet-sound') { sound = value === true; audio(); }
  else if (type === 'inta:cadet-new') start();
  else if (type === 'inta:cadet-key' && playing && value !== 'new') key(value, pressed === true);
});
addEventListener('keydown', event => {
  if (playing && event.code === 'Space' && !event.repeat) launchHeldSince = performance.now();
});
addEventListener('keyup', event => {
  if (playing && !announcedLaunch && event.code === 'Space' && launchHeldSince &&
      performance.now() - launchHeldSince >= 80) {
    announcedLaunch = true;
    tell('inta:cadet-launch');
  }
});
canvas.addEventListener('keydown', event => {
  if (['Space','ArrowLeft','ArrowRight','KeyZ','Slash','F2'].includes(event.code)) event.preventDefault();
  if (event.code === 'F2' && playing && !event.repeat && event.isTrusted) tell('inta:cadet-start');
});
document.addEventListener('visibilitychange', () => { if (document.hidden) setPlaying(false); });
window.render_game_to_text = () => JSON.stringify({booted, playing, inputs: [...down], sound});
