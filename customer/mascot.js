/* INTA companion — a dependency-free browser adapter for the shared Agent actions.
 * Original renderer and service UI. Sprite data provenance: assets/mascots/provenance.json.
 * No CDN, tracking, background requests, or page-wide animation loop.
 */

export const CHARACTERS = Object.freeze([
  { id: 'clippy', name: 'Clippy', description: 'The familiar paperclip' },
  { id: 'merlin', name: 'Merlin', description: 'A little everyday magic' },
  { id: 'rover', name: 'Rover', description: 'Your curious search companion' },
  { id: 'links', name: 'Links', description: 'A cat with good intentions' },
  { id: 'peedy', name: 'Peedy', description: 'A very helpful parrot' },
  { id: 'rocky', name: 'Rocky', description: 'A loyal desktop friend' },
  { id: 'genie', name: 'Genie', description: 'A wish for simpler technology' },
  { id: 'genius', name: 'Genius', description: 'A familiar thoughtful face' },
  { id: 'f1', name: 'F1', description: 'A friendly little robot' },
  { id: 'bonzi', name: 'Bonzi', description: 'The classic purple character' },
]);

// Distinct delivery profiles for the browser's installed, on-device speech voices.
// These tune pacing and voice selection; they never upload text to a speech provider.
export const CHARACTER_PERSONAS = Object.freeze({
  clippy: Object.freeze({ greeting: 'Oh! Hello. I was just about to suggest a little help. What are we working on?', rate: 0.98, pitch: 1.12, voiceHints: ['zira', 'samantha', 'aria', 'jenny'] }),
  merlin: Object.freeze({ greeting: 'Ah, welcome. Shall we make a little computer trouble disappear?', rate: 0.88, pitch: 0.92, voiceHints: ['david', 'daniel', 'guy', 'alex'] }),
  rover: Object.freeze({ greeting: 'Woof! Ready to sniff out what is going wrong?', rate: 0.94, pitch: 1.08, voiceHints: ['david', 'mark', 'alex'] }),
  links: Object.freeze({ greeting: 'Well hello there. Shall we have a look around?', rate: 0.9, pitch: 1.16, voiceHints: ['samantha', 'zira', 'aria'] }),
  peedy: Object.freeze({ greeting: 'Hey there, friend! Let’s get that computer flying again!', rate: 1.08, pitch: 1.2, voiceHints: ['zira', 'aria', 'jenny'] }),
  rocky: Object.freeze({ greeting: 'Good to see you. I am here whenever you need a hand.', rate: 0.9, pitch: 0.84, voiceHints: ['david', 'guy', 'mark'] }),
  genie: Object.freeze({ greeting: 'Your wish for a little less computer trouble is my command.', rate: 0.94, pitch: 1.02, voiceHints: ['samantha', 'daniel', 'alex'] }),
  genius: Object.freeze({ greeting: 'Excellent. Let us investigate this properly, one step at a time.', rate: 0.92, pitch: 0.96, voiceHints: ['daniel', 'david', 'alex'] }),
  f1: Object.freeze({ greeting: 'Systems ready! Tell me what needs attention.', rate: 1.04, pitch: 1.04, voiceHints: ['guy', 'david', 'aria'] }),
  bonzi: Object.freeze({ greeting: 'Hey hey! Your friendly purple helper reporting for duty.', rate: 1.02, pitch: 1.1, voiceHints: ['david', 'mark', 'alex'] })
});
export function characterPersona(character) {
  return CHARACTER_PERSONAS[String(character || '').toLowerCase()] || CHARACTER_PERSONAS.clippy;
}

