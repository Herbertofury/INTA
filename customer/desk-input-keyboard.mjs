// Original, unbranded reconstructions of two identifiable full-size keyboards.
const HARDWARE = Object.freeze({
  classic: {
    title: 'Unicomp Classic 104 · white',
    short: 'Classic 104',
    reference: 'https://www.pckeyboard.com/page/product/UNI044A',
  },
  gaming: {
    title: 'HyperX Alloy Origins · RGB',
    short: 'Alloy Origins',
    reference: 'https://hyperx.com/products/hyperx-alloy-origins-mechanical-gaming-keyboard',
  },
});
// The original 104-key bottom row is retained: the same 1.25-unit
// modifier family as on the modern ANSI gaming keyboard.
// https://www.pckeyboard.com/mm5/graphics/Product%20Chassis%20Information.pdf
const spec = (code, key, label = key, width = 1, shift, name = key) =>
  ({ code, key, label, width, shift, name });
const letterRow = (letters) => [...letters].map(
  (key) => spec('Key' + key.toUpperCase(), key, key.toUpperCase()));
const digitRow = [...'1234567890'].map(
  (key, i) => spec('Digit' + key, key, key, 1, '!@#$%^&*()'[i]));
const mod = (code, key, label, width = 1.25) => spec(code, key, label, width);
const nav = (key, label = key) => spec(key, key, label);
const NATIVE_MODS = { Shift: 'shiftKey', Control: 'ctrlKey', Alt: 'altKey', Meta: 'metaKey' };
const CONTROL_LEGEND = new Set([
  'Escape', 'PrintScreen', 'ScrollLock', 'Pause', 'Tab', 'CapsLock', 'Backspace',
  'Enter', 'Shift', 'Control', 'Alt', 'Meta', 'ContextMenu', 'NumLock',
]);
const functionRow = [
  nav('Escape', 'Esc'), { gap: 1 },
  ...[1,2,3,4].map(i => nav('F'+i)), { gap: .5 },
  ...[5,6,7,8].map(i => nav('F'+i)), { gap: .5 },
  ...[9,10,11,12].map(i => nav('F'+i)),
];
const rows = [
  [spec('Backquote', '`', '`', 1, '~'), ...digitRow,
    spec('Minus', '-', '-', 1, '_'), spec('Equal', '=', '=', 1, '+'),
    spec('Backspace', 'Backspace', 'Backspace', 2)],
  [spec('Tab', 'Tab', 'Tab', 1.5), ...letterRow('qwertyuiop'),
    spec('BracketLeft', '[', '[', 1, '{'), spec('BracketRight', ']', ']', 1, '}'),
    spec('Backslash', '\\', '\\', 1.5, '|')],
  [spec('CapsLock', 'CapsLock', 'Caps Lock', 1.75), ...letterRow('asdfghjkl'),
    spec('Semicolon', ';', ';', 1, ':'), spec('Quote', "'", "'", 1, '"'),
    spec('Enter', 'Enter', 'Enter', 2.25)],
  [mod('ShiftLeft', 'Shift', 'Shift', 2.25), ...letterRow('zxcvbnm'),
    spec('Comma', ',', ',', 1, '<'), spec('Period', '.', '.', 1, '>'),
    spec('Slash', '/', '/', 1, '?'), mod('ShiftRight', 'Shift', 'Shift', 2.75)],
  [mod('ControlLeft', 'Control', 'Ctrl'), mod('MetaLeft', 'Meta', '◆'),
    mod('AltLeft', 'Alt', 'Alt'), spec('Space', ' ', '', 6.25, undefined, 'Space'),
    mod('AltRight', 'Alt', 'Alt'), mod('MetaRight', 'Meta', '◆'),
    spec('ContextMenu', 'ContextMenu', '☰', 1.25, undefined, 'Menu'),
    mod('ControlRight', 'Control', 'Ctrl')],
];
const navigation = [
  nav('PrintScreen', 'Print'), nav('ScrollLock', 'Scroll'), nav('Pause', 'Pause'),
  nav('Insert', 'Ins'), nav('Home'), nav('PageUp', 'Pg↑'),
  nav('Delete', 'Del'), nav('End'), nav('PageDown', 'Pg↓'),
  { gap: 1 }, { gap: 1 }, { gap: 1 },
  { gap: 1 }, nav('ArrowUp', '↑'), { gap: 1 },
  nav('ArrowLeft', '←'), nav('ArrowDown', '↓'), nav('ArrowRight', '→'),
];
const pad = (code, key, secondary, column, row, w = 1, h = 1) => ({
  ...spec('Numpad'+code, key, key, 1, undefined, 'Numpad '+(key === 'Enter' ? 'Enter' : key)),
  secondary, grid: `${row} / ${column} / span ${h} / span ${w}`,
});
const keypad = [
  { ...nav('NumLock', 'Num'), grid: '1/1' },
  pad('Divide', '/', null, 2, 1), pad('Multiply', '*', null, 3, 1), pad('Subtract', '-', null, 4, 1),
  pad('7', '7', 'Home', 1, 2), pad('8', '8', 'ArrowUp', 2, 2), pad('9', '9', 'PageUp', 3, 2),
  pad('Add', '+', null, 4, 2, 1, 2),
  pad('4', '4', 'ArrowLeft', 1, 3), pad('5', '5', 'Clear', 2, 3), pad('6', '6', 'ArrowRight', 3, 3),
  pad('1', '1', 'End', 1, 4), pad('2', '2', 'ArrowDown', 2, 4), pad('3', '3', 'PageDown', 3, 4),
  { ...pad('Enter', 'Enter', null, 4, 4, 1, 2), label: '↵' },
  pad('0', '0', 'Insert', 1, 5, 2), pad('Decimal', '.', 'Delete', 3, 5),
];
const padLegend = { Home:'Home', ArrowUp:'↑', PageUp:'Pg↑', ArrowLeft:'←', Clear:'',
  ArrowRight:'→', End:'End', ArrowDown:'↓', PageDown:'Pg↓', Insert:'Ins', Delete:'Del' };

