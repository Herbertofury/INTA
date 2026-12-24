import {DEFAULT_FOLLOW_STYLE,FOLLOW_STYLES} from './domain.mjs';
import {companionViewport,companionPosition,companionBubble,companionDestination,companionCue,safeOverlayOffset,companionApproach} from './companion-layout.mjs';
import {prepareMascotAtlas,mascotAtlasFrame} from './mascot-atlas.mjs';
import {safeHelpURL} from './help-data.mjs';
import {characterPerformance,createDeviceSpeech,describeAgentVoice,normalizeVoiceSettings,selectAgentVoice} from './agent-voice.mjs';
import {createTruVoicePreview,hasTruVoiceMode,isTruVoiceToken} from './agent-truvoice.mjs';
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
  { id: 'robby', name: 'Robby', description: 'The original Microsoft Agent robot' },
  { id: 'dot', name: 'Dot', description: 'A shape-shifting Office companion' },
  { id: 'office-logo', name: 'Office Logo', description: 'The animated classic Office emblem' },
  { id: 'mother-nature', name: 'Mother Nature', description: 'A little of the outdoors on your desktop' },
  { id: 'earl', name: 'Earl', description: 'The surfing Windows XP search companion' },
  { id: 'courtney', name: 'Courtney', description: 'A Windows XP search companion' },
  { id: 'einstein', name: 'Einstein', description: 'An archived Einstein character with five original animations' },
  { id: 'kairu', name: 'Kairu', description: 'The dolphin from Japanese Office' },
  { id: 'saeko', name: 'Saeko', description: 'The guide from Japanese Office' },
  { id: 'monkey-king', name: 'Monkey King', description: 'The companion from Chinese Office' },
]);