const DEFAULTS = Object.freeze({ enabled: true, character: 'clippy', motion: true, voice: false, sounds: false, hints: true });
const ACTIONS = Object.freeze([
  ['schedule', 'Schedule a visit', 'Choose remote help or an on-site visit.'],
  ['call', 'Call INTA', 'Open your phone app to call 720-621-9202.'],
  ['email', 'Email INTA', 'Open a message to herb@intacomputerservices.com.'],
  ['tour', 'Show me around', 'Take a short tour of the website.'],
  ['games', 'Take a play break', 'Open the arcade. Your work stays right here.'],
]);
const CONTEXT = Object.freeze({
  home: ['Make yourself at home. Need a hand with your computer?', 'Wave'],
  services: ['Pick the problem that sounds familiar. We’ll help with the next step.', 'Explain'],
  schedule: ['Tell us what is happening and when works for you. You can review everything first.', 'Writing'],
  contact: ['A real person is one call or email away.', 'SendMail'],
  games: ['A small break can do wonders. Pick a game and make yourself at home.', 'Pleased'],
  account: ['Your support details should be easy to find and private to you.', 'Explain'],
  success: ['Nicely done! Keep your confirmation handy.', 'Congratulate'],
  remote: ['Only start a remote session when you are speaking with your technician.', 'Explain'],
});
const CONTEXT_IDS = Object.freeze({ home: 0, services: 1, schedule: 2, contact: 3, games: 4, account: 5, success: 6, remote: 7 });
const ANIMATION_IDS = ['', 'Wave', 'Explain', 'Writing', 'SendMail', 'Pleased', 'Congratulate'];
const ACTION_IDS = Object.freeze({ schedule: 1, contact: 2, games: 3, tour: 4, email: 5, call: 6 });
const REQUEST_EVENTS = Object.freeze({ reset: 0, edit: 1, review: 2, open: 3, confirm: 4, fail: 5 });
const REQUEST_STATES = ['idle', 'draft', 'reviewed', 'opened', 'confirmed', 'error'];

// Compatibility adapter for browsers without WebAssembly. The native crate is the
// canonical decision implementation; the cross-runtime verifier protects parity.
export const COMPANION_COMPATIBILITY = Object.freeze({
  inta_companion_abi: () => 1,
  inta_companion_should_animate: flags => Number((flags & 15) === 15 && (flags & 16) === 0),
  inta_companion_frame_duration: ms => ms === 0 ? 100 : Math.max(16, Math.min(2500, ms)),
  inta_companion_continue_frame: (index, count, steps, elapsed) => Number(index < count && steps <= 400 && elapsed <= 12000),
  inta_companion_context_animation: context => [1, 2, 3, 4, 5, 2, 6, 2][context] || 2,
  inta_companion_action: action => action >= 1 && action <= 6 ? action : 0,
  inta_companion_request_transition: (state, event) => {
    if (state > 5) return 0;
    if (event === 0) return 0;
    if (event === 1) return 1;
    if (event === 2 && (state === 1 || state === 2)) return 2;
    if (event === 3 && (state === 2 || state === 3)) return 3;
    if (event === 4 && state === 3) return 4;
    return event === 5 ? 5 : state;
  },
});
let behaviorCorePromise;
async function loadBehaviorCore() {
  if (typeof WebAssembly === 'undefined') return { core: COMPANION_COMPATIBILITY, runtime: 'javascript-compatibility' };
  if (!behaviorCorePromise) behaviorCorePromise = (async () => {
    try {
      const response = await fetch(new URL('./assets/mascots/companion-core.wasm', import.meta.url));
      if (!response.ok) throw new Error('Behavior core unavailable');
      const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
      const core = instance.exports;
      if (core.inta_companion_abi() !== 1 || Object.keys(COMPANION_COMPATIBILITY).some(key => typeof core[key] !== 'function')) throw new Error('Behavior core ABI mismatch');
      return { core, runtime: 'rust-wasm' };
    } catch { return { core: COMPANION_COMPATIBILITY, runtime: 'javascript-compatibility' }; }
  })();
  return behaviorCorePromise;
}

export function normalizeCompanionSettings(value = {}) {
  const settings = { ...DEFAULTS, ...value };
  settings.character = String(settings.character).toLowerCase() === 'custom' ? 'custom' : CHARACTERS.some(c => c.id === String(settings.character).toLowerCase()) ? String(settings.character).toLowerCase() : 'clippy';
  for (const key of ['enabled', 'motion', 'voice', 'sounds', 'hints']) settings[key] = settings[key] !== false;
  settings.voice = value.voice === true;
  settings.sounds = value.sounds === true;
  return settings;
}