export function mountDeskKeyboard(root, { onKey, onProfile = () => {} } = {}) {
  if (!root || typeof onKey !== 'function') throw new TypeError('Keyboard needs a host and onKey.');
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const abort = new AbortController();
  const navigationKeys = new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown','Backspace','Delete']);
  const node = (tag, className, text) => {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const deck = node('section', 'dk');
  deck.setAttribute('aria-label', 'Practice keyboard');
  const controls = node('details', 'dk-controls');
  const control = node('label', 'dk-profile', 'Keyboard ');
  const chooser = node('select', 'dk-chooser');
  for (const [value, label] of [['classic', 'Classic · white'], ['gaming', 'Gaming · RGB']]) {
    const option = node('option', '', label);
    option.value = value;
    option.title = HARDWARE[value].title;
    chooser.append(option);
  }
  control.append(chooser);
  const help = node('a', 'dk-help');
  help.target = '_blank';
  help.rel = 'noopener noreferrer';
  controls.append(node('summary','dk-settings-summary','Keyboard settings'),control, help);

  const frame = node('div', 'dk-frame');
  const face = node('div', 'dk-face');
  const plaque = node('div', 'dk-plaque');
  plaque.setAttribute('aria-hidden', 'true');
  plaque.append(node('span', 'dk-model'));
  const lamps = node('div', 'dk-lamps');
  const lampNodes = new Map();
  for (const [key, name] of [['NumLock','Num'], ['CapsLock','Caps'], ['ScrollLock','Scroll']]) {
    const lamp = node('span', 'dk-lamp', name);
    lamp.setAttribute('aria-hidden', 'true');
    lamps.append(lamp);
    lampNodes.set(key, lamp);
  }
  face.append(plaque, lamps);
  const cable = node('span', 'dk-cable');
  cable.setAttribute('aria-hidden', 'true');

  const layout = node('div', 'dk-layout');
  layout.setAttribute('role', 'group');
  layout.setAttribute('aria-label', 'Keys: use arrow keys to choose a key, then press Enter or Space to send it.');
  const typing = node('div', 'dk-typing');
  const navCluster = node('div', 'dk-nav');
  const padCluster = node('div', 'dk-pad');
  const byCode = new Map();
  const modifiers = new Map();
  const initialLocks = { NumLock: true, CapsLock: false, ScrollLock: false };
  const locks = { ...initialLocks };
  let currentProfile;
  let activeButton;
  let lastPressed;
  let feedbackTimer;
  let held, heldTimer, swallowClick;

  function makeKey(data, i) {
    if (data.gap) {
      const gap = node('span', 'dk-gap');
      gap.style.setProperty('--dk-key-width', data.gap);
      gap.setAttribute('aria-hidden', 'true');
      return gap;
    }
    const key = node('button', 'dk-key');
    key.type = 'button';
    key.dataset.dkCode = data.code;
    key.setAttribute('aria-label', data.name);
    key.tabIndex = -1;
    key.title = data.name;
    key.style.setProperty('--dk-key-width', data.width);
    key.style.setProperty('--dk-light', `${230 + i * 11}`);
    if (data.grid) key.style.gridArea = data.grid;
    if (data.shift || data.secondary) key.classList.add('dk-key-dual');
    if (CONTROL_LEGEND.has(data.key) || data.key.length > 1 || /^F\d+$/.test(data.code)) key.classList.add('dk-key-control');
    if (['PrintScreen','ScrollLock','Pause','NumLock'].includes(data.code)) key.classList.add('dk-key-system');
    if (data.name.length > 1 && data.label.length > 4) key.classList.add('dk-key-long');
    if (/^Key[WASD]$/.test(data.code)) key.classList.add('dk-key-wasd');
    if (/^Key[FJ]$/.test(data.code) || data.code === 'Numpad5') key.classList.add('dk-key-home');
    if (data.code === 'Space') key.classList.add('dk-key-space');
    const legend = node('span', 'dk-legend');
    legend.setAttribute('aria-hidden', 'true');
    if (data.shift) legend.append(node('span', 'dk-legend-alt', data.shift));
    const nativeLegends = {
      Tab: '⇥', Backspace: '←', Enter: '↵', Shift: '⇧', CapsLock: null,
      Meta: '⊞', ContextMenu: '▤', NumLock: null,
    };
    const legendMark = nativeLegends[data.key];
    legend.append(node('span', 'dk-legend-main', data.key === 'Meta' ? legendMark : data.label));
    const compactLegend = { Backspace:'Bksp', CapsLock:'Caps' }[data.code];
    if (compactLegend) legend.append(node('span', 'dk-legend-short', compactLegend));
    if (legendMark && data.key !== 'Meta' && data.key !== 'ContextMenu' && data.code !== 'NumpadEnter') {
      legend.append(node('span', 'dk-legend-mark', legendMark));
    }
    const systemLegend = { PrintScreen:'SysRq', ScrollLock:'Lock', Pause:'Break', NumLock:'Lock' }[data.code];
    if (systemLegend) legend.append(node('span', 'dk-legend-alt', systemLegend));
    if (data.secondary && padLegend[data.secondary]) {
      legend.append(node('span', 'dk-legend-alt', padLegend[data.secondary]));
    }
    key.append(legend);
    byCode.set(data.code, { data, button: key });
    return key;
  }

  for (const [i, row] of [functionRow, ...rows].entries()) {
    const el = node('div', i === 0 ? 'dk-row dk-function' : 'dk-row');
    row.forEach((key, j) => el.append(makeKey(key, j)));
    typing.append(el);
  }
  navigation.forEach((key, i) => navCluster.append(makeKey(key, i % 3 + 13)));
  keypad.forEach((key, i) => padCluster.append(makeKey(key, i % 4 + 16)));
  layout.append(typing, navCluster, padCluster);
  frame.append(cable, layout, face, node('div', 'dk-front'));
  deck.append(controls, frame);
  root.append(deck);

  function focusKey(key, focus = false) {
    if (activeButton) activeButton.tabIndex = -1;
    activeButton = key;
    activeButton.tabIndex = 0;
    if (focus) activeButton.focus();
  }
  focusKey(byCode.get('KeyF').button);

  function renderState() {
    for (const [key, indicator] of lampNodes) indicator.dataset.on = String(locks[key]);
    for (const { data, button } of byCode.values()) {
      if (Object.hasOwn(locks, data.key)) button.setAttribute('aria-pressed', String(locks[data.key]));
      if (Object.hasOwn(NATIVE_MODS, data.key)) {
        button.setAttribute('aria-pressed', String(modifiers.get(data.key) === data.code));
      }
    }
  }

  function setProfile(profileId, { notify = true } = {}) {
    if (!['classic', 'gaming'].includes(profileId)) return false;
    if (profileId !== currentProfile) {
      currentProfile = profileId;
      deck.dataset.profile = profileId;
      chooser.value = profileId;
      const model = HARDWARE[profileId];
      plaque.querySelector('.dk-model').textContent = model.short;
      help.textContent = model.title;
      help.href = model.reference;
      help.setAttribute('aria-label', `${model.title} hardware reference (opens in a new tab)`);
      if (notify) onProfile(profileId);
    }
    return true;
  }
  setProfile('classic', { notify: false });
  renderState();

  function sendKey(data, button) {
    if (Object.hasOwn(NATIVE_MODS, data.key)) {
      if (modifiers.get(data.key) === data.code) modifiers.delete(data.key);
      else modifiers.set(data.key, data.code);
    }
    if (Object.hasOwn(locks, data.key)) locks[data.key] = !locks[data.key];
    const shiftKey = modifiers.has('Shift');
    let resolved = data.key;
    if (data.secondary && (locks.NumLock === shiftKey)) resolved = data.secondary;
    else if (data.shift && shiftKey) resolved = data.shift;
    else if (/^Key[A-Z]$/.test(data.code) && (locks.CapsLock !== shiftKey)) {
      resolved = resolved.toUpperCase();
    }
    const payload = { key: resolved, code: data.code, shiftKey, ctrlKey: modifiers.has('Control'),
      altKey: modifiers.has('Alt'), metaKey: modifiers.has('Meta'), capsLock: locks.CapsLock,
      numLock: locks.NumLock, scrollLock: locks.ScrollLock, repeat: false,
      location: data.code.startsWith('Numpad') || data.code === 'NumLock' ? 3
        : data.code.endsWith('Left') && Object.hasOwn(NATIVE_MODS, data.key) ? 1
          : data.code.endsWith('Right') && Object.hasOwn(NATIVE_MODS, data.key) ? 2 : 0 };
    if (!Object.hasOwn(NATIVE_MODS, data.key) && !Object.hasOwn(locks, data.key)) modifiers.clear();
    renderState();
    deliverKey(payload, button);
    return payload;
  }

  function deliverKey(payload, button) {
    if (lastPressed) lastPressed.classList.remove('dk-key-struck');
    clearTimeout(feedbackTimer);
    lastPressed = button;
    lastPressed.classList.add('dk-key-struck');
    feedbackTimer = setTimeout(() => lastPressed?.classList.remove('dk-key-struck'), 105);
    onKey(payload);
  }
  function stopHold() {
    clearTimeout(heldTimer);
    heldTimer = null;
    held = null;
  }
  function repeatHeld() {
    const press = held;
    if (!press || doc.hidden || !press.button.getClientRects().length) { stopHold(); return; }
    if (!press.payload) {
      swallowClick = { button:press.button, id:press.id };
      focusKey(press.button);
      press.payload = sendKey(press.data, press.button);
    } else {
      deliverKey({ ...press.payload, repeat:true }, press.button);
    }
    if (held===press) heldTimer=setTimeout(repeatHeld,80);
  }

  chooser.addEventListener('change', () => {stopHold();setProfile(chooser.value);});
  const getButton = (target) => target?.closest?.('[data-dk-code]');
  layout.addEventListener('pointerdown', (event) => {
    const button=getButton(event.target);
    if (event.button!==0||!button) return;
    event.preventDefault();
    if (held && held.id!==event.pointerId) return;
    stopHold();
    swallowClick=null;
    const {data}=byCode.get(button.dataset.dkCode);
    const candidate=data.secondary && locks.NumLock===modifiers.has('Shift')?data.secondary:data.key;
    if (modifiers.has('Control')||modifiers.has('Alt')||modifiers.has('Meta')||
       !(Array.from(candidate).length===1||navigationKeys.has(candidate))) return;
    held={id:event.pointerId,button,data,payload:null};
    heldTimer=setTimeout(repeatHeld,420);
  });
  const finishPointer=event=>{if(held?.id===event.pointerId)stopHold();};
  for(const type of ['pointerup','pointercancel'])win.addEventListener(type,finishPointer,{capture:true,signal:abort.signal});
  win.addEventListener('pointermove',event=>{
    if(held?.id!==event.pointerId)return;
    if(getButton(doc.elementFromPoint(event.clientX,event.clientY))!==held.button)stopHold();
  },{capture:true,signal:abort.signal});
  for(const type of ['blur','pagehide','hashchange'])win.addEventListener(type,stopHold,{signal:abort.signal});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)stopHold();},{signal:abort.signal});
  layout.addEventListener('click', (event) => {
    const button = getButton(event.target);
    if (!button) return;
    if (event.detail>0 && swallowClick?.button===button &&
        (typeof event.pointerId!=='number'||event.pointerId===swallowClick.id)) {
      swallowClick=null;
      return;
    }
    focusKey(button);
    sendKey(byCode.get(button.dataset.dkCode).data, button);
  });
  layout.addEventListener('keydown', (event) => {
    const button = getButton(event.target);
    if (!button || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const origin = button.getBoundingClientRect();
    const ox = origin.left + origin.width / 2;
    const oy = origin.top + origin.height / 2;
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    const direction = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1;
    let best;
    let min = Infinity;
    for (const entry of byCode.values()) {
      const item = entry.button;
      if (item === button) continue;
      const rect = item.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const dx = rect.left + rect.width / 2 - ox;
      const dy = rect.top + rect.height / 2 - oy;
      const principal = (horizontal ? dx : dy) * direction;
      if (principal < 4) continue;
      const secondary = horizontal ? Math.abs(dy) : Math.abs(dx);
      const score = Math.hypot(principal, secondary * 3.5);
      if (score < min) { min = score; best = item; }
    }
    if (best) focusKey(best, true);
  });

  return {
    release:stopHold,
    reset() {
      stopHold();
      modifiers.clear();
      Object.assign(locks, initialLocks);
      clearTimeout(feedbackTimer);
      lastPressed?.classList.remove('dk-key-struck');
      lastPressed = null;
      renderState();
    },
    destroy() { stopHold(); abort.abort(); clearTimeout(feedbackTimer); deck.remove(); },
    setProfile,
  };
}