const DEFAULTS = Object.freeze({ enabled: true, character: 'clippy', motion: true, voice: false, sounds: true, hints: true, idleReactions: true, roam: true, followStyle:DEFAULT_FOLLOW_STYLE, size: 'normal' });
const SIZES = Object.freeze({ small: .78, normal: 1, large: 1.18 });
const TIPS = Object.freeze([
  'A restart can clear temporary glitches. Save your open work first.',
  'Your support request can be reviewed before you send it. A few details help us prepare.',
  'Keep a second copy of the files you would miss most. A backup is a good friend to have.',
  'You can turn my movement or sounds off in More. I will still be here to help.',
  'For remote help, start the connection only while you are speaking with your technician.',
  'A short play break is always available in the arcade. Your support draft stays here.',
]);
const ACTIONS = Object.freeze([
  ['guide', 'Help me solve a problem', 'Describe a problem for step-by-step guidance and official tool links.'],
  ['workstation', 'Explore my computer', 'Use the virtual desktop and look inside a computer.'],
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
const ACTION_IDS = Object.freeze({ schedule: 1, contact: 2, games: 3, tour: 4, email: 5, call: 6, guide: 2, workstation: 4 });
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
  const requested = String(settings.character).toLowerCase();
  settings.character = CHARACTERS.find(c => c.id === requested || c.name.toLowerCase() === requested)?.id || 'clippy';
  for (const key of ['enabled', 'motion', 'voice', 'sounds', 'hints', 'idleReactions', 'roam']) settings[key] = settings[key] !== false;
  settings.voice = value.voice === true;
  settings.followStyle = FOLLOW_STYLES.includes(settings.followStyle)?settings.followStyle:DEFAULT_FOLLOW_STYLE;
  settings.sounds = typeof value.sounds === 'boolean' ? value.sounds : DEFAULTS.sounds;
  settings.size = Object.hasOwn(SIZES, settings.size) ? settings.size : 'normal';
  return settings;
}

/** A bounded asynchronous request queue. Cancellation resolves pending requests. */
export function createCompanionQueue() {
  let pending = [], running = false, epoch = 0;
  async function drain() {
    if (running) return;
    running = true;
    while (pending.length) {
      const item = pending.shift(), token = epoch;
      try { const value=await item.operation(() => token !== epoch);item.resolve(token === epoch ? value : false); }
      catch { item.resolve(false); }
    }
    running = false;
  }
  return Object.freeze({
    add(operation) { if (pending.length >= 24) return Promise.resolve(false); return new Promise(resolve => { pending.push({ operation, resolve }); queueMicrotask(drain); }); },
    cancel() { epoch++; pending.splice(0).forEach(item => item.resolve(false)); },
    get busy() { return running || pending.length > 0; },
    get length() { return pending.length; },
  });
}

/** Resolve a real frame branch. The renderer additionally bounds looping animation data. */
export function nextFrameIndex(frame, index, random = Math.random(), exiting = false) {
  if (exiting && Number.isInteger(frame.exitBranch) && frame.exitBranch!==-1) return frame.exitBranch;
  let weight = Math.max(0, Math.min(0.999999, random)) * 100;
  for (const branch of frame.branching?.branches || []) {
    if (weight < branch.weight) return branch.frameIndex;
    weight -= branch.weight;
  }
  return index + 1;
}

/** Agent clips are named for the character's left/right, not the visitor's. */
export function sourceGestureSide(screenSide) {
  return screenSide==='Left'?'Right':screenSide==='Right'?'Left':screenSide;
}
/** Legacy empty non-entrance frames are holds, like imported ACS holdPrevious. */
export function shouldHoldSprite(frame,animation) {
  return !frame?.images?.length && (frame?.holdPrevious===true ||
    (frame?.holdPrevious!==false&&!/^(show|hide|appear|disappear)$/i.test(animation||'')));
}

/** ACS transition types take precedence over name conventions in older sprite packs. */
export function companionReturnName(name, animation, resolveKey) {
  if (animation?.transitionType===1 || animation?.transitionType===2) return undefined;
  const explicit = typeof animation?.returnAnimation === 'string' ? resolveKey(animation.returnAnimation) : undefined;
  if (explicit) return explicit;
  if (animation?.transitionType !== undefined || /return$/i.test(name || '')) return undefined;
  return typeof name === 'string' && name ? resolveKey(`${name}Return`) : undefined;
}

export function companionExitMode(animation) {
  if(animation?.transitionType===1)return true;
  return animation?.transitionType===undefined &&
    Boolean(animation?.frames?.some(frame=>Number.isInteger(frame.exitBranch)&&frame.exitBranch!==-1));
}

/** Follow only authored exit edges from the last visible frame. */
export function heldCompanionExitPath(frames, fromIndex) {
  if(!Array.isArray(frames)||!Number.isInteger(fromIndex)||fromIndex<0||fromIndex>=frames.length)return [];
  const path=[], visited=new Set([fromIndex]);
  let frameIndex=fromIndex;
  while(path.length<400) {
    const next=frames[frameIndex]?.exitBranch;
    if(!Number.isInteger(next)||next<0||next>=frames.length||visited.has(next))break;
    path.push(next);visited.add(next);frameIndex=next;
  }
  return path;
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
export function mountMascot({ container, onAction, onQuestion, roaming = false, settings: initial = {} } = {}) {
  if (!container?.append) throw new TypeError('mountMascot requires a container element.');
  let settings = normalizeCompanionSettings(initial);
  let core = COMPANION_COMPATIBILITY, runtime = 'javascript-compatibility', requestState = 0;
  let dead = false, paused = false, generation = 0, playbackEpoch = 0, animationTimer = null, audio = null;
  const voiceStorage = 'inta.customer.agent-voices.v1';
  let voicePreferences = {};
  let importedVoice = {};
  try {
    const saved = JSON.parse(localStorage.getItem(voiceStorage) || '{}');
    if (saved && typeof saved === 'object') voicePreferences = Object.fromEntries(
      CHARACTERS.filter(({id}) => Object.hasOwn(saved,id)).map(({id}) => [id,normalizeVoiceSettings(saved[id])])
    );
  } catch {}
  let data = null, current = null, currentAtlas = null, frameIndex = 0, frameSteps = 0, started = 0;
  let exitRequested = false, exitMode = false, currentName = '', visitedClips = new Set(), clipTail = [], currentPlayback = null, returning = false, introPending = false, introTask = null, nextPlayback = 0;
  let heldExit=null, fixedExitPath=null, exitStarted=false, lastVisibleFrame=-1;
  let animationKeys=new Map(), stateKeys=new Map(), rest=null;
  let inView = true, userInteracted = false, lastHint = '', hintTimer = null;
  let currentContext = 'home', finishAnimation = null, actionMenuOpen = false;
  let soundData = null, soundPromise = null, offset = { x: 0, y: 0 }, drag = null, dragged = false;
  let idleTimer = null, idleBudget = 2, tipIndex = 0, imported = null, importWorker = null, importCancel = null, studioOpen = false;
  let moveAnimation = null, hintTarget=null, hintCueVersion=0, bubbleTimer=null, bubbleExpanded=false;
  let intended={x:0,y:0},manualPlacement=false,homeManual=false;
  let pointerSample=null,travel=null,hitControls=[],hitSurfaces=[];
  let popup=null,popupDock=null,homeOffset=null,homeFocus=null,popupReturnFocus=null,issueGuidance=null,dismissedIssueKey='',popupFrame=null;
  const actionQueue = createCompanionQueue();
  const removers = [], abort = new AbortController();
  const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const root = element('section', 'inta-companion');
  if(roaming)root.classList.add('page-companion');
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
  const bubblePointer = element('span', 'companion-bubble-pointer');
  bubblePointer.hidden=true;bubblePointer.setAttribute('aria-hidden','true');
  speechBubble.dataset.companionSurface='bubble';speechBubble.dataset.expanded='false';
  speechBubble.setAttribute('role', 'status'); speechBubble.setAttribute('aria-live', 'polite');
  const bubbleText = element('p', 'companion-message', 'Welcome in. I can help you find your way.');
  const bubbleActions = element('div', 'companion-bubble-actions');
  for (const [action, label] of [['guide', 'Solve a problem'], ['contact', 'Message INTA'], ['schedule', 'Request a time']]) {
    const button = element('button', '', label); button.type = 'button'; button.dataset.action = action;
    bubbleActions.append(button);
  }
  const guidanceTools=element('div','companion-guidance-tools');guidanceTools.hidden=true;
  speechBubble.append(bubbleText, guidanceTools, bubbleActions);
  const dismissBubble=element('button','companion-bubble-close','Close');dismissBubble.type='button';dismissBubble.title='Tuck this speech bubble away. Click your companion to bring it back.';dismissBubble.setAttribute('aria-label','Close companion speech bubble');
  const questionForm=element('form','companion-question'),questionInput=element('input','');questionInput.type='text';questionInput.maxLength=600;questionInput.placeholder='What is going wrong?';questionInput.setAttribute('aria-label','Describe your computer problem');
  const questionSend=element('button','','Ask');questionSend.type='submit';questionForm.append(questionInput,questionSend);speechBubble.prepend(dismissBubble);speechBubble.append(questionForm);
  questionForm.hidden=roaming;
  const actor = element('button', 'companion-actor'); actor.type = 'button';
  actor.setAttribute('aria-label', 'Talk with Clippy');
  actor.title = 'Click to say hello. Right-click or press Shift+F10 for shortcuts. Drag to move.';
  const sprite = element('span', 'companion-sprite'); sprite.setAttribute('aria-hidden', 'true');
  actor.append(sprite);
  const loading = element('span', 'companion-loading', 'Waking up…'); actor.append(loading);
  const floor = element('span', 'companion-floor'); floor.setAttribute('aria-hidden', 'true');
  scene.append(floor, actor, bubblePointer, speechBubble);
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
  menu.dataset.companionSurface='menu';
  menu.setAttribute('aria-label', 'Companion shortcuts');
  for (const [action, labelText, description] of ACTIONS) {
    const item = action === 'email' || action === 'call' ? element('a', '', labelText) : element('button', '', labelText);
    if (item.tagName === 'A') item.href = action === 'email' ? 'mailto:herb@intacomputerservices.com' : 'tel:+17206219202';
    else item.type = 'button';
    item.dataset.action = action; item.title = description; item.setAttribute('role', 'menuitem'); menu.append(item);
  }
  const separator = element('div', 'companion-menu-rule'); separator.setAttribute('role', 'separator'); menu.append(separator);
  for (const [command, title] of [['studio', 'Characters & animations…'], ['demo', 'Show me a little magic'], ['tip', 'A useful little tip'], ['reset', 'Reset size & position'], ['stop', 'Stop current performance']]) {
    const button = element('button', '', title); button.type = 'button'; button.dataset.command = command; button.setAttribute('role', 'menuitem'); menu.append(button);
  }
  for (const [key, text] of [['motion', 'Character animation'], ['roam', 'Follow me around the site'], ['idleReactions', 'Occasional idle reactions'], ['voice', 'Read speech aloud'], ['sounds', 'Character sounds'], ['hints', 'Helpful hints']]) {
    const item = element('button', '', text); item.type = 'button'; item.dataset.setting = key;
    item.setAttribute('role', 'menuitemcheckbox'); item.setAttribute('aria-checked', String(settings[key]));
    item.title = key === 'voice' ? 'Use the character’s on-device voice settings after you interact.' : `Turn ${text.toLowerCase()} on or off.`;
    menu.append(item);
  }
  const hide = element('button', '', 'Hide companion'); hide.type = 'button'; hide.dataset.setting = 'enabled'; hide.setAttribute('role', 'menuitem');
  hide.title = 'Turn off the companion. You can bring it back in site settings.'; menu.append(hide);
  const studio = element('div', 'companion-studio'); studio.hidden = true; studio.setAttribute('role', 'dialog'); studio.setAttribute('aria-label', 'Companion characters and animations');
  studio.dataset.companionSurface='studio';
  const studioHeading = element('div', 'companion-studio-heading');
  studioHeading.append(element('strong', '', 'My little character studio'));
  const studioClose = element('button', '', 'Close'); studioClose.type = 'button'; studioClose.setAttribute('aria-label', 'Close character studio'); studioHeading.append(studioClose);
  const studioLabel = element('label', '', 'Choose a companion');
  const studioSelect = select.cloneNode(true); studioSelect.className = 'companion-studio-select'; studioLabel.append(studioSelect);
  const previewStage=element('div','companion-studio-preview');previewStage.setAttribute('aria-hidden','true');
  const previewBox=element('span','companion-preview-box'),previewSprite=element('span','companion-sprite');previewBox.append(previewSprite);previewStage.append(previewBox);
  const animationLabel = element('label', '', 'Original animation');
  const animationSelect = element('select', ''); animationSelect.setAttribute('aria-label', 'Choose an original character animation'); animationLabel.append(animationSelect);
  const performanceControls = element('div', 'companion-studio-controls');
  for (const [command, title] of [['play', 'Play'], ['demo', 'Little show'], ['stop', 'Stop']]) {
    const button = element('button', '', title); button.type = 'button'; button.dataset.command = command; performanceControls.append(button);
  }
  const sizeLabel = element('label', '', 'Character size');
  const sizeSelect = element('select', ''); sizeSelect.setAttribute('aria-label', 'Character size');
  for (const size of Object.keys(SIZES)) { const option = element('option', '', size[0].toUpperCase()+size.slice(1)); option.value = size; sizeSelect.append(option); } sizeLabel.append(sizeSelect);
  const messageLabel = element('label', '', 'A little something to say');
  const messageInput = element('input', ''); messageInput.type = 'text'; messageInput.maxLength = 280; messageInput.value = 'Welcome to INTA. How can I help?'; messageLabel.append(messageInput);
  const speechControls = element('div', 'companion-studio-controls');
  for (const [command, title] of [['speak', 'Speak'], ['think', 'Think'], ['gesture', 'Point the way']]) { const button = element('button', '', title); button.type = 'button'; button.dataset.command = command; speechControls.append(button); }
  const voicePanel = element('details','companion-voice-panel');
  voicePanel.append(element('summary','','Voice and captions'));
  const voiceStatus = element('p','companion-voice-status');
  voiceStatus.setAttribute('role','status');
  const provider = element('select','');
  provider.append(new Option('On-device voice','device'),new Option('Original TruVoice preview','truvoice-preview'),new Option('Captions only','captions'));
  const pairingLabel = element('label','','Local voice pairing token');
  const pairing = element('input','');
  pairing.type='password'; pairing.maxLength=32; pairing.autocomplete='off'; pairing.spellcheck=false;
  pairingLabel.append(pairing,element('small','','Preview voice sends this character’s greeting to your local helper. The token stays in this tab.'));
  pairingLabel.hidden=true;
  const voiceChoice = element('select','');
  const voiceLang = element('select','');
  const voiceFields = {provider,voiceURI:voiceChoice,lang:voiceLang};
  for (const [key,label] of [['provider','Speech provider'],['voiceURI','Installed voice'],['lang','Language']]) {
    const fieldLabel = element('label','',label);
    fieldLabel.append(voiceFields[key]);
    voicePanel.append(fieldLabel);
  }
  const voiceAdjustments = element('div','companion-voice-adjustments');
  for (const [key,label,min,max] of [['rate','Speed',.65,1.5],['pitch','Pitch',.5,1.8],['volume','Volume',0,1]]) {
    const fieldLabel = element('label','',label), control = element('input','');
    control.type='range';control.min=String(min);control.max=String(max);control.step='.01';
    fieldLabel.append(control);voiceAdjustments.append(fieldLabel);voiceFields[key]=control;
  }
  const voiceButtons = element('div','companion-studio-controls');
  const voicePreview = element('button','','Preview voice');
  const voiceReset = element('button','','Reset voice');
  voicePreview.type=voiceReset.type='button';
  voiceButtons.append(voicePreview,voiceReset);
  voicePanel.append(pairingLabel,voiceAdjustments,voiceButtons,voiceStatus);
  const deviceSpeaker = createDeviceSpeech({
    synthesis: globalThis.speechSynthesis, Utterance: globalThis.SpeechSynthesisUtterance,
    onState(state) {
      voiceStatus.textContent=state.label;
      if (!speaker.active()) { tuckBubbleSoon(); planIdle(); }
    },
  });
  const nativePreview = createTruVoicePreview({onState: label => { voiceStatus.textContent=label; }});
  const speaker = {
    active: () => deviceSpeaker.active() || nativePreview.active(),
    voices: deviceSpeaker.voices,
    stop() { nativePreview.stop(); deviceSpeaker.stop(); },
    async speak(text,profile,preview) {
      if (preview && profile.provider === 'truvoice-preview') {
        deviceSpeaker.stop();
        const original = await nativePreview.speak(text,profile,pairing.value.trim());
        if (original !== null) { tuckBubbleSoon(); planIdle(); return original; }
      } else nativePreview.stop();
      return deviceSpeaker.speak(text,profile);
    },
  };
  const movementControls = element('div', 'companion-studio-controls'); movementControls.setAttribute('aria-label', 'Move your companion');
  for (const [command, title, accessible] of [['left','←','Move left'],['up','↑','Move up'],['down','↓','Move down'],['right','→','Move right'],['reset','Reset','Reset size and position']]) { const button=element('button','',title);button.type='button';button.dataset.command=command;button.setAttribute('aria-label',accessible);movementControls.append(button); }
  const fileLabel = element('label', 'companion-file-label', 'Try your own .ACS character');
  const fileInput = element('input', ''); fileInput.type = 'file'; fileInput.accept = '.acs'; fileLabel.append(fileInput);
  const importNote = element('small', '', 'Read on this device only. Nothing is uploaded. Your imported character lasts until reload. Maximum 16 MB.');
  const studioStatus = element('p', 'companion-studio-status', 'Pick an animation, then press Play. Requests play in order.'); studioStatus.setAttribute('role','status');
  studio.append(studioHeading, studioLabel, previewStage, animationLabel, performanceControls, sizeLabel, messageLabel, speechControls, voicePanel, movementControls, fileLabel, importNote, studioStatus);
  root.append(header, scene, footer, menu, studio); container.append(root);

  function on(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    removers.push(() => target.removeEventListener(event, handler, options));
  }
  // A fixed portal participates in the modal's top layer; the ancestor
  // overflow can still make IntersectionObserver report its host as clipped.
  function hostVisible(){return popup ? popup.open&&popupDock?.isConnected : inView;}
  function active() {
    const flags = (settings.enabled && !dead ? 1 : 0) | (settings.motion && !paused ? 2 : 0) | (!document.hidden ? 4 : 0) | (hostVisible() ? 8 : 0) | (reduced.matches ? 16 : 0);
    return Boolean(core.inta_companion_should_animate(flags));
  }
  function clearTimers() {
    clearTimeout(animationTimer); animationTimer = null;
    clearTimeout(hintTimer); hintTimer = null;
    clearTimeout(idleTimer); idleTimer = null;
  }
  function setBubbleExpanded(value) {
    bubbleExpanded=Boolean(value);speechBubble.dataset.expanded=String(bubbleExpanded);questionForm.hidden=roaming&&!bubbleExpanded;
  }
  function tuckBubbleSoon() {
    clearTimeout(bubbleTimer);bubbleTimer=null;
    if(!roaming||bubbleExpanded||speechBubble.hidden)return;
    bubbleTimer=setTimeout(()=>{
      bubbleTimer=null;
      if(!speechBubble.contains(document.activeElement)&&!speechBubble.matches(':hover')&&!speaker.active())dismiss();
    },10000);
  }
  function stopSpeech() {
    speaker.stop();
  }
  function stopAudio() {
    if (audio) { audio.pause(); audio = null; }
    stopSpeech();
  }
  function stopPlayback(cancelMove=true, preserveSpeech=false, preserveHeld=false) {
    playbackEpoch++;
    clearTimers();
    if(preserveSpeech){if(audio){audio.pause();audio=null;}}else stopAudio();
    current = null; clipTail = []; currentPlayback = null; returning = false; exitRequested=false; exitMode=false; fixedExitPath=null; exitStarted=false; lastVisibleFrame=-1;
    if(!preserveHeld)heldExit=null;
    if(cancelMove){moveAnimation?.cancel();moveAnimation=null;}
    if (finishAnimation) { const done = finishAnimation; finishAnimation = null; done(false); }
    root.dataset.animating = 'false';
  }
  function stop(mode = 'explicit') {
    actionQueue.cancel(); nextPlayback++;
    if (mode === 'explicit') introPending = false;
    if (mode !== 'context' || !playableTransition()) {
      introTask = null; stopPlayback(true,false,mode==='context'&&active());
    } else stopSpeech();
    root.dataset.queued = '0';
  }
  function draw(frame) {
    root.dataset.frame = `${frameIndex}`;
    if (shouldHoldSprite(frame,root.dataset.animating==='true'?root.dataset.animation:'')) {
      if(actor.dataset.frameVisible!=='true'&&!introPending)restingFrame();
      return;
    }
    const images = frame?.images || [];
    actor.dataset.frameVisible=String(images.length>0);
    for(const target of [sprite,previewSprite]) for (let i = 0; i < target.children.length; i++) {
      const layer = target.children[i], image = images[i];
      const cell=image&&mascotAtlasFrame(currentAtlas,image[0],image[1]);
      layer.style.display = cell ? 'block' : 'none';
      if (cell) {
        if(layer.dataset.atlasUrl!==cell.url){layer.dataset.atlasUrl=cell.url;layer.style.backgroundImage=`url("${cell.url}")`;}
        layer.style.backgroundPosition = `${-cell.x}px ${-cell.y}px`;
      }
    }
  }
  function animationKey(name){return typeof name==='string'?animationKeys.get(name.toLowerCase()):undefined;}
  function restingFrame() {
    heldExit=null;
    if (rest) draw(rest);
  }
  function suspendAtVisiblePose() {
    stop('suspend');
    if(actor.dataset.frameVisible!=='true')restingFrame();
  }
  async function playSound(sound) {
    if (!settings.sounds || !userInteracted || !active() || !current || !sound) return;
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
  function beginClip(name) {
    currentName=name; current=data.animations[name]; frameIndex=0; frameSteps=0;
    started=performance.now(); visitedClips.add(name);
    exitRequested=false;exitMode=companionExitMode(current);exitStarted=false;lastVisibleFrame=-1;
    root.dataset.transition=returning?'return':'play';
    root.dataset.animation=name; root.dataset.animating='true';
  }
  function finish() {
    const returnName=companionReturnName(currentName,current,animationKey);
    // Each authored return gets its own frame/time budget. The short chain and
    // visited names still bound malformed data, including self-returning clips.
    if(returnName&&visitedClips.size<3&&!visitedClips.has(returnName)&&active()) {
      returning=true;beginClip(returnName);step();return;
    }
    while(clipTail.length && active()) {
      const next = clipTail.shift();
      if(visitedClips.has(next)) continue;
      returning=false;visitedClips.clear();beginClip(next);step();return;
    }
    // Metadata-only tail frames can hold the previous actual artwork. Keep the
    // exit of the frame the visitor sees, not the terminal marker's index.
    if(exitMode&&!exitStarted&&!returning&&actor.dataset.frameVisible==='true') {
      const path=heldCompanionExitPath(current.frames,lastVisibleFrame);
      if(path.length)heldExit={name:currentName,path,generation};
    }
    playbackEpoch++;
    clearTimeout(animationTimer); animationTimer = null; current = null; currentPlayback = null; returning = false;fixedExitPath=null;
    root.dataset.animating = 'false'; root.dataset.transition='held';
    // The last source image, not a manufactured RestPose, is the boundary
    // between clips. Blank Hide/Disappear edges retain their authored result.
    if(actor.dataset.frameVisible!=='true'&&!/^(hide|disappear)$/i.test(currentName))restingFrame();
    if (finishAnimation) { const done = finishAnimation; finishAnimation = null; done(true); }
    planIdle();
  }
  function step() {
    if (!active() || !current) { suspendAtVisiblePose(); return; }
    if (frameIndex < 0 || !core.inta_companion_continue_frame(frameIndex, current.frames.length, frameSteps, Math.floor(performance.now() - started))) { finish(); return; }
    const frame = current.frames[frameIndex];
    draw(frame);
    if(frame.images?.length&&actor.dataset.frameVisible==='true')lastVisibleFrame=frameIndex;
    playSound(frame.sound); frameSteps++;
    const duration = Math.max(0, Math.floor(Number(frame.duration) || 0));
    const invisibleEnd = duration===0 && !frame.images?.length && !frame.sound &&
      frameIndex===current.frames.length-1 && !frame.branching?.branches?.length;
    // Decide at the frame boundary, not when the frame is first painted.
    // A replacement requested during this visible frame can take its exit.
    animationTimer = setTimeout(() => {
      if(fixedExitPath)frameIndex=fixedExitPath[frameSteps]??-1;
      else {
        const exiting = exitMode && (exitRequested || frameSteps > current.frames.length * 2 || performance.now() - started > 6000);
        if(exiting){exitStarted=true;root.dataset.transition='exit';}
        frameIndex = nextFrameIndex(frame, frameIndex, Math.random(), exiting);
      }
      step();
    }, invisibleEnd?0:core.inta_companion_frame_duration(duration));
  }
  function runClip(selected,tail = [], preserveSpeech = false, exitPath = null) {
    stopPlayback(false,preserveSpeech);
    clipTail = tail; visitedClips.clear(); beginClip(selected);
    if(exitPath?.length) {
      fixedExitPath=exitPath; frameIndex=exitPath[0]; returning=true; exitStarted=true;
      root.dataset.transition='exit';
    }
    const finished = currentPlayback = new Promise(resolve => { finishAnimation = resolve; });
    step(); return finished;
  }
  function ensureIntroduction() {
    if (!introPending || !data || !active()) return null;
    if (introTask) return introTask;
    const entrance = stateAnimations('Showing',['Show','Appear']).map(animationKey).find(Boolean);
    const greeting = ['Intro','Introduction','Greeting','Greet'].map(animationKey).find(Boolean);
    const first = entrance || greeting || animationKey('Wave');
    if (!first) { introPending=false; restingFrame(); return null; }
    const token=generation;
    const task=runClip(first,greeting&&greeting!==first?[greeting]:[]).then(completed=>{
      if(introTask===task){introTask=null;if(completed&&token===generation)introPending=false;}
      return completed;
    });
    introTask=task;
    return task;
  }
  function playableTransition() {
    if(introTask)return introTask;
    if(!current || !currentPlayback || !active())return null;
    // An explicit return clip begins from the authored end pose: let the
    // original reach that pose first. Exit-branch mode can depart early.
    if(returning || companionReturnName(currentName,current,animationKey))return currentPlayback;
    if(exitMode){exitRequested=true;return currentPlayback;}
    return null;
  }
  function playHeldExit() {
    if(!heldExit)return null;
    const held=heldExit; heldExit=null;
    if(held.generation!==generation||!active())return null;
    return runClip(held.name,[],true,held.path);
  }
  function play(name) {
    root.dataset.motion=String(settings.motion&&!reduced.matches);
    if (!data || !settings.enabled || dead) return Promise.resolve(false);
    const candidates = Array.isArray(name) ? name : [name];
    const selected = candidates.map(animationKey).find(Boolean);
    if (!active()) {
      heldExit=null;
      if(!current&&actor.dataset.frameVisible!=='true')restingFrame();
      return Promise.resolve(false);
    }
    if(!selected)return Promise.resolve(false);
    const token = generation, ticket = ++nextPlayback, transition = ensureIntroduction() || playableTransition() || playHeldExit();
    if(!transition)return runClip(selected);
    // Only the newest direct reaction follows an entrance/return already in
    // progress. The authored transition is not replaced by a hover or route cue.
    return transition.then(completed=>completed&&token===generation&&ticket===nextPlayback&&active()?runClip(selected,[],true):false);
  }
  function speak(text, animation = 'Explain', options = {}) {
    if (dead || !settings.enabled) return Promise.resolve(false);
    const message = String(text).trim().slice(0, 500);
    const retainingGuidance=popup&&issueGuidance?.title===message&&!speechBubble.hidden&&speechBubble.dataset.kind==='guidance';
    if(!retainingGuidance) {
      speechBubble.dataset.kind = 'speak';
      guidanceTools.hidden=true;guidanceTools.replaceChildren();
      if(Object.hasOwn(options,'expanded'))setBubbleExpanded(options.expanded);
      bubbleText.textContent = message;
    }
    speechBubble.hidden = false;
    const direction=roaming?layoutOverlays():null;
    tuckBubbleSoon();
    const gestures=options.pointToBubble&&direction?directionalGestures(direction):[];
    const completion = animation ? play([...gestures,animation, 'Explain', 'Acknowledge', 'Process', 'RestPose']) : Promise.resolve(true);
    const canSpeak = (settings.voice || options.previewVoice) && userInteracted && !paused && hostVisible() && !document.hidden;
    const spoken = canSpeak ? speaker.speak(message,currentPerformance(),options.previewVoice) : Promise.resolve(true);
    return Promise.all([completion,spoken]).then(([animated,said])=>Boolean(said&&(animated||!active())));
  }
  function think(text = 'Let me think for a moment…') {
    if(dead||!settings.enabled)return Promise.resolve(false);
    guidanceTools.hidden=true;guidanceTools.replaceChildren();
    bubbleText.textContent=String(text).trim().slice(0,500);speechBubble.hidden=false;speechBubble.dataset.kind = 'think'; stopAudio();if(roaming)layoutOverlays();tuckBubbleSoon();
    return play(['Think', 'Thinking', 'Processing', 'Process', 'RestPose']);
  }
  function characterName() { return imported?.name || CHARACTERS.find(c => c.id === settings.character)?.name || 'Companion'; }
  function currentVoicePreferences() { return imported ? importedVoice : voicePreferences[settings.character]; }
  function currentPerformance() { return characterPerformance(imported ? '' : settings.character,data?.voice,currentVoicePreferences()); }
  function refreshVoicePanel() {
    const saved = normalizeVoiceSettings(currentVoicePreferences());
    const performance = currentPerformance();
    const available = speaker.voices();
    provider.value = saved.provider;
    voiceChoice.replaceChildren(new Option('Character default',''));
    for (const voice of available) voiceChoice.add(new Option(`${voice.name} (${voice.lang})`,voice.voiceURI));
    if (saved.voiceURI && !available.some(voice => voice.voiceURI === saved.voiceURI)) {
      voiceChoice.add(new Option('Previously selected voice (unavailable)',saved.voiceURI));
    }
    voiceChoice.value = saved.voiceURI;
    const languages = new Set([performance.lang,...available.map(voice => voice.lang)]);
    voiceLang.replaceChildren(new Option('Character default',''));
    for (const locale of [...languages].sort()) voiceLang.add(new Option(locale,locale));
    voiceLang.value = saved.lang;
    voiceLang.disabled = Boolean(saved.voiceURI) || saved.provider === 'captions';
    voiceChoice.disabled = saved.provider === 'captions';
    for (const key of ['rate','pitch','volume']) {
      voiceFields[key].disabled = saved.provider === 'captions';
      voiceFields[key].value = String(performance[key]);
    }
    const selected = selectAgentVoice(available,performance);
    voiceStatus.textContent = describeAgentVoice(selected,performance);
    pairingLabel.hidden = saved.provider !== 'truvoice-preview';
    if (!pairingLabel.hidden && hasTruVoiceMode(performance)) {
      voiceStatus.textContent = isTruVoiceToken(pairing.value.trim())
        ? 'The original TruVoice preview is ready to request.'
        : 'Enter your Windows helper token to try the original voice.';
    }
  }
  function storeVoiceSettings(value) {
    stopSpeech();
    if (imported) importedVoice = normalizeVoiceSettings(value);
    else {
      voicePreferences[settings.character] = normalizeVoiceSettings(value);
      try { localStorage.setItem(voiceStorage,JSON.stringify(voicePreferences)); } catch {}
    }
    refreshVoicePanel();
  }
  function stateAnimations(state, fallbacks = []) { return [...(stateKeys.get(state.toLowerCase()) || []), ...fallbacks]; }
  function directionalGestures(direction) {
    const side=sourceGestureSide(direction);
    return [`Gesture${side}`,...stateAnimations(`Gesturing${side}`)];
  }

  function planIdle(reset = false) {
    clearTimeout(idleTimer); idleTimer = null;
    if (reset) idleBudget = 2;
    if (!settings.idleReactions || !active() || !data || current || speaker.active() || actionQueue.busy || idleBudget <= 0 || actionMenuOpen || studioOpen) return;
    idleTimer = setTimeout(async () => {
      idleTimer = null;
      if (!active() || current || speaker.active() || actionQueue.busy || !settings.idleReactions) return;
      idleBudget--;
      const choices = stateAnimations('IdlingLevel1', ['Idle1_1', 'Idle', 'IdleHeadScratch', 'IdleEyeBrowRaise', 'LookUp', 'RestPose']).filter(animationKey);
      if (choices.length) await play(choices[(tipIndex + idleBudget) % choices.length]);
      planIdle();
    }, idleBudget === 2 ? 16000 : 28000);
  }
  function enqueue(action) {
    const request = typeof action === 'string' ? { type: 'play', animation: action } : action || {};
    const pending = actionQueue.add(async cancelled => {
      root.dataset.queued = String(actionQueue.length + 1);
      if (cancelled() || dead || !settings.enabled || paused) return false;
      let result = false;
      if (request.type === 'play') result = await play(request.animation);
      else if (request.type === 'speak') result = await speak(request.text, request.animation || 'Explain');
      else if (request.type === 'think') result = await think(request.text);
      else if (request.type === 'gesture') result = await gestureAt(request.x, request.y);
      else if (request.type === 'move') result = await moveTo(request.x, request.y, true);
      else if (request.type === 'show') result = await play(stateAnimations('Showing', ['Show', 'Greeting', 'Greet', 'Wave']));
      root.dataset.queued = String(actionQueue.length);
      return !cancelled() && result;
    });
    pending.finally(() => queueMicrotask(() => planIdle()));
    return pending;
  }
  function sequence(actions) { return Promise.all(actions.slice(0,24).map(enqueue)); }
  function littleShow() {
    stop(); idleBudget = 2;
    return sequence([
      { type:'play', animation:stateAnimations('Showing',['Show','Greeting','Greet','Wave']) },
      { type:'speak', text:`${characterName()}, at your service. A little desktop magic, just like old times.`, animation:'Greet' },
      { type:'play', animation:['GetWizardy','DoMagic1','DoMagic2','Congratulate','Pleased','Process'] },
      { type:'think', text:'A good computer day starts with a little help… and perhaps a play break.' },
      { type:'speak', text:'Ready when you are. My shortcuts can book a visit, open a game, or show you around.', animation:'Wave' },
    ]);
  }
  async function hideCompanion(emit = true) {
    stop('context'); closeMenu(); closeStudio();
    const token = generation;
    const candidates=stateAnimations('Hiding',['Hide','GoodBye','Goodbye']);
    if (active()&&data&&candidates.some(animationKey)) {const completed=await play(candidates);if(!completed)return false;}
    if (!dead && token === generation) setSettings({ enabled:false }, emit);
  }
  async function showCompanion(emit = true) {
    const wasEnabled=settings.enabled;
    setSettings({ enabled:true }, emit);
    if (!wasEnabled || introPending) return ensureIntroduction() || true;
    if (data) return enqueue({type:'show'});
    return true;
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
    closeStudio(); clearTimeout(idleTimer); idleTimer = null;
    menu.hidden = false; actionMenuOpen = true; menuButton.setAttribute('aria-expanded', 'true');
    if(roaming)layoutOverlays();
    menu.querySelector('[role="menuitem"]')?.focus();
  }
  function openStudio() { closeMenu(); dismiss(); studio.hidden = false; studioOpen = true; refreshVoicePanel(); clearTimeout(idleTimer);if(roaming)layoutOverlays();studioSelect.focus(); }
  function closeStudio(returnFocus = false) { if(studioOpen)stopSpeech();studio.hidden = true; studioOpen = false; if (returnFocus) menuButton.focus(); }
  function resizeCharacter() {
    if (!data) return;
    const [width,height] = data.framesize;
    const scale = Math.min(1.5,150/width,142/height) * SIZES[settings.size] * (roaming&&visibleViewport().width<=600?.85:1);
    actor.style.width = `${width*scale}px`; actor.style.height = `${height*scale}px`; actor.style.marginLeft = roaming?'0px':`${-width*scale/2}px`;
    sprite.style.width = `${width}px`; sprite.style.height = `${height}px`; sprite.style.transform = `scale(${scale})`;
    const previewScale=Math.min(1.25,160/width,108/height);previewBox.style.width=`${width*previewScale}px`;previewBox.style.height=`${height*previewScale}px`;
    previewSprite.style.width=`${width}px`;previewSprite.style.height=`${height}px`;previewSprite.style.transform=`scale(${previewScale})`;
    const position=roaming&&settings.followStyle!=='classic'?intended:offset;
    positionAt(position.x,position.y);
  }
  async function installCharacter(result, imageURL, name, token) {
    const atlas=await prepareMascotAtlas(imageURL);
    if (dead || token !== generation || !settings.enabled) return false;
    data = result; currentAtlas=atlas;
    if(studioOpen)refreshVoicePanel();
    animationKeys=new Map(Object.keys(data.animations).map(key=>[key.toLowerCase(),key]));
    stateKeys=new Map(Object.entries(data.states||{}).map(([key,value])=>[key.toLowerCase(),value]));
    const resting=data.animations[animationKey('RestPose')]?.frames||data.animations[animationKey('Show')]?.frames||[];
    rest=[...resting].reverse().find(frame=>frame.images?.length)||
      Object.values(data.animations).find(animation=>animation.frames.some(frame=>frame.images?.length))?.frames.find(frame=>frame.images?.length);
    sprite.replaceChildren();previewSprite.replaceChildren();
    actor.setAttribute('aria-label', `Talk with ${name}`);
    for (let i=0;i<Math.max(1,data.overlayCount);i++) {
      const layer=element('span','companion-sprite-layer');layer.style.width=`${data.framesize[0]}px`;layer.style.height=`${data.framesize[1]}px`;sprite.append(layer);previewSprite.append(layer.cloneNode());
    }
    resizeCharacter(); animationSelect.replaceChildren();
    for(const name of Object.keys(data.animations).sort()) { const option=element('option','',name.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' '));option.value=name;animationSelect.append(option); }
    loading.hidden=true; actor.dataset.frameVisible='false'; root.dataset.loaded='true';root.dataset.animations=String(Object.keys(data.animations).length);
    studioStatus.textContent=`${name}: ${Object.keys(data.animations).length} original animations${data.acs ? `, ${data.acs.sourceFrames} source frames` : ''}.`;
    idleBudget=2;
    introPending=true;
    if(!ensureIntroduction())restingFrame();
    return true;
  }
  async function loadCharacter() {
    stop(); const token = ++generation; soundData = null; soundPromise = null;
    if (imported) { URL.revokeObjectURL(imported.url); imported=null; importedVoice={}; }
    importCancel?.(); importCancel=null; importWorker?.terminate(); importWorker=null;
    const character = settings.character, name = CHARACTERS.find(c => c.id === character).name;
    select.value = character; studioSelect.value = character; root.dataset.character = character; root.dataset.imported='false'; root.dataset.loaded='false'; loading.hidden = false; loading.textContent = 'Waking up…';
    actor.setAttribute('aria-label', `Talk with ${name}`);data=null;rest=null;animationKeys.clear();stateKeys.clear();
    if (!settings.enabled) return;
    loadBehaviorCore().then(result => { if (!dead) { core = result.core; runtime = result.runtime; root.dataset.runtime = runtime; } });
    try {
      const result = await characterData(character);
      if (dead || token !== generation || !settings.enabled) return;
      await installCharacter(result,new URL(`./assets/mascots/${character}/map.png`,import.meta.url).href,name,token);
    } catch {
      if (dead || token !== generation) return;
      root.dataset.loaded = 'false'; loading.hidden = false; loading.textContent = 'Companion is taking a break';
      bubbleText.textContent = 'My shortcuts still work. You can reach INTA or explore the website below.';
    }
  }
  async function importCharacter(file) {
    if (!file || !/\.acs$/i.test(file.name || '') || file.size > 16*1024*1024) throw new Error('Choose an .ACS character up to 16 MB.');
    stop(); importCancel?.(); const token=++generation; studioStatus.textContent='Reading the character on this device…';
    const bytes=await file.arrayBuffer();
    if(dead||token!==generation||!settings.enabled)return false;
    let converted;
    if (typeof Worker !== 'undefined') {
      converted = await new Promise((resolve,reject)=>{
        const worker=new Worker(new URL('./assets/mascots/acs-worker.js',import.meta.url),{type:'module'}); importWorker=worker;
        const timeout=setTimeout(()=>{done();reject(new Error('This character took too long to read.'));},20000);
        const done=()=>{clearTimeout(timeout);worker.terminate();if(importWorker===worker){importWorker=null;importCancel=null;}};
        importCancel=()=>{done();const error=new Error('Import cancelled.');error.name='AbortError';reject(error);};
        worker.onmessage=event=>{done();event.data.error?reject(new Error(event.data.error)):resolve(event.data.result);};
        worker.onerror=()=>{done();reject(new Error('This ACS character could not be read.'));};worker.postMessage(bytes,[bytes]);
      });
    } else { throw new Error('Local ACS import needs Web Worker support. The built-in characters still work in this browser.'); }
    if(dead||token!==generation)return false;
    const canvas=document.createElement('canvas');canvas.width=converted.width;canvas.height=converted.height;
    const context=canvas.getContext('2d');if(!context)throw new Error('This browser cannot draw imported characters.');
    context.putImageData(new ImageData(converted.rgba,converted.width,converted.height),0,0);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('Character image could not be prepared.');
    if(dead||token!==generation)return false;
    if(imported)URL.revokeObjectURL(imported.url);
    importedVoice={};
    const name=String(converted.data.acs.name||file.name.replace(/\.acs$/i,'')).slice(0,70);
    imported={name,url:URL.createObjectURL(blob)}; soundData=Object.create(null);soundPromise=null;
    for(const [key,bytes] of Object.entries(converted.sounds)) {
      let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));soundData[key]=`data:audio/wav;base64,${btoa(binary)}`;
    }
    settings.enabled=true; syncSettings();root.dataset.character='imported';root.dataset.imported='true';
    const installed=await installCharacter(converted.data,imported.url,name,token);
    if(!installed||dead||token!==generation||!imported)return false;
    root.dispatchEvent(new CustomEvent('inta:companion-settings',{bubbles:true,detail:{...settings,imported:true,importedName:name}}));
    studioStatus.textContent=`${name} loaded locally. Choose a built-in character to remove this import.`;
    return true;
  }
  function syncSettings() {
    root.hidden = !settings.enabled; root.dataset.motion = String(settings.motion && !reduced.matches);
    root.dataset.followStyle=settings.followStyle;
    sizeSelect.value=settings.size;
    menu.querySelectorAll('[role="menuitemcheckbox"]').forEach(item => item.setAttribute('aria-checked', String(settings[item.dataset.setting])));
  }
  function setSettings(update = {}, emit = false) {
    const before = settings; settings = normalizeCompanionSettings({ ...settings, ...update }); syncSettings();
    if(before.followStyle!==settings.followStyle||before.roam!==settings.roam){
      clearTimeout(hintTimer);hintTimer=null;pointerSample=null;travel=null;lastHint='';
      moveAnimation?.cancel();moveAnimation=null;scheduleLayout({force:true});
    }
    if (before.sounds && !settings.sounds) playbackEpoch++;
    if (!settings.enabled) { generation++;clearTimeout(bubbleTimer);bubbleTimer=null;stop(); importCancel?.(); closeMenu(); closeStudio(); }
    else if (settings.character !== before.character || (imported && Object.hasOwn(update,'character')) || (!before.enabled && !imported)) loadCharacter();
    else if (!active()) suspendAtVisiblePose();
    else if (!before.enabled && imported) {introPending=true;ensureIntroduction();}
    else if (before.motion !== settings.motion) ensureIntroduction();
    if (!settings.sounds && audio) {audio.pause();audio=null;}
    if (!settings.voice && before.voice) stopSpeech();
    if(!settings.hints&&speechBubble.dataset.kind==='guidance')dismiss();
    if (settings.size !== before.size) resizeCharacter();
    if (!settings.idleReactions) {clearTimeout(idleTimer);idleTimer=null;} else if (before.idleReactions !== settings.idleReactions) planIdle(true);
    if (emit) root.dispatchEvent(new CustomEvent('inta:companion-settings', { bubbles: true, detail: { ...settings, imported:Boolean(imported), importedName:imported?.name || '' } }));
    return { ...settings };
  }
  function setContext(context, message) {
    clearTimeout(hintTimer);hintTimer=null;hintTarget=null;lastHint='';hintCueVersion++;
    stop('context'); idleBudget=2;
    setBubbleExpanded(false);
    currentContext = String(context || 'home');
    const selected = CONTEXT[currentContext] || CONTEXT.home;
    if (currentContext === 'schedule') setRequestState('edit');
    const animation = ANIMATION_IDS[core.inta_companion_context_animation(CONTEXT_IDS[currentContext] ?? 1)];
    if (message || settings.hints) speak(message || selected[0], animation);
    else planIdle();
  }
  function setRequestState(event) {
    const value = typeof event === 'number' ? event : REQUEST_EVENTS[event];
    if (!Number.isInteger(value) || value < 0) return REQUEST_STATES[requestState];
    requestState = core.inta_companion_request_transition(requestState, value);
    root.dataset.requestState = REQUEST_STATES[requestState];
    return REQUEST_STATES[requestState];
  }
  function clearOverlayGeometry() {
    for(const node of [speechBubble,header,menu,studio,bubblePointer]) {
      for(const property of ['height','width','max-height','left','right','top','bottom'])node.style.removeProperty(property);
    }
  }
  function enterPopup(dialog) {
    if(dead||!roaming||!dialog?.open||!dialog.isConnected||dialog.tagName!=='DIALOG')return false;
    if(popup===dialog&&popupDock?.contains(root))return true;
    if(!popup){homeOffset={...(settings.followStyle==='classic'?offset:intended)};homeManual=manualPlacement;popupReturnFocus=homeFocus;}
    closeMenu();closeStudio();dismiss();drag=null;
    moveAnimation?.cancel();moveAnimation=null;
    popupDock?.remove();
    popup=dialog;manualPlacement=false;travel=null;pointerSample=null;issueGuidance=null;dismissedIssueKey='';
    // A fixed, pointer-transparent top-layer child inherits the modal's
    // interactivity without occupying any row or affecting its scroll height.
    popupDock=element('div','companion-popup-portal');
    dialog.append(popupDock);
    popupDock.append(root);
    root.classList.add('popup-companion');
    root.dataset.surface='popup';
    // The wizard's Message INTA action carries its troubleshooting draft.
    // Our independent shortcut opens contact details, and says so here.
    bubbleActions.querySelector('[data-action=contact]').textContent='Contact details';
    clearOverlayGeometry();
    const position=settings.followStyle==='classic'?offset:intended;
    positionAt(position.x,position.y);
    scheduleLayout({classicPopup:true});
    ensureIntroduction();
    return true;
  }
  function leavePopup() {
    if(!popup)return false;
    closeMenu();closeStudio();dismiss();drag=null;
    moveAnimation?.cancel();moveAnimation=null;
    const returnFocus=popupReturnFocus, restoreOffset=homeOffset||{x:0,y:0};
    container.append(root); popupDock?.remove();
    popup=null;popupDock=null;popupReturnFocus=null;homeOffset=null;manualPlacement=homeManual;travel=null;pointerSample=null;issueGuidance=null;dismissedIssueKey='';
    if(popupFrame!==null){cancelAnimationFrame(popupFrame);popupFrame=null;}
    root.classList.remove('popup-companion');
    delete root.dataset.surface;
    bubbleActions.querySelector('[data-action=contact]').textContent='Message INTA';
    clearOverlayGeometry();
    if(data)resizeCharacter();
    positionAt(restoreOffset.x,restoreOffset.y);
    // Closing a native dialog normally restores its invoker. If it was the
    // companion, that node may only be focusable again after it moves home.
    if((!document.activeElement||document.activeElement===document.body)&&returnFocus?.isConnected){
      const target=returnFocus.getClientRects().length?returnFocus:actor;
      if(target.getClientRects().length)target.focus({preventScroll:true});
    }
    return true;
  }
  function visibleViewport() {
    const visual=window.visualViewport;
    return companionViewport({left:visual?.offsetLeft||0,top:visual?.offsetTop||0,width:Math.min(document.documentElement.clientWidth||innerWidth,visual?.width||innerWidth),height:visual?.height||innerHeight});
  }
  function positionAt(x, y) {
    if(roaming){
      const viewport=visibleViewport(),size={width:actor.offsetWidth||124,height:actor.offsetHeight||108};
      intended=companionPosition(x,y,viewport,size);
      layoutOverlays();return;
    }
    const bounds=scene.getBoundingClientRect(), rect=actor.getBoundingClientRect();
    const baseLeft=rect.left-offset.x, baseTop=rect.top-offset.y;
    const minX=Math.min(0,bounds.left+4-baseLeft), maxX=Math.max(0,bounds.right-4-baseLeft-rect.width);
    const minY=Math.min(0,bounds.top+4-baseTop), maxY=Math.max(0,bounds.bottom-4-baseTop-rect.height);
    offset = { x:Math.max(minX,Math.min(maxX,Number(x)||0)), y:Math.max(minY,Math.min(maxY,Number(y)||0)) };
    actor.style.translate = `${offset.x}px ${offset.y}px`;
  }
  const actionSelector='button,a[href],input:not([type=hidden]),textarea,select,summary,label,[contenteditable=true],[tabindex]:not([tabindex="-1"]),[role=button],[role=menuitem],[role=option],canvas,.emulator-display';
  function visibleControlRects(viewport, includeText=false) {
    const scope=popup?.open?popup:document.querySelector('dialog:modal')||document;
    const items=[],text=[];
    const clipped=scope===document?viewport:scope.getBoundingClientRect();
    function box(r,weight){
      const top=Math.max(r.top,viewport.top,clipped.top),left=Math.max(r.left,viewport.left,clipped.left);
      const bottom=Math.min(r.bottom,viewport.bottom,clipped.bottom),right=Math.min(r.right,viewport.right,clipped.right);
      return left<right&&top<bottom?{left,top,right,bottom,weight}:null;
    }
    const invisible=node=>root.contains(node)||node.closest('[hidden],[inert],details:not([open]) > :not(summary)');
    for(const node of scope.querySelectorAll(actionSelector)){
      if(invisible(node)||(node.tagName==='LABEL'&&!node.control))continue;
      const r=box(node.getBoundingClientRect(),node===document.activeElement?100:1);
      if(r&&getComputedStyle(node).visibility==='visible')items.push(r);
    }
    if(includeText){
      const range=document.createRange();
      for(const node of scope.querySelectorAll('h1,h2,h3,h4,h5,h6,p,small,span,caption,figcaption,li,dt,dd,legend,strong,em,pre,blockquote')){
        if(invisible(node)||node.closest(actionSelector)||!box(node.getBoundingClientRect(),1)||getComputedStyle(node).visibility!=='visible')continue;
        for(const child of node.childNodes){
          if(child.nodeType!==3||!child.textContent.trim())continue;
          range.selectNodeContents(child);
          for(const rect of range.getClientRects()){
            const part=box(rect,3);
            if(part)text.push(part);
          }
        }
      }
    }
    return includeText?{items,text}:items;
  }
  const siteHeader=roaming?document.querySelector('.site-header'):null;
  const supportPopup=()=>popup?.matches('#help-dialog,#request-dialog');
  function scheduleLayout(options={}){
    const {classicPopup=false,force=false}=options;
    if(!roaming||popupFrame!==null||dead)return;
    if(settings.followStyle==='classic'&&!force&&(!popup||drag||(!classicPopup&&!supportPopup())))return;
    popupFrame=requestAnimationFrame(()=>{
      popupFrame=null;
      if(dead||drag)return;
      if(settings.followStyle==='classic'&&classicPopup&&popup&&!supportPopup())positionAt(offset.x,offset.y);
      else layoutOverlays();
    });
  }
  // Classic keeps its chosen home unless it covers a site-header target. Keep
  // intended unchanged so scrolling away can restore the character's position.
  function protectPageHeader(viewport,size){
    if(!siteHeader||popup||drag||manualPlacement||siteHeader.getBoundingClientRect().bottom<=intended.y)return intended;
    const targets=[...siteHeader.querySelectorAll('a[href],button')].filter(node=>node.getClientRects().length&&getComputedStyle(node).visibility==='visible')
      .map(node=>node.getBoundingClientRect()).filter(r=>r.width&&r.height&&r.bottom>viewport.top&&r.top<viewport.bottom);
    if(!targets.length)return intended;
    const width=header.offsetWidth||90,height=header.offsetHeight||32;
    const boxesAt=({x,y})=>{
      const left=Math.max(viewport.left+8,Math.min(viewport.right-width-8,x+size.width/2-width/2));
      const top=Math.max(viewport.top+8,Math.min(viewport.bottom-height-8,y+size.height+3));
      return [{left:x,top:y,right:x+size.width,bottom:y+size.height},{left,top,right:left+width,bottom:top+height}];
    };
    const boxes=boxesAt(intended);
    if(safeOverlayOffset(boxes,targets,viewport,{gap:0,inset:0,fixed:true}))return intended;
    // Choose a slot on the right first, but preserve page controls and text
    // when possible rather than simply moving the obstruction elsewhere.
    const preferred={x:viewport.right-size.width-8,y:intended.y};
    const {items,text}=visibleControlRects(viewport,true);
    const find=avoid=>{
      const shift=safeOverlayOffset(boxesAt(preferred),avoid,viewport,{gap:3,inset:8});
      if(!shift)return null;
      const next={x:preferred.x+shift.x,y:preferred.y+shift.y};
      return safeOverlayOffset(boxesAt(next),avoid,viewport,{gap:3,inset:8,fixed:true})?next:null;
    };
    return find([...items,...text])||find(items)||find(targets)||intended;
  }
  if(roaming&&siteHeader)on(document,'scroll',event=>{
    if(settings.followStyle==='classic'&&!popup&&!drag&&!manualPlacement&&event.target===document&&
      (siteHeader.getBoundingClientRect().bottom>intended.y||offset.x!==intended.x||offset.y!==intended.y))scheduleLayout({force:true});
  },{capture:true,passive:true});
  function popupControls(){
    if(!popup)return [];
    const candidates=[...popup.querySelectorAll('input:not([hidden]),textarea,select:not([hidden]),button,a[href]')];
    return candidates.filter(node=>!root.contains(node)&&node.getClientRects().length)
      .slice(0,130).map(node=>({node,rect:node.getBoundingClientRect()}));
  }
  function protectPopupControls(preferred,viewport,size){
    const overlap=(position,rect,height)=>Math.max(0,Math.min(position.x+size.width,rect.right)-Math.max(position.x,rect.left))*
      Math.max(0,Math.min(position.y+height,rect.bottom)-Math.max(position.y,rect.top));
    const controls=popupControls().filter(({rect})=>rect.width&&rect.height&&rect.bottom>viewport.top&&rect.top<viewport.bottom);
    const focused=controls.find(({node})=>node===document.activeElement)?.rect;
    const box=popup.getBoundingClientRect();
    const xs=[preferred.x,viewport.left+8,viewport.right-size.width-8,box.left-size.width-16,box.right+16];
    const ys=[preferred.y,viewport.top+8,viewport.bottom-size.height-44];
    if(focused){ys.push(focused.top-size.height-42,focused.bottom+10);xs.push(focused.left-size.width-10,focused.right+10);}
    const score=p=>controls.reduce((sum,{node,rect})=>sum+overlap(p,rect,size.height+34)*(node===document.activeElement?120:1),0)+
      Math.hypot(p.x-preferred.x,p.y-preferred.y)*2;
    let best=preferred,bestScore=score(best);
    for(const x of xs)for(const y of ys){
      const pos=companionPosition(x,y,viewport,size),value=score(pos);
      if(value<bestScore){best=pos;bestScore=value;}
    }
    return best;
  }
  function layoutClassicOverlays(){
    if(!roaming)return;
    const viewport=visibleViewport(),size={width:actor.offsetWidth||124,height:actor.offsetHeight||108};
    const avoid=[...(popup||document).querySelectorAll('input,textarea,select,button,a[href],canvas,.emulator-display')].filter(node=>!root.contains(node)&&node.getClientRects().length).slice(0,220).map(node=>{const rect=node.getBoundingClientRect();return {...rect.toJSON(),weight:node===document.activeElement?(popup?220:20):node.matches('input,textarea,select,canvas,.emulator-display')?6:1};}).filter(rect=>rect.width&&rect.height&&rect.bottom>viewport.top&&rect.top<viewport.bottom);
    if(hintTarget?.isConnected){const rect=hintTarget.getBoundingClientRect();avoid.push({...rect.toJSON(),weight:10});}
    const compact=popup&&viewport.width<650;
    const desiredWidth=Math.min(compact?(bubbleExpanded?260:224):bubbleExpanded?330:300,Math.max(1,viewport.width-24));
    const maxBubble=compact?Math.min(220,Math.floor(viewport.height*.36)):Math.min(420,viewport.height-24);
    speechBubble.style.width=`${desiredWidth}px`;speechBubble.style.maxHeight=`${maxBubble}px`;
    const place=companionBubble(offset,viewport,size,{width:desiredWidth,height:speechBubble.offsetHeight||(bubbleExpanded?230:150)},avoid);
    speechBubble.style.width=`${place.width}px`;speechBubble.style.maxHeight=`${Math.min(maxBubble,place.maxHeight)}px`;
    const actualHeight=speechBubble.offsetHeight||place.height;
    speechBubble.style.left=`${place.left}px`;speechBubble.style.top=`${Math.max(viewport.top+12,Math.min(place.top,place.regionBottom-actualHeight))}px`;
    const cue=speechBubble.hidden?null:companionCue(place.side,{left:offset.x,top:offset.y,...size},speechBubble.getBoundingClientRect());
    bubblePointer.hidden=!cue;
    if(cue){
      bubblePointer.style.left=`${cue.left}px`;bubblePointer.style.top=`${cue.top}px`;
      speechBubble.dataset.direction=cue.direction;
    }else delete speechBubble.dataset.direction;
    header.style.left=`${Math.max(viewport.left+8,Math.min(viewport.right-(header.offsetWidth||90)-8,offset.x+size.width/2-(header.offsetWidth||90)/2))}px`;header.style.top=`${Math.max(viewport.top+8,Math.min(viewport.bottom-(header.offsetHeight||32)-8,offset.y+size.height+3))}px`;
    menu.style.width=`${Math.min(270,viewport.width-24)}px`;menu.style.maxHeight=`${Math.max(80,viewport.height-24)}px`;
    menu.style.left=`${Math.max(viewport.left+12,Math.min(viewport.right-(menu.offsetWidth||270)-12,offset.x))}px`;menu.style.top=`${Math.max(viewport.top+12,Math.min(viewport.bottom-(menu.offsetHeight||420)-12,offset.y-30))}px`;
    if(studioOpen){studio.style.width=`${Math.min(340,viewport.width-24)}px`;studio.style.maxHeight=`${Math.max(80,viewport.height-24)}px`;studio.style.right='auto';studio.style.bottom='auto';studio.style.left=`${viewport.right-(studio.offsetWidth||340)-12}px`;studio.style.top=`${Math.max(viewport.top+12,viewport.bottom-(studio.offsetHeight||400)-12)}px`;}
    return cue?.direction;
  }
  function layoutOverlays(){
    if(!roaming||!settings.enabled)return;
    const viewport=visibleViewport(),size={width:actor.offsetWidth||124,height:actor.offsetHeight||108};
    offset={...intended};
    actor.style.translate=`${offset.x}px ${offset.y}px`;
    // In both support dialogs the assistant and form share one top layer. Use the
    // existing collision-free placement here, even in Classic mode.
    const classic=settings.followStyle==='classic';
    if(classic&&(!supportPopup()||bubbleExpanded||drag)){
      if(actor.style.scale)actor.style.removeProperty('scale');
      root.removeAttribute('data-yield-actor');root.removeAttribute('data-yield-bubble');
      offset=popup&&!drag?protectPopupControls(intended,viewport,size):protectPageHeader(viewport,size);
      actor.style.translate=`${offset.x}px ${offset.y}px`;
      const direction=layoutClassicOverlays();
      if(!popup&&!drag&&!bubbleExpanded&&hintTarget?.matches('.hero-actions [data-action=schedule]')){
        const target=hintTarget.getBoundingClientRect(),next=companionDestination(target,viewport,size);
        const x=viewport.right-size.width-8,y=target.top-size.height-1,activeSlot=x===offset.x&&y===offset.y;
        if(((next.x===intended.x&&next.y===intended.y)||(next.x===offset.x&&next.y===offset.y)||activeSlot)&&next.x<target.right&&next.x+size.width>target.left&&next.y<target.bottom&&next.y+size.height>target.top){
          const heading=header.getBoundingClientRect(),left=x+(size.width-heading.width)/2,top=y+size.height+3;
          const controls=visibleControlRects(viewport),boxes=[
            {left:x,top:y,right:x+size.width,bottom:y+size.height},
            {left,top,right:left+heading.width,bottom:top+heading.height}
          ];
          const width=speechBubble.offsetWidth,cardLeft=viewport.right-width-12,cardBottom=y-2;
          const height=speechBubble.scrollHeight+2;
          const cardTop=Math.max(cardBottom-height,...controls.filter(r=>r.left<cardLeft+width&&r.right>cardLeft&&r.top<cardBottom).map(r=>r.bottom+2));
          if(!speechBubble.hidden)boxes.push({left:cardLeft,top:cardTop,right:cardLeft+width,bottom:cardBottom});
          if((speechBubble.hidden||cardBottom-cardTop>=height-parseFloat(getComputedStyle(speechBubble).paddingBottom))&&
             safeOverlayOffset(boxes,controls,viewport,{fixed:true,gap:1})){
            intended=offset={x,y};actor.style.translate=`${x}px ${y}px`;
            header.style.left=`${left}px`;header.style.top=`${top}px`;
            if(!speechBubble.hidden){
              speechBubble.style.left=`${cardLeft}px`;speechBubble.style.top=`${cardTop}px`;
              speechBubble.style.maxHeight=`${cardBottom-cardTop}px`;
              bubblePointer.style.left=`${x+size.width/2}px`;bubblePointer.style.top=`${cardBottom}px`;
              return speechBubble.dataset.direction='Up';
            }
          }else if(activeSlot){
            intended=offset=next;actor.style.translate=`${next.x}px ${next.y}px`;
            return layoutClassicOverlays();
          }
        }
      }
      return direction;
    }
    const measured=visibleControlRects(viewport,!manualPlacement);
    const controls=manualPlacement?measured:measured.items;
    const text=manualPlacement?[]:measured.text;
    const avoid=[...controls,...text,...(travel?[travel]:[])];
    hitControls=controls;
    const compact=popup&&viewport.width<650;
    const desiredWidth=Math.min(compact?(bubbleExpanded?260:224):bubbleExpanded?330:300,Math.max(1,viewport.width-24));
    const maxBubble=compact?Math.min(220,Math.floor(viewport.height*.36)):Math.min(420,viewport.height-24);
    speechBubble.style.width=`${desiredWidth}px`;speechBubble.style.maxHeight=`${maxBubble}px`;
    const place=companionBubble(offset,viewport,size,{width:desiredWidth,height:speechBubble.offsetHeight||(bubbleExpanded?230:150)},avoid);
    speechBubble.style.width=`${place.width}px`;speechBubble.style.maxHeight=`${Math.min(maxBubble,place.maxHeight)}px`;
    const actualHeight=speechBubble.offsetHeight||place.height;
    speechBubble.style.left=`${place.left}px`;speechBubble.style.top=`${Math.max(viewport.top+12,Math.min(place.top,place.regionBottom-actualHeight))}px`;
    const headerWidth=header.offsetWidth||90,headerHeight=header.offsetHeight||32;
    let headerLeft=Math.max(viewport.left+8,Math.min(viewport.right-headerWidth-8,offset.x+size.width/2-headerWidth/2));
    let headerTop=Math.max(viewport.top+8,Math.min(viewport.bottom-headerHeight-8,offset.y+size.height+3));
    const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height});
    const actorBoxes=[box(offset.x,offset.y,size.width,size.height),box(headerLeft,headerTop,headerWidth,headerHeight)];
    const baseBubble=speechBubble.getBoundingClientRect();
    const bubbleBoxes=speechBubble.hidden?[]:[baseBubble];
    const stay=settings.followStyle==='stay';
    const safePlace=boxes=>safeOverlayOffset(boxes,avoid,viewport,{gap:2,fixed:stay});
    const full=drag?{x:0,y:0}:safePlace([...actorBoxes,...bubbleBoxes]);
    let actorPlacement=full||safePlace(actorBoxes),actorScale='';
    if(!actorPlacement&&classic){
      // A dense phone form may only have room for a compact character and More.
      // Keep the full-size button and scale only the artwork's hit region.
      const scale=Math.min(1,60/Math.max(size.width,size.height));
      const width=size.width*scale,height=size.height*scale;
      const compactActor=box(offset.x,offset.y,width,height);
      for(const [left,top] of [[offset.x+width+3,offset.y+(height-headerHeight)/2],[offset.x+(width-headerWidth)/2,offset.y+height+3]]){
        const fit=safePlace([compactActor,box(left,top,headerWidth,headerHeight)]);
        if(!fit)continue;
        actorPlacement=fit;headerLeft=left;headerTop=top;
        size.width=width;size.height=height;
        actorScale=String(scale);
        break;
      }
    }
    if(actor.style.scale!==actorScale)actor.style.scale=actorScale;
    root.toggleAttribute('data-yield-actor',!actorPlacement);
    const placement=actorPlacement||{x:0,y:0};
    offset={x:offset.x+placement.x,y:offset.y+placement.y};
    actor.style.translate=`${offset.x}px ${offset.y}px`;
    header.style.left=`${headerLeft+placement.x}px`;header.style.top=`${headerTop+placement.y}px`;
    if(full&&!speechBubble.hidden){
      speechBubble.style.left=`${baseBubble.left+placement.x}px`;speechBubble.style.top=`${baseBubble.top+placement.y}px`;
    }
    let side=place.side, hasBubble=Boolean(full&&!speechBubble.hidden);
    if(!hasBubble&&(actorPlacement||stay)&&!speechBubble.hidden){
      // The anchored pair can be impossible even when another side of the
      // actor has room. Try each side, then a smaller scrollable card.
      const ax=offset.x,ay=offset.y,gap=6;
      const right=actorScale?Math.max(ax+size.width,headerLeft+placement.x+headerWidth):ax+size.width;
      const bottom=actorScale?Math.max(ay+size.height,headerTop+placement.y+headerHeight):headerTop+placement.y+headerHeight;
      const regions=[
        ['above',{...viewport,bottom:ay-gap}],
        ['left',{...viewport,right:ax-gap}],
        ['right',{...viewport,left:right+gap}],
        ['below',{...viewport,top:bottom+gap}]
      ];
      for(const wantedWidth of [...new Set([desiredWidth,Math.min(200,desiredWidth),Math.min(154,desiredWidth)])]){
        if(hasBubble)break;
        for(const heightLimit of [...new Set([maxBubble,Math.min(150,maxBubble),Math.min(102,maxBubble)])]){
          speechBubble.style.width=`${wantedWidth}px`;speechBubble.style.maxHeight=`${heightLimit}px`;
          const realWidth=speechBubble.offsetWidth,realHeight=speechBubble.offsetHeight;
          const candidates=[];
          for(const [edge,region] of regions){
            const left=edge==='right'?region.left+4:edge==='left'?region.right-realWidth-4:ax+(size.width-realWidth)/2;
            const top=edge==='above'?region.bottom-realHeight-4:edge==='below'?region.top+4:ay+(size.height-realHeight)/2;
            const result=safeOverlayOffset([box(left,top,realWidth,realHeight)],avoid,region,{gap:2,inset:4});
            if(result)candidates.push({edge,left:left+result.x,top:top+result.y,score:result.x**2+result.y**2});
          }
          const chosen=candidates.reduce((best,item)=>!best||item.score<best.score?item:best,null);
          if(chosen){
            speechBubble.style.left=`${chosen.left}px`;speechBubble.style.top=`${chosen.top}px`;
            side=chosen.edge;hasBubble=true;break;
          }
        }
      }
    }
    root.toggleAttribute('data-yield-bubble',!hasBubble&&!speechBubble.hidden);
    const cue=hasBubble&&actorPlacement?companionCue(side,{left:offset.x,top:offset.y,...size},speechBubble.getBoundingClientRect()):null;
    hitSurfaces=[...(actorPlacement?[actor.getBoundingClientRect(),header.getBoundingClientRect()]:[]),...(hasBubble?[speechBubble.getBoundingClientRect()]:[])];
    bubblePointer.hidden=!cue;
    if(cue){
      bubblePointer.style.left=`${cue.left}px`;bubblePointer.style.top=`${cue.top}px`;
      speechBubble.dataset.direction=cue.direction;
    }else delete speechBubble.dataset.direction;
    menu.style.width=`${Math.min(270,viewport.width-24)}px`;menu.style.maxHeight=`${Math.max(80,viewport.height-24)}px`;
    menu.style.left=`${Math.max(viewport.left+12,Math.min(viewport.right-(menu.offsetWidth||270)-12,offset.x))}px`;menu.style.top=`${Math.max(viewport.top+12,Math.min(viewport.bottom-(menu.offsetHeight||420)-12,offset.y-30))}px`;
    if(studioOpen){studio.style.width=`${Math.min(340,viewport.width-24)}px`;studio.style.maxHeight=`${Math.max(80,viewport.height-24)}px`;studio.style.right='auto';studio.style.bottom='auto';studio.style.left=`${viewport.right-(studio.offsetWidth||340)-12}px`;studio.style.top=`${Math.max(viewport.top+12,viewport.bottom-(studio.offsetHeight||400)-12)}px`;}
    return cue?.direction;
  }
  async function visit(target,message){
    if(!roaming||!settings.enabled||popup)return;
    const ticket=++hintCueVersion;
    hintTarget=target;
    if(target?.getBoundingClientRect&&settings.roam&&settings.followStyle!=='stay'&&(settings.followStyle==='classic'||(!manualPlacement&&!travel))&&!drag&&!actionMenuOpen&&!studioOpen){
      const rect=target.getBoundingClientRect(),viewport=visibleViewport();
      if(rect.width&&rect.height&&rect.bottom>viewport.top&&rect.top<viewport.bottom){
        const next=companionDestination(rect,viewport,{width:actor.offsetWidth||124,height:actor.offsetHeight||108});
        if(!await moveTo(next.x,next.y,true,false))return;
      }
    }
    if(message&&ticket===hintCueVersion&&target?.isConnected&&!paused&&settings.hints)speak(message,'Explain',{pointToBubble:true});
  }
  function dismiss(user=false){if(user){stopSpeech();if(speechBubble.dataset.kind==='guidance'&&issueGuidance)dismissedIssueKey=issueGuidance.key;}hintCueVersion++;hintTarget=null;clearTimeout(bubbleTimer);bubbleTimer=null;speechBubble.hidden=true;bubblePointer.hidden=true;setBubbleExpanded(false);scheduleLayout();}
  async function moveTo(x,y,animate=true,playClip=true) {
    const visible=roaming?actor.getBoundingClientRect():null;
    const origin=moveAnimation&&visible?{x:visible.left,y:visible.top}:{...offset};
    moveAnimation?.cancel();moveAnimation=null;
    const direction=Math.abs(x-origin.x)>Math.abs(y-origin.y)?(x<origin.x?'Left':'Right'):(y<origin.y?'Up':'Down');
    const playback=active()&&animate&&playClip?play(stateAnimations(`Moving${direction}`,[`Move${direction}`,...directionalGestures(direction)])):Promise.resolve(true);
    positionAt(x,y);
    const safeTravel=()=>{
      if(!roaming)return true;
      const x=actor.offsetWidth,y=actor.offsetHeight;
      const sweep={left:Math.min(origin.x,offset.x),top:Math.min(origin.y,offset.y),
        right:Math.max(origin.x,offset.x)+x,bottom:Math.max(origin.y,offset.y)+y};
      return !visibleControlRects(visibleViewport()).some(r=>sweep.left<r.right+2&&sweep.right>r.left-2&&sweep.top<r.bottom+2&&sweep.bottom>r.top-2);
    };
    if(active()&&animate&&typeof actor.animate==='function'&&Math.hypot(offset.x-origin.x,offset.y-origin.y)>2&&(settings.followStyle==='classic'||safeTravel())) {
      const movement=actor.animate([{translate:`${origin.x}px ${origin.y}px`},{translate:`${offset.x}px ${offset.y}px`}],{duration:playClip?650:280,easing:'ease-in-out'});moveAnimation=movement;
      try{await movement.finished;}catch{return false;}
      if(moveAnimation===movement)moveAnimation=null;
    }
    await playback;return true;
  }
  function gestureAt(x,y) {
    const rect=actor.getBoundingClientRect(), dx=(Number(x)||0)-(rect.left+rect.width/2),dy=(Number(y)||0)-(rect.top+rect.height/2);
    const direction=Math.abs(dx)>Math.abs(dy)?(dx<0?'Left':'Right'):(dy<0?'Up':'Down');
    return play([...directionalGestures(direction),'Explain','Process']);
  }
  function visibility() { if (!active()) suspendAtVisiblePose(); else ensureIntroduction(); }

  on(root, 'pointerdown', () => { userInteracted = true; });
  on(dismissBubble,'click',()=>dismiss(true));
  on(speechBubble,'pointerenter',()=>{clearTimeout(bubbleTimer);bubbleTimer=null;});
  on(speechBubble,'pointerleave',tuckBubbleSoon);
  on(speechBubble,'focusin',()=>{clearTimeout(bubbleTimer);bubbleTimer=null;});
  on(speechBubble,'focusout',()=>queueMicrotask(tuckBubbleSoon));
  on(speechBubble,'keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss(true);actor.focus({preventScroll:true});}
  });
  on(document,'focusin',event=>{if(!popup&&root.contains(event.target))homeFocus=event.target;else if(!popup&&!event.target.closest?.('dialog[open]'))homeFocus=null;});
  function showIssueGuidance(expanded=false){
    const model=issueGuidance;
    if(!popup||!model||!settings.enabled||!settings.hints||(!expanded&&(actionMenuOpen||studioOpen||model.key===dismissedIssueKey)))return;
    if(expanded){dismissedIssueKey='';void speak(`${model.title} ${model.hint}`,'Explain',{expanded:true});}
    const heading=element('strong','companion-guidance-title',model.title);
    bubbleText.replaceChildren(heading,document.createTextNode(model.hint));
    guidanceTools.replaceChildren();
    if(model.tool){
      const link=element('a','',model.tool.label);link.href=model.tool.url;link.target='_blank';link.rel='noopener noreferrer';guidanceTools.append(link);
    }
    guidanceTools.hidden=!model.tool;
    speechBubble.dataset.kind='guidance';speechBubble.hidden=false;
    setBubbleExpanded(expanded||speechBubble.contains(document.activeElement));
    layoutOverlays();
    // Visual assistance while typing is deliberately silent and never focuses
    // the bubble. An explicit click can still play the character's gesture.

  }
  if(roaming)on(document,'pointermove',event=>{
    if(event.pointerType!=='mouse'||event.buttons||!settings.enabled||!settings.roam||settings.followStyle!=='smart'||drag||actionMenuOpen||studioOpen)return;
    const point={x:event.clientX,y:event.clientY,t:event.timeStamp};
    const previous=pointerSample;pointerSample=point;
    if(root.contains(event.target))return;
    if(travel){
      const inside=r=>point.x>=r.left-12&&point.x<=r.right+12&&point.y>=r.top-12&&point.y<=r.bottom+12;
      if(inside(travel)||inside(travel.target))return;
      travel=null;scheduleLayout();
    }
    if(!previous)return;
    const likely=companionApproach(previous,point,hitControls,hitSurfaces);
    if(likely){
      moveAnimation?.cancel();moveAnimation=null;
      travel=likely;layoutOverlays();
    }
  },{capture:true,passive:true});
  if(roaming)on(document,'pointerleave',()=>{pointerSample=null;if(travel){travel=null;scheduleLayout();}},{passive:true});
  on(document,'focusin',event=>{if(settings.followStyle==='classic')scheduleLayout({classicPopup:true});else if(!root.contains(event.target))scheduleLayout();});
  on(document,'input',event=>{if(!root.contains(event.target))scheduleLayout();});
  on(document,'scroll',event=>{if(settings.followStyle==='classic'){if(popup?.contains(event.target))scheduleLayout({classicPopup:true});}else if(!root.contains(event.target))scheduleLayout();},{capture:true,passive:true});
  const layoutObserver=roaming&&typeof MutationObserver==='function'?new MutationObserver(records=>{
    if(records.some(record=>!root.contains(record.target)))scheduleLayout();
  }):null;
  layoutObserver?.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','aria-expanded','inert']});
  const siteResize=roaming&&typeof ResizeObserver==='function'?new ResizeObserver(scheduleLayout):null;
  siteResize?.observe(document.body);
  on(document,'inta:issue-guidance',event=>{
    const detail=event.detail;
    if(!popup||!detail||detail.dialog&&detail.dialog!==popup)return;
    if(!detail.active){issueGuidance=null;dismissedIssueKey='';if(speechBubble.dataset.kind==='guidance')dismiss();return;}
    if(!popup.matches('#help-dialog,#request-dialog')||typeof detail.hint!=='string'||typeof detail.key!=='string')return;
    const url=detail.tool&&safeHelpURL(detail.tool.url);
    const prior=issueGuidance;
    issueGuidance={key:detail.key.slice(0,300),title:String(detail.title||'A useful next step').slice(0,100),
      hint:detail.hint.trim().slice(0,380),tool:url?{url,label:String(detail.tool.label||'Official guidance').slice(0,120)}:null};
    if(prior?.key!==issueGuidance.key&&issueGuidance.key!==dismissedIssueKey&&
      (issueGuidance.key!=='other'||speechBubble.dataset.kind==='guidance'&&!speechBubble.hidden))showIssueGuidance();
  });
  on(questionForm,'submit',event=>{event.preventDefault();const issue=questionInput.value.trim();if(!issue)return;if(onQuestion)onQuestion(issue);else root.dispatchEvent(new CustomEvent('inta:question',{bubbles:true,detail:{issue}}));});
  on(root, 'keydown', () => { userInteracted = true; });
  on(root, 'click', event => {
    const command=event.target.closest('[data-command]')?.dataset.command;
    if(command) {
      if(command==='studio')openStudio();
      else if(command==='play') {enqueue(animationSelect.value);studioStatus.textContent=`Queued: ${animationSelect.selectedOptions[0]?.textContent || animationSelect.value}.`;}
      else if(command==='demo') {closeMenu();littleShow();studioStatus.textContent='A little show is queued. Stop ends it immediately.';}
      else if(command==='stop') {stop();restingFrame();studioStatus.textContent='Stopped. No actions remain queued.';}
      else if(command==='tip') {closeMenu();stop();speak(TIPS[tipIndex++%TIPS.length],'Suggest');}
      else if(command==='speak')enqueue({type:'speak',text:messageInput.value});
      else if(command==='think')enqueue({type:'think',text:messageInput.value});
      else if(command==='gesture')enqueue({type:'gesture',x:scene.getBoundingClientRect().left,y:scene.getBoundingClientRect().top});
      else if(command==='reset') {stop();manualPlacement=false;travel=null;const viewport=visibleViewport();positionAt(roaming?viewport.right-155:0,roaming?viewport.bottom-190:0);setSettings({size:'normal'},true);restingFrame();studioStatus.textContent='Original size and position restored.';}
      else if(['left','right','up','down'].includes(command)) {stop();manualPlacement=true;travel=null;moveTo(offset.x+(command==='left'?-45:command==='right'?45:0),offset.y+(command==='up'?-35:command==='down'?35:0));}
      return;
    }
    const control = event.target.closest('[data-action]');
    if (control) {
      const action = control.dataset.action;
      // Native mail/phone links are deliberately kept as real links. The host callback
      // only receives UI navigation actions so a click cannot open two mail clients.
      if (action === 'email' || action === 'call') { closeMenu(); play(action === 'email' ? 'SendMail' : 'Explain'); return; }
      dispatch(action); return;
    }
    const setting = event.target.closest('[data-setting]');
    if (setting) { const key = setting.dataset.setting; if(key==='enabled')hideCompanion(true);else setSettings({ [key]: !settings[key] }, true); }
  });
  on(menuButton, 'click', () => actionMenuOpen ? closeMenu() : openMenu());
  on(root, 'contextmenu', event => { if (event.target.closest('.companion-actor')) { event.preventDefault(); openMenu(); } });
  on(actor, 'keydown', event => {
    if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') { event.preventDefault(); openMenu(); }
    if(roaming&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();stop();manualPlacement=true;travel=null;positionAt(offset.x+(event.key==='ArrowLeft'?-35:event.key==='ArrowRight'?35:0),offset.y+(event.key==='ArrowUp'?-35:event.key==='ArrowDown'?35:0));}
    if(event.key==='Escape'&&!speechBubble.hidden){event.preventDefault();event.stopPropagation();dismiss(true);}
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
    if (event.key === 'Tab'&&!popup) closeMenu();
  });
  on(document, 'pointerdown', event => { if(!popup&&!root.contains(event.target)){if(actionMenuOpen)closeMenu();if(roaming)dismiss();} });
  on(document, 'focusin', event => { if (!popup&&!root.contains(event.target)) {closeMenu();if(studioOpen)closeStudio();if(roaming&&event.target.matches?.('input,textarea,select,button,a,[tabindex]'))dismiss();} });
  on(studioClose,'click',()=>closeStudio(true));
  on(studio,'keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeStudio(true);}});
  on(studioSelect,'change',()=>setSettings({character:studioSelect.value},true));
  on(sizeSelect,'change',()=>setSettings({size:sizeSelect.value},true));
  for (const [key,control] of Object.entries(voiceFields)) {
    on(control,'change',()=>storeVoiceSettings({
      ...currentVoicePreferences(),
      [key]:control.type === 'range' ? control.valueAsNumber : control.value,
    }));
  }
  on(voicePreview,'click',()=>{
    userInteracted=true;
    speak(currentPerformance().greeting,'Explain',{previewVoice:true});
  });
  on(voiceReset,'click',()=>storeVoiceSettings({}));
  on(pairing,'input',()=>{stopSpeech();refreshVoicePanel();});
  if (globalThis.speechSynthesis?.addEventListener) on(speechSynthesis,'voiceschanged',()=>{if(studioOpen)refreshVoicePanel();});
  on(fileInput,'change',async()=>{const file=fileInput.files?.[0];if(!file)return;try{await importCharacter(file);}catch(error){if(error.name!=='AbortError')studioStatus.textContent=error.message||'This character could not be read.';}finally{fileInput.value='';}});
  on(actor, 'click', () => {
    if (dragged) { dragged = false; return; }
    stop('context');idleBudget=2;
    if(popup&&settings.hints&&issueGuidance){showIssueGuidance(true);return;}
    speak(currentPerformance().greeting,'Wave',{expanded:true});
  });
  on(wave, 'click', () => { speak('Hello! Make yourself at home.', 'Wave'); });
  on(select, 'change', () => setSettings({ character: select.value }, true));
  on(actor, 'pointerenter', () => { if (!current && !actionQueue.busy && active()) play(['IdleHeadScratch', 'IdleEyeBrowRaise', 'LookUp', 'Acknowledge']); });
  on(actor, 'pointerdown', event => {
    if (event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY, start: { ...offset }, pointer: event.pointerId }; dragged = false;
    actor.setPointerCapture(event.pointerId);
  });
  on(actor, 'pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) { dragged = true; manualPlacement=true; travel=null; stop(); positionAt(drag.start.x + dx, drag.start.y + dy); }
  });
  on(actor, 'pointerup', () => { drag = null; if(dragged&&!current)restingFrame();scheduleLayout(); });
  on(actor, 'pointercancel', () => { drag = null; dragged = false; restingFrame();scheduleLayout(); });
  on(actor, 'lostpointercapture', () => { drag = null; scheduleLayout(); });
  on(document, 'visibilitychange', visibility);
  if (reduced.addEventListener) on(reduced, 'change', () => { syncSettings(); visibility(); });
  on(document, 'pointerover', event => {
    const target = event.target.closest?.('[data-mascot-hint]');
    const message = target?.dataset.mascotHint;
    if(!message||message===lastHint||!settings.hints||!settings.enabled||root.contains(target)||target.contains(event.relatedTarget)||(bubbleExpanded&&speechBubble.contains(document.activeElement)))return;
    clearTimeout(hintTimer);
    hintTimer=setTimeout(()=>{
      hintTimer=null;
      if(!target.isConnected||!target.matches(':hover')||!settings.enabled||!settings.hints||paused)return;
      lastHint=message;visit(target,message);
    },550);
  });
  on(document,'pointerout',event=>{
    const target=event.target.closest?.('[data-mascot-hint]');
    if(target&&!target.contains(event.relatedTarget)){clearTimeout(hintTimer);hintTimer=null;}
  });
  const relayout=()=>{const position=settings.followStyle==='classic'?offset:intended;return data?resizeCharacter():positionAt(position.x,position.y);};
  on(window,'resize',relayout);
  if(roaming){const viewport=visibleViewport();positionAt(viewport.right-155,viewport.bottom-190);if(window.visualViewport){on(window.visualViewport,'resize',relayout);on(window.visualViewport,'scroll',()=>settings.followStyle==='classic'?positionAt(offset.x,offset.y):relayout());}document.fonts?.ready.then(()=>{if(!dead)relayout();});on(document,'focusin',event=>{const target=event.target.closest?.('[data-mascot-hint]');if(target&&settings.hints&&target.dataset.mascotHint!==lastHint){lastHint=target.dataset.mascotHint;visit(target,lastHint);}});}
  let observer = null;
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(entries => { inView = entries[0]?.isIntersecting ?? true; visibility(); }, { threshold: 0.05 });
    observer.observe(root);
  }
  syncSettings();
  const ready = settings.enabled ? Promise.all([loadCharacter(), loadBehaviorCore().then(result => { if (!dead) { core = result.core; runtime = result.runtime; root.dataset.runtime = runtime; } })]) : Promise.resolve();
  return Object.freeze({
    ready, element: root, setSettings, setContext, setRequestState, speak, think, play, moveTo, gestureAt, visit, dismiss, stop,
    enqueue, sequence, show:showCompanion, hide:hideCompanion, importCharacter,
    openStudio, enterPopup, leavePopup,
    pause() { if(paused)return; paused = true; clearTimeout(bubbleTimer);bubbleTimer=null;suspendAtVisiblePose(); },
    resume() { if(!paused)return; paused = false; ensureIntroduction(); planIdle();tuckBubbleSoon();if(roaming)layoutOverlays(); },
    animations() { return data ? Object.keys(data.animations) : []; },
    hasAnimation(name) { return Boolean(data&&animationKey(name)); },
    getSettings() { return { ...settings }; },
    getState() { return { context: currentContext, requestState: REQUEST_STATES[requestState], runtime, loaded: Boolean(data), character: settings.character, imported:Boolean(imported), importedName:imported?.name||'', animating: Boolean(current), queued:actionQueue.length, paused, enabled: settings.enabled, reducedMotion: reduced.matches, position:{...offset} }; },
    destroy() { if (dead) return; dead = true; generation++;clearTimeout(bubbleTimer); stop(); nativePreview.dispose(); if(popupFrame!==null)cancelAnimationFrame(popupFrame); importCancel?.(); importWorker?.terminate(); if(imported)URL.revokeObjectURL(imported.url); abort.abort(); observer?.disconnect(); layoutObserver?.disconnect(); siteResize?.disconnect(); removers.forEach(remove => remove()); root.remove();popupDock?.remove();popup=null;popupDock=null; },
  });
}