/** Resolve a real frame branch. The renderer additionally bounds looping animation data. */
export function nextFrameIndex(frame, index, random = Math.random(), exiting = false) {
  if (exiting && Number.isInteger(frame.exitBranch)) return frame.exitBranch;
  let weight = Math.max(0, Math.min(0.999999, random)) * 100;
  for (const branch of frame.branching?.branches || []) {
    if (weight < branch.weight) return branch.frameIndex;
    weight -= branch.weight;
  }
  return index + 1;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const dataCache = new Map();
async function characterData(character) {
  if (!dataCache.has(character)) {
    const pending = fetch(new URL(`./assets/mascots/${character}/agent.json`, import.meta.url)).then(response => {
      if (!response.ok) throw new Error('Character data could not be loaded.');
      return response.json();
    }).catch(error => { dataCache.delete(character); throw error; });
    dataCache.set(character, pending);
  }
  return dataCache.get(character);
}

/**
 * Mount one assistant into an existing element. No globals or private extension code.
 * onAction(action) receives schedule/contact/games/tour/email/call; if absent a bubbling
 * `inta:action` CustomEvent carries `{ action, source: 'companion' }`.
 * Settings changes emit `inta:companion-settings` with the complete settings object.
 */
export function mountMascot({ container, onAction, settings: initial = {} } = {}) {
  if (!container?.append) throw new TypeError('mountMascot requires a container element.');
  let settings = normalizeCompanionSettings(initial);
  let core = COMPANION_COMPATIBILITY, runtime = 'javascript-compatibility', requestState = 0;
  let dead = false, paused = false, generation = 0, playbackEpoch = 0, animationTimer = null, audio = null, speech = null;
  let data = null, current = null, frameIndex = 0, frameSteps = 0, started = 0;
  let customModel = null, customImageCanvases = [], customSoundUrls = [], customCanvas = null, customMouthType = 0;
  let inView = true, userInteracted = false, lastHint = '', hintTimer = null;
  let currentContext = 'home', finishAnimation = null, actionMenuOpen = false;
  let soundData = null, soundPromise = null, offset = { x: 0, y: 0 }, drag = null, dragged = false;
  const removers = [], abort = new AbortController();
  const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const root = element('section', 'inta-companion');
  root.setAttribute('aria-label', 'INTA website companion');
  root.dataset.character = settings.character;
  root.dataset.runtime = runtime;
  root.dataset.requestState = 'idle';
  const header = element('div', 'companion-heading');
  header.append(element('span', 'companion-eyebrow', 'A familiar face'));
  const menuButton = element('button', 'companion-menu-toggle', 'More');
  menuButton.type = 'button'; menuButton.title = 'Contact INTA, play, or customize your companion.';
  menuButton.setAttribute('aria-haspopup', 'menu'); menuButton.setAttribute('aria-expanded', 'false');
  header.append(menuButton);
  const scene = element('div', 'companion-scene');
  const speechBubble = element('div', 'companion-bubble');
  speechBubble.setAttribute('role', 'status'); speechBubble.setAttribute('aria-live', 'polite');
  const bubbleText = element('p', 'companion-message', 'Welcome in. I can help you find your way.');
  const bubbleActions = element('div', 'companion-bubble-actions');
  for (const [action, label] of [['schedule', 'Get help'], ['tour', 'Show me around']]) {
    const button = element('button', '', label); button.type = 'button'; button.dataset.action = action;
    bubbleActions.append(button);
  }
  speechBubble.append(bubbleText, bubbleActions);
  const actor = element('button', 'companion-actor'); actor.type = 'button';
  actor.setAttribute('aria-label', 'Talk with Clippy');
  actor.title = 'Click to say hello. Right-click or press Shift+F10 for shortcuts. Drag to move.';
  const sprite = element('span', 'companion-sprite'); sprite.setAttribute('aria-hidden', 'true');
  actor.append(sprite);
  const loading = element('span', 'companion-loading', 'Waking up…'); actor.append(loading);
  const floor = element('span', 'companion-floor'); floor.setAttribute('aria-hidden', 'true');
  scene.append(floor, actor, speechBubble);
  const footer = element('div', 'companion-footer');
  const label = element('label', 'companion-character-label', 'Your companion');
  const select = element('select', 'companion-character'); select.setAttribute('aria-label', 'Choose your companion');
  select.title = 'Choose a classic character. Only the selected character loads.';
  for (const c of CHARACTERS) { const option = element('option', '', c.name); option.value = c.id; select.append(option); }
  label.append(select);
  const wave = element('button', 'companion-wave', 'Say hello'); wave.type = 'button';
  wave.title = 'Give your companion a wave.';
  footer.append(label, wave);
  const menu = element('div', 'companion-menu'); menu.hidden = true; menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Companion shortcuts');
  for (const [action, labelText, description] of ACTIONS) {
    const item = action === 'email' || action === 'call' ? element('a', '', labelText) : element('button', '', labelText);
    if (item.tagName === 'A') item.href = action === 'email' ? 'mailto:herb@intacomputerservices.com' : 'tel:+17206219202';
    else item.type = 'button';
    item.dataset.action = action; item.title = description; item.setAttribute('role', 'menuitem'); menu.append(item);
  }
  const separator = element('div', 'companion-menu-rule'); separator.setAttribute('role', 'separator'); menu.append(separator);
  for (const [key, text] of [['motion', 'Character animation'], ['voice', 'Read speech aloud'], ['sounds', 'Character sounds'], ['hints', 'Helpful hints']]) {
    const item = element('button', '', text); item.type = 'button'; item.dataset.setting = key;
    item.setAttribute('role', 'menuitemcheckbox'); item.setAttribute('aria-checked', String(settings[key]));
    item.title = key === 'voice' ? 'Use an available local browser voice after you interact. Voice availability varies by device.' : `Turn ${text.toLowerCase()} on or off.`;
    menu.append(item);
  }
  const hide = element('button', '', 'Hide companion'); hide.type = 'button'; hide.dataset.setting = 'enabled'; hide.setAttribute('role', 'menuitem');
  hide.title = 'Turn off the companion. You can bring it back in site settings.'; menu.append(hide);
  root.append(header, scene, footer, menu); container.append(root);

  function on(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    removers.push(() => target.removeEventListener(event, handler, options));
  }
  function active() {
    const flags = (settings.enabled && !dead ? 1 : 0) | (settings.motion && !paused ? 2 : 0) | (!document.hidden ? 4 : 0) | (inView ? 8 : 0) | (reduced.matches ? 16 : 0);
    return Boolean(core.inta_companion_should_animate(flags));
  }
  function clearTimers() {
    clearTimeout(animationTimer); animationTimer = null;
    clearTimeout(hintTimer); hintTimer = null;
  }
  function stopAudio() {
    if (audio) { audio.pause(); audio = null; }
    if (speech && typeof speechSynthesis !== 'undefined') { speechSynthesis.cancel(); speech = null; }
  }
  function stop() {
    playbackEpoch++;
    clearTimers(); stopAudio(); current = null;
    if (finishAnimation) { const done = finishAnimation; finishAnimation = null; done(false); }
    root.dataset.animating = 'false';
  }
  function draw(frame) {
    if (settings.character === 'custom' && customModel && customCanvas) {
      const c=customCanvas.getContext('2d'); c.clearRect(0,0,customCanvas.width,customCanvas.height);
      for(const layer of frame?.images||[]){const image=customImageCanvases[layer[0]];if(image)c.drawImage(image,layer[1],layer[2]);}
      for(const overlay of frame?.mouth?.overlays||[]){const image=customImageCanvases[overlay.imageIndex];if(image&&overlay.type===customMouthType)c.drawImage(image,overlay.x,overlay.y);}
      root.dataset.frame=String(frameIndex);return;
    }
    const images = frame?.images || [];
    for (let i = 0; i < sprite.children.length; i++) {
      const layer = sprite.children[i], image = images[i];
      layer.style.display = image ? 'block' : 'none';
      if (image) layer.style.backgroundPosition = `${-image[0]}px ${-image[1]}px`;
    }
    root.dataset.frame = `${frameIndex}`;
  }
  function restingFrame() {
    if (!data) return;
    const resting = data.animations.RestPose?.frames || data.animations.Show?.frames || [];
    const frame = [...resting].reverse().find(item => item.images?.length) || Object.values(data.animations).flatMap(a => a.frames).find(item => item.images?.length);
    if (frame) draw(frame);
  }
  async function playSound(sound) {
    if (!settings.sounds || !userInteracted || !active() || !current || !sound) return;
    if(settings.character==='custom'){const source=customSoundUrls[Number(sound)];if(source){if(audio)audio.pause();audio=new Audio(source);audio.volume=.22;audio.play().catch(()=>{});}return;}
    const token = generation, epoch = playbackEpoch;
    if (!soundData) {
      try {
        if (!soundPromise) soundPromise = fetch(new URL(`./assets/mascots/${settings.character}/sounds.json`, import.meta.url), { signal: abort.signal }).then(response => response.ok ? response.json() : null);
        const result = await soundPromise;
        if (dead || token !== generation || epoch !== playbackEpoch || !current) return;
        soundData = result;
      } catch { soundPromise = null; return; }
    }
    if (!active() || !current || !settings.sounds || token !== generation || epoch !== playbackEpoch || !soundData?.[sound]) return;
    if (audio) audio.pause();
    audio = new Audio(soundData[sound]); audio.volume = 0.22;
    audio.play().catch(() => {});
  }
  function finish() {
    playbackEpoch++;
    clearTimeout(animationTimer); animationTimer = null; current = null;
    root.dataset.animating = 'false'; restingFrame();
    if (finishAnimation) { const done = finishAnimation; finishAnimation = null; done(true); }
  }
  function step() {
    if (!active() || !current) { stop(); restingFrame(); return; }
    if (frameIndex < 0 || !core.inta_companion_continue_frame(frameIndex, current.frames.length, frameSteps, Math.floor(performance.now() - started))) { finish(); return; }
    const frame = current.frames[frameIndex];
    draw(frame); playSound(frame.sound); frameSteps++;
    // Exit persistent poses on their authored exit branch; bound any source loops.
    const exiting = frameSteps > current.frames.length * 2 || performance.now() - started > 6000;
    const next = nextFrameIndex(frame, frameIndex, Math.random(), exiting);
    animationTimer = setTimeout(() => { frameIndex = next; step(); }, core.inta_companion_frame_duration(Math.max(0, Math.floor(Number(frame.duration) || 0))));
  }
  function play(name) {
    stop();
    if (!data || !settings.enabled || dead) return Promise.resolve(false);
    const candidates = Array.isArray(name) ? name : [name];
    let selected = candidates.find(candidate => data.animations[candidate]);
    if (!selected && settings.character === 'custom' && customModel) {
      const aliases = {
        Greeting: ['Greeting','Greet','Wave','GestureRight'],
        Wave: ['Greet','Greeting','Wave','GestureRight'],
        Explain: ['Speaking','Explain','Speak'],
        Acknowledge: ['Acknowledge','Greet','GestureRight'],
        Idle: ['IdlingLevel1','IdlingLevel2','IdlingLevel3','Idle','RestPose'],
        RestPose: ['IdlingLevel1','IdlingLevel2','RestPose','Idle'],
        Show: ['Showing','Show'],
        Hide: ['Hiding','Hide'],
        Look: ['LookLeft','LookRight','LookUp','LookDown'],
        Gesture: ['GestureRight','GestureLeft','GestureUp','GestureDown']
      };
      const stateNames = candidates.flatMap(candidate => aliases[candidate] || [candidate]);
      const stateKey = Object.keys(customModel.states || {}).find(key => stateNames.some(name => key.toLowerCase() === name.toLowerCase()));
      const stateAnimations = stateKey ? customModel.states[stateKey] : [];
      selected = stateAnimations.find(candidate => data.animations[candidate]) ||
        Object.keys(data.animations).find(candidate => stateNames.some(name => candidate.toLowerCase() === name.toLowerCase())) ||
        Object.keys(data.animations).find(candidate => /idle|rest/i.test(candidate));
    }
    if (!selected || !active()) { restingFrame(); return Promise.resolve(false); }
    current = data.animations[selected]; frameIndex = 0; frameSteps = 0; started = performance.now();
    root.dataset.animation = selected; root.dataset.animating = 'true';
    const finished = new Promise(resolve => { finishAnimation = resolve; }); step(); return finished;
  }
  function speak(text, animation = 'Explain') {
    if (dead || !settings.enabled) return;
    const message = String(text).trim().slice(0, 500);
    bubbleText.textContent = message; speechBubble.hidden = false;
    if (animation) play([animation, 'Explain', 'Acknowledge']);
    if (settings.voice && userInteracted && !paused && inView && !document.hidden && typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined') {
      speech = new SpeechSynthesisUtterance(message);
      const persona = characterPersona(settings.character);
      const localVoices = speechSynthesis.getVoices().filter(voice => voice.localService && /^en\b/.test(voice.lang));
      const preferredVoice = localVoices.find(voice => persona.voiceHints.some(hint => voice.name.toLowerCase().includes(hint)));
      const localVoice = preferredVoice || localVoices[0];
      if (localVoice) {
        speech.voice = localVoice; speech.rate = persona.rate; speech.pitch = persona.pitch;
        if(settings.character==='custom'){
          speech.onstart=()=>{customMouthType=2;if(current)draw(current.frames[frameIndex]);};
          speech.onboundary=event=>{customMouthType=(event.name==='word'&&customMouthType===2)?6:2;if(current)draw(current.frames[frameIndex]);};
          speech.onend=speech.onerror=()=>{customMouthType=0;if(current)draw(current.frames[frameIndex]);};
        }
        speechSynthesis.speak(speech);
      }
      else speech = null; // Avoid silently sending text to a remote voice service.
    }
  }
  function dispatch(action) {
    if (!core.inta_companion_action(ACTION_IDS[action] || 0)) return;
    if (action === 'schedule') setRequestState('edit');
    closeMenu();
    if (onAction) onAction(action);
    else root.dispatchEvent(new CustomEvent('inta:action', { bubbles: true, detail: { action, source: 'companion' } }));
  }
  function closeMenu(returnFocus = false) {
    if (!actionMenuOpen) return;
    menu.hidden = true; actionMenuOpen = false; menuButton.setAttribute('aria-expanded', 'false');
    if (returnFocus) menuButton.focus();
  }
  function openMenu() {
    menu.hidden = false; actionMenuOpen = true; menuButton.setAttribute('aria-expanded', 'true');
    menu.querySelector('[role="menuitem"]')?.focus();
  }
  async function loadCharacter() {
    stop(); const token = ++generation; soundData = null; soundPromise = null;
    const character = settings.character, name = character === 'custom' ? (customModel?.info?.name || 'Your Agent') : CHARACTERS.find(c => c.id === character)?.name || 'Clippy';
    if(character==='custom'&&!customModel){settings.character='clippy';return loadCharacter();}
    select.value = character; root.dataset.character = character; loading.hidden = false; loading.textContent = 'Waking up…';
    actor.setAttribute('aria-label', `Talk with ${name}`); sprite.replaceChildren(); data = null;
    if (!settings.enabled) return;
    loadBehaviorCore().then(result => { if (!dead) { core = result.core; runtime = result.runtime; root.dataset.runtime = runtime; } });
    try {
      let result,image;
      if(character==='custom'){
        result={framesize:[customModel.info.width,customModel.info.height],overlayCount:1,animations:Object.fromEntries(customModel.animations.map(animation=>[animation.name,{frames:animation.frames.map(frame=>({duration:Math.max(1,frame.durationMs/10),images:frame.images.map(layer=>[layer.imageIndex,layer.x,layer.y]),branching:{branches:frame.branches.map(branch=>({frameIndex:branch.frameIndex,weight:branch.probability}))},exitBranch:frame.exitFrame,sound:frame.soundIndex===undefined?null:String(frame.soundIndex),mouth:frame.mouth}))}]))}; image=null;
      }else{result=await characterData(character);image=new Image();image.src=new URL(`./assets/mascots/${character}/map.png`,import.meta.url).href;await image.decode();}
      if (dead || token !== generation || !settings.enabled) return;
      data = result;
      const [width, height] = data.framesize;
      const scale = Math.min(1.5, 150 / width, 142 / height);
      actor.style.width = `${width * scale}px`; actor.style.height = `${height * scale}px`;
      actor.style.marginLeft = `${-width * scale / 2}px`;
      sprite.style.width = `${width}px`; sprite.style.height = `${height}px`;
      sprite.style.transform = `scale(${scale})`;
      if(character==='custom'){
        customCanvas=element('canvas','companion-custom-canvas');customCanvas.width=width;customCanvas.height=height;
        const customScale=Math.min(1.5,150/width,142/height);
        customCanvas.style.width=`${width*customScale}px`;customCanvas.style.height=`${height*customScale}px`;
        actor.style.width=`${width*customScale}px`;actor.style.height=`${height*customScale}px`;actor.style.marginLeft=`${-width*customScale/2}px`;
        sprite.replaceChildren(customCanvas);
      }else{
        customCanvas=null;
        for(let i=0;i<Math.max(1,data.overlayCount);i++){
          const layer=element('span','companion-sprite-layer');
          layer.style.width=`${width}px`;layer.style.height=`${height}px`;layer.style.backgroundImage=`url("${image.src}")`;
          sprite.append(layer);
        }
      }
      loading.hidden = true; restingFrame();
      root.dataset.loaded = 'true'; root.dataset.animations = String(Object.keys(data.animations).length);
      speak(character==='custom'?`Hello from ${name}! I’m ready to help you explore INTA.`:characterPersona(character).greeting, 'Greeting');
    } catch {
      if (dead || token !== generation) return;
      root.dataset.loaded = 'false'; loading.hidden = false; loading.textContent = 'Companion is taking a break';
      bubbleText.textContent = 'My shortcuts still work. You can reach INTA or explore the website below.';
    }
  }
  function syncSettings() {
    root.hidden = !settings.enabled; root.dataset.motion = String(settings.motion && !reduced.matches);
    menu.querySelectorAll('[role="menuitemcheckbox"]').forEach(item => item.setAttribute('aria-checked', String(settings[item.dataset.setting])));
  }
  function setSettings(update = {}, emit = false) {
    const before = settings; settings = normalizeCompanionSettings({ ...settings, ...update }); syncSettings();
    if (before.sounds && !settings.sounds) playbackEpoch++;
    if (!settings.enabled) { generation++; stop(); closeMenu(); }
    else if (!before.enabled || settings.character !== before.character) loadCharacter();
    else if (!active()) { stop(); restingFrame(); }
    if (!settings.sounds || !settings.voice) stopAudio();
    if (emit) root.dispatchEvent(new CustomEvent('inta:companion-settings', { bubbles: true, detail: { ...settings } }));
    return { ...settings };
  }
  function setContext(context, message) {
    currentContext = String(context || 'home');
    const selected = CONTEXT[currentContext] || CONTEXT.home;
    if (currentContext === 'schedule') setRequestState('edit');
    const animation = ANIMATION_IDS[core.inta_companion_context_animation(CONTEXT_IDS[currentContext] ?? 1)];
    if (message || settings.hints) speak(message || selected[0], animation);
  }
  function setRequestState(event) {
    const value = typeof event === 'number' ? event : REQUEST_EVENTS[event];
    if (!Number.isInteger(value) || value < 0) return REQUEST_STATES[requestState];
    requestState = core.inta_companion_request_transition(requestState, value);
    root.dataset.requestState = REQUEST_STATES[requestState];
    return REQUEST_STATES[requestState];
  }
  function moveTo(x, y) {
    const maxX = Math.max(0, (scene.clientWidth - actor.offsetWidth) / 2 - 8);
    const maxY = Math.max(0, scene.clientHeight - actor.offsetHeight - 12);
    offset = { x: Math.max(-maxX, Math.min(maxX, Number(x) || 0)), y: Math.max(-maxY, Math.min(0, Number(y) || 0)) };
    actor.style.translate = `${offset.x}px ${offset.y}px`;
  }
  function visibility() { if (!active()) { stop(); restingFrame(); } }

  on(root, 'pointerdown', () => { userInteracted = true; });
  on(root, 'keydown', () => { userInteracted = true; });
  on(root, 'click', event => {
    const control = event.target.closest('[data-action]');
    if (control) {
      const action = control.dataset.action;
      // Native mail/phone links are deliberately kept as real links. The host callback
      // only receives UI navigation actions so a click cannot open two mail clients.
      if (action === 'email' || action === 'call') { closeMenu(); play(action === 'email' ? 'SendMail' : 'Explain'); return; }
      dispatch(action); return;
    }
    const setting = event.target.closest('[data-setting]');
    if (setting) { const key = setting.dataset.setting; setSettings({ [key]: !settings[key] }, true); }
  });
  on(menuButton, 'click', () => actionMenuOpen ? closeMenu() : openMenu());
  on(root, 'contextmenu', event => { if (event.target.closest('.companion-actor')) { event.preventDefault(); openMenu(); } });
  on(actor, 'keydown', event => {
    if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') { event.preventDefault(); openMenu(); }
  });
  on(menu, 'keydown', event => {
    const items = [...menu.querySelectorAll('[role^="menuitem"]')];
    const index = items.indexOf(document.activeElement);
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
    if (event.key === 'Tab') closeMenu();
  });
  on(document, 'pointerdown', event => { if (actionMenuOpen && !root.contains(event.target)) closeMenu(); });
  on(document, 'focusin', event => { if (actionMenuOpen && !root.contains(event.target)) closeMenu(); });
  on(actor, 'click', () => {
    if (dragged) { dragged = false; return; }
    const name = settings.character==='custom'?(customModel?.info?.name||'Your Agent'):CHARACTERS.find(c => c.id === settings.character)?.name||'Clippy';
    speak(settings.character==='custom'?`Hello from ${name}! I’m ready to help you explore INTA.`:`${characterPersona(settings.character).greeting} Use “More” for quick contact and settings.`, 'Wave');
  });
  on(wave, 'click', () => { speak('Hello! Make yourself at home.', 'Wave'); });
  on(select, 'change', () => setSettings({ character: select.value }, true));
  on(actor, 'pointerenter', () => { if (!current && active()) play(['IdleHeadScratch', 'IdleEyeBrowRaise', 'LookUp', 'Acknowledge']); });
  on(actor, 'pointerdown', event => {
    if (event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY, start: { ...offset }, pointer: event.pointerId }; dragged = false;
    actor.setPointerCapture(event.pointerId);
  });
  on(actor, 'pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) { dragged = true; stop(); moveTo(drag.start.x + dx, drag.start.y + dy); }
  });
  on(actor, 'pointerup', () => { drag = null; restingFrame(); });
  on(actor, 'pointercancel', () => { drag = null; dragged = false; restingFrame(); });
  on(document, 'visibilitychange', visibility);
  if (reduced.addEventListener) on(reduced, 'change', () => { syncSettings(); visibility(); });
  on(document, 'pointerover', event => {
    const target = event.target.closest?.('[data-mascot-hint]');
    const message = target?.dataset.mascotHint;
    if (!message || message === lastHint || !settings.hints || !settings.enabled || root.contains(target)) return;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { lastHint = message; speak(message, 'GestureLeft'); }, 550);
  });
  on(document, 'pointerout', event => { if (event.target.closest?.('[data-mascot-hint]')) { clearTimeout(hintTimer); hintTimer = null; } });
  on(window, 'resize', () => moveTo(offset.x, offset.y));
  let observer = null;
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(entries => { inView = entries[0]?.isIntersecting ?? true; visibility(); }, { threshold: 0.05 });
    observer.observe(root);
  }
  syncSettings();
  const ready = settings.enabled ? Promise.all([loadCharacter(), loadBehaviorCore().then(result => { if (!dead) { core = result.core; runtime = result.runtime; root.dataset.runtime = runtime; } })]) : Promise.resolve();
  return Object.freeze({
    ready, element: root, setSettings, setContext, setRequestState, speak, play, moveTo, stop,
    setCustomCharacter(model){
      if(!model||!model.info||!Array.isArray(model.images)||!Array.isArray(model.animations))throw new TypeError('A parsed Microsoft Agent character is required.');
      stop();for(const url of customSoundUrls)URL.revokeObjectURL(url);customSoundUrls=[];customModel=model;customMouthType=0;
      customImageCanvases=model.images.map(image=>{const c=document.createElement('canvas');c.width=image.width;c.height=image.height;c.getContext('2d').putImageData(new ImageData(image.rgba,image.width,image.height),0,0);return c;});
      customSoundUrls=model.sounds.map(sound=>URL.createObjectURL(new Blob([sound.wav],{type:'audio/wav'})));
      if(![...select.options].some(option=>option.value==='custom')){const option=element('option','','Imported ACS character');option.value='custom';select.append(option);}
      settings.character='custom';select.value='custom';loadCharacter();return true;
    },
    pause() { paused = true; stop(); restingFrame(); },
    resume() { paused = false; restingFrame(); },
    animations() { return data ? Object.keys(data.animations) : []; },
    hasAnimation(name) { return Boolean(data?.animations[name]); },
    getSettings() { return { ...settings }; },
    getState() { return { context: currentContext, requestState: REQUEST_STATES[requestState], runtime, loaded: Boolean(data), character: settings.character, animating: Boolean(current), paused, enabled: settings.enabled, reducedMotion: reduced.matches }; },
    destroy() { if (dead) return; dead = true; generation++; stop(); for(const url of customSoundUrls)URL.revokeObjectURL(url);customSoundUrls=[];abort.abort(); observer?.disconnect(); removers.forEach(remove => remove()); root.remove(); },
  });
}
