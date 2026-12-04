const BUTTONS = Object.freeze(['left', 'middle', 'right']);
const LABELS = Object.freeze({ left: 'Left click', right: 'Right click', middle: 'Middle click' });
const PROFILES = Object.freeze({
  classic: { label: 'Classic optical', description: 'IntelliMouse Explorer 3.0-inspired' },
  gaming: { label: 'Gaming', description: 'G502-inspired' },
});
let instance = 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function artwork(prefix) {
  return `<svg class="desk-mouse-art" viewBox="0 0 148 210" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${prefix}shell" x1="0" x2="1" y1="0" y2=".75">
        <stop stop-color="#a0a3a7"/><stop offset=".36" stop-color="#d8dade"/>
        <stop offset=".65" stop-color="#f8f7f5"/><stop offset="1" stop-color="#a8aaac"/>
      </linearGradient>
      <linearGradient id="${prefix}left" x1="0" x2="1" y1="0" y2=".9">
        <stop stop-color="#dedfe0"/><stop offset=".5" stop-color="#fcfbfa"/><stop offset="1" stop-color="#b1b4b8"/>
      </linearGradient>
      <linearGradient id="${prefix}right" x1="0" x2="1" y1="0" y2=".7">
        <stop stop-color="#e5e6e6"/><stop offset=".5" stop-color="#f2f1ef"/><stop offset="1" stop-color="#abafb3"/>
      </linearGradient>
      <linearGradient id="${prefix}red" x1="0" x2=".7" y1="0" y2="1">
        <stop stop-color="#3a2027"/><stop offset=".57" stop-color="#84172c"/><stop offset="1" stop-color="#ff4651"/>
      </linearGradient>
      <linearGradient id="${prefix}game" x1="0" x2="1" y1="0" y2="1">
        <stop stop-color="#464f58"/><stop offset=".45" stop-color="#2c343d"/><stop offset="1" stop-color="#11141b"/>
      </linearGradient>
      <linearGradient id="${prefix}wheel" x1="0" x2="1" y1="0" y2="0">
        <stop stop-color="#202328"/><stop offset=".45" stop-color="#94999d"/><stop offset="1" stop-color="#33363a"/>
      </linearGradient>
    </defs>
    <g class="desk-mouse-art-classic">
      <path d="M66 2c-.1 8 2 11 3 21" fill="none" stroke="#16181e" stroke-width="4"/>
      <path d="M65 2c-.1 8 2 11 3 21" fill="none" stroke="#747983" stroke-width=".7"/>
      <path d="M62 26v-9l11-1 2 12" fill="#292c31"/>
      <path d="M69 23C98 23 125 35 130 65c3 20-4 34-3 58 1 17 11 36 5 56-6 19-24 27-49 27-34 0-55-10-61-35-5-21 3-41 2-63-1-25-11-39-3-59 6-16 25-25 48-26Z" fill="url(#${prefix}red)" stroke="#260f1c" stroke-width="1.8"/>
      <path d="M27 165c9 20 26 30 49 30 23 1 43-4 52-19-5 17-23 26-47 26-26 0-46-11-54-37Z" fill="#ff2543" opacity=".9"/>
      <path d="M38 182c16 11 46 15 73 9" fill="none" stroke="#ffb1aa" stroke-width="1.6" opacity=".8"/>
      <path d="M69 22c29 0 54 14 58 42 3 24-5 40-4 58 1 18 10 31 5 48-6 19-25 25-49 25-27 0-49-9-56-30-7-19.5 0-42 0-59 0-21-10-35-3-55C25 33 46 23 69 22Z" fill="url(#${prefix}shell)" stroke="#575961" stroke-width="1.6"/>
      <path class="desk-mouse-left-face" d="M69 23c-22 1-41 10-48 26-4 9-3 22 1 34l36 5 11-7V23Z" fill="url(#${prefix}left)" stroke="#666870" stroke-width="1.1"/>
      <path class="desk-mouse-right-face" d="M70 23c27 0 50 12 56 35 2 7 2 15 1 22l-43 8-14-7V23Z" fill="url(#${prefix}right)" stroke="#686a72" stroke-width="1.1"/>
      <path d="M28 87q17 5 28 4l13-5 16 5 38-6" fill="none" stroke="#fdfaf5" stroke-opacity=".65" stroke-width="1.25"/>
      <path d="M22 96q-1-5 1-6l8 1q3 1 2 5l-2 11-7-1Z" fill="#50545c" stroke="#292c32" stroke-width="1"/>
      <path d="m24 111 7 1 2 16q-1 4-4 3l-6-2Z" fill="#565a61" stroke="#2b2d33" stroke-width="1"/>
      <path d="M29 144c-2 18 3 35 23 42m47 2c14-5 23-12 26-25" fill="none" stroke="#fbfaf9" stroke-opacity=".58" stroke-width="1.25"/>
      <path d="M58 55q0-8 11-8t12 8l1 20q-3 10-12 10t-12-10Z" fill="#32353c" stroke="#8e929a" stroke-width="1.5"/>
      <rect class="desk-mouse-wheel-face" x="62" y="50" width="15" height="29" rx="7" fill="url(#${prefix}wheel)" stroke="#1a1b20"/>
      <path class="desk-mouse-wheel-grooves" d="M64 55h11m-12 4h13m-13 4h13m-13 4h13m-13 4h13m-12 4h11" stroke="#191b20" stroke-width="1.45"/>
    </g>
    <g class="desk-mouse-art-gaming">
      <path d="M68 1l3 29" fill="none" stroke="#16181e" stroke-width="5" stroke-dasharray="2 1"/>
      <path d="m64 20 13-2 3 17-18 1Z" fill="#30363d" stroke="#0e1013"/>
      <path d="M71 24 109 29 129 43 137 66 129 115 138 159 120 193 91 205 53 200 23 175 10 176 6 151 13 121 22 105 18 61 32 34Z" fill="#13171d" stroke="#090c10" stroke-width="2"/>
      <path d="m58 32 13 15 17-16 25 7 17 21-7 58 12 44-15 30-32 11-33-5-22-20-14-39 11-26-3-56Z" fill="url(#${prefix}game)" stroke="#53606b"/>
      <path class="desk-mouse-left-face" d="M71 24 65 72 52 89 25 81 21 59 34 34Z" fill="url(#${prefix}game)" stroke="#171b22" stroke-width="2"/>
      <path class="desk-mouse-right-face" d="M72 24 82 69 89 90 125 78 134 60 111 31Z" fill="url(#${prefix}game)" stroke="#171b22" stroke-width="2"/>
      <path d="M10 151 26 134 40 147 48 182 39 187 25 172 11 173Z" fill="#20252c" stroke="#424c57"/>
      <path d="m24 102 15-10 13 5-5 7-15 4-7 14-4-6Zm-4 26 20-14 12 5-7 10-25 10Z" fill="#57616c" stroke="#171b21" stroke-width="1.3"/>
      <path d="m117 153 5 14-11 19-21 8m-48-18 18 14 18 5" fill="none" stroke="#6ce6ff" stroke-width="2.3" opacity=".91"/>
      <path d="M62 53q11-13 24 0l2 21-12 12-15-11Z" fill="#181a20" stroke="#596775"/>
      <rect class="desk-mouse-wheel-face" x="63" y="49" width="16" height="32" rx="6" fill="url(#${prefix}wheel)" stroke="#151a20"/>
      <path class="desk-mouse-wheel-grooves" d="M65 54h12m-13 4h14m-14 4h14m-14 4h14m-14 4h14m-13 4h12" stroke="#101219" stroke-width="1.5"/>
      <path d="m67 143 12-9 12 9-12 15Z" fill="none" stroke="#76ddf1" stroke-width="1.5" opacity=".9"/>
    </g>
  </svg>`;
}

export function mountDeskMouse(root, {
  onMove = () => {}, onButton = () => {}, onWheel = () => {}, onProfile = () => {},
} = {}) {
  if (!root) throw new TypeError('A mouse mount element is required.');
  const document = root.ownerDocument;
  const window = document.defaultView;
  const prefix = `inta-physical-mouse-${++instance}-`;
  const wrapper = document.createElement('section');
  wrapper.className = 'desk-mouse';
  wrapper.dataset.profile = 'classic';
  wrapper.setAttribute('aria-label', 'Virtual mouse');
  wrapper.innerHTML = `
    <div class="desk-mouse-toolbar">
      <label>Mouse <select data-desk-mouse-profile><option value="classic">Classic optical</option><option value="gaming">Gaming</option></select></label>
      <button type="button" class="desk-mouse-tool" data-desk-mouse-lift aria-pressed="false" title="Lift and move the mouse without moving the practice pointer">Lift mouse</button>
    </div>
    <div class="desk-mouse-stage">
      <div class="desk-mouse-device">
        ${artwork(prefix)}
        ${['left', 'right', 'middle'].map(button => `<button type="button" data-desk-mouse-button="${button}" class="desk-mouse-button desk-mouse-button-${button}" aria-label="${LABELS[button]}" title="${LABELS[button]}"></button>`).join('')}
        <button type="button" class="desk-mouse-grip" aria-label="Move mouse with arrow keys" aria-pressed="false" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Space Enter Escape" title="Arrow keys move, Space or Enter holds or releases, and Escape cancels."><span aria-hidden="true"></span></button>
      </div>
      <div class="desk-mouse-wheel-controls" aria-label="Mouse wheel scrolling">
        <button type="button" class="desk-mouse-tool" data-desk-mouse-wheel="-96" aria-label="Scroll up" title="Scroll up">▲</button>
        <button type="button" class="desk-mouse-tool" data-desk-mouse-wheel="96" aria-label="Scroll down" title="Scroll down">▼</button>
      </div>
    </div>
    <p class="desk-mouse-caption"><span data-desk-mouse-reference>${PROFILES.classic.description}</span><span>Drag the palm to move, or drag a button to grab. Keyboard: arrows move; Space holds or releases.</span></p>`;
  root.append(wrapper);
  const device = wrapper.querySelector('.desk-mouse-device');
  const stage = wrapper.querySelector('.desk-mouse-stage');
  const select = wrapper.querySelector('select');
  const lift = wrapper.querySelector('[data-desk-mouse-lift]');
  const grip = device.querySelector('.desk-mouse-grip');
  const abort = new window.AbortController();
  const listen = (node, name, fn, options = {}) => node.addEventListener(name, fn, { ...options, signal: abort.signal });
  let lifted = false;
  let keyboardHeld = false;
  let drag;
  let x = 0;
  let y = 0;
  let wheelVisualTimer;
  const pointers = new Map();
  const buttonControls = new Map([...wrapper.querySelectorAll('[data-desk-mouse-button]')].map(el => [el.dataset.deskMouseButton, el]));
  const setPosition = (newX, newY) => {
    const allowanceX = Math.max(0, (stage.clientWidth - device.offsetWidth) / 2 - 8);
    const allowanceY = Math.max(0, (stage.clientHeight - device.offsetHeight) / 2 - 5);
    x = clamp(newX, -allowanceX, allowanceX);
    y = clamp(newY, -allowanceY, allowanceY);
    device.style.setProperty('--desk-mouse-x', `${x}px`);
    device.style.setProperty('--desk-mouse-y', `${y}px`);
  };
  const press = (button, phase) => {
    if (phase === 'down') buttonControls.get(button).dataset.pressed = 'true';
    else if (phase === 'up' || phase === 'cancel') delete buttonControls.get(button).dataset.pressed;
    onButton({ button, phase });
  };
  const finish = (event, eligible, recenterLift = true) => {
    const gesture = pointers.get(event.pointerId);
    if (!gesture) return;
    pointers.delete(event.pointerId);
    if (drag === gesture) {
      drag = undefined;
      delete wrapper.dataset.dragging;
    }
    if (gesture.button) {
      press(gesture.button, eligible ? 'up' : 'cancel');
      if (eligible && !gesture.moved) press(gesture.button, 'click');
    }
    if (gesture.lifted && recenterLift && !pointers.size) setPosition(0, 0);
    if (device.hasPointerCapture?.(event.pointerId)) device.releasePointerCapture(event.pointerId);
  };
  const setKeyboardHold = (held, phase) => {
    if (keyboardHeld === held) return;
    keyboardHeld = held;
    grip.setAttribute('aria-pressed', String(held));
    press('left', held ? 'down' : phase);
  };
  const toggleKeyboardHold = () => {
    if (!lifted && !pointers.size) setKeyboardHold(!keyboardHeld, 'up');
  };
  const cancelAll = () => {
    setKeyboardHold(false, 'cancel');
    for (const [pointerId] of pointers) finish({ pointerId }, false);
  };
  const toggleLift = (value) => {
    cancelAll();
    lifted = value;
    wrapper.dataset.lifted = String(value);
    lift.setAttribute('aria-pressed', String(value));
    lift.textContent = value ? 'Set mouse down' : 'Lift mouse';
    if (!value) setPosition(0, 0);
  };
  const roll = dy => {
    if (!Number.isFinite(dy) || !dy) return;
    wrapper.dataset.wheel = dy > 0 ? 'down' : 'up';
    window.clearTimeout(wheelVisualTimer);
    wheelVisualTimer = window.setTimeout(() => { delete wrapper.dataset.wheel; }, 110);
    onWheel({ dy });
  };
  const setProfile = (profile) => {
    if (!Object.hasOwn(PROFILES, profile)) return false;
    cancelAll();
    const changed = wrapper.dataset.profile !== profile;
    wrapper.dataset.profile = profile;
    select.value = profile;
    wrapper.querySelector('[data-desk-mouse-reference]').textContent = PROFILES[profile].description;
    if (changed) onProfile(profile);
    return true;
  };

  listen(select, 'change', () => setProfile(select.value));
  listen(lift, 'click', () => toggleLift(!lifted));
  listen(device, 'pointerdown', event => {
    if (event.button < 0 || event.button > 2 || pointers.has(event.pointerId)) return;
    const hotspot = event.target.closest('[data-desk-mouse-button]');
    const button = lifted ? null : (event.button ? BUTTONS[event.button] : hotspot?.dataset.deskMouseButton || null);
    if (!button && drag) return;
    if (button && [...pointers.values()].some(gesture => gesture.button === button)) return;
    setKeyboardHold(false, 'cancel');
    event.preventDefault();
    const gesture = {
      button, lifted, x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY, moved: false,
    };
    pointers.set(event.pointerId, gesture);
    if (!drag) {
      drag = gesture;
      wrapper.dataset.dragging = 'true';
    }
    try { device.setPointerCapture(event.pointerId); } catch { /* synthetic pointers may not exist */ }
    if (button) press(button, 'down');
  });
  listen(device, 'pointermove', event => {
    const gesture = pointers.get(event.pointerId);
    if (!gesture) return;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < 3) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture.moved = true;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    if (drag !== gesture || (!dx && !dy)) return;
    setPosition(x + dx, y + dy);
    if (!gesture.lifted) onMove({ dx, dy });
  });
  listen(device, 'pointerup', event => finish(event, true));
  listen(device, 'pointercancel', event => finish(event, false));
  listen(device, 'lostpointercapture', event => finish(event, false));
  listen(device, 'contextmenu', event => event.preventDefault());
  listen(device, 'auxclick', event => event.preventDefault());
  listen(window, 'blur', cancelAll);
  listen(document, 'visibilitychange', () => { if (document.hidden) cancelAll(); });
  listen(stage, 'wheel', event => {
    if (lifted || !event.deltaY) return;
    event.preventDefault();
    const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 480 : 1;
    roll(clamp(event.deltaY * factor, -960, 960));
  }, { passive: false });
  listen(wrapper, 'click', event => {
    const button = event.target.closest('[data-desk-mouse-button]')?.dataset.deskMouseButton;
    if (button) {
      event.preventDefault();
      // Some browsers emit a PointerEvent click with detail 0 after a touch
      // tap. Its down/up were already handled, unlike a keyboard/AT click.
      if (!lifted && event.detail === 0 && !event.pointerType) {
        press(button, 'down');
        press(button, 'up');
        press(button, 'click');
      }
      return;
    }
    const wheel = event.target.closest('[data-desk-mouse-wheel]');
    if (wheel && !lifted) roll(Number(wheel.dataset.deskMouseWheel));
  });
  listen(grip, 'blur', () => setKeyboardHold(false, 'cancel'));
  listen(grip, 'click', event => {
    if (event.detail === 0 && !event.pointerType) toggleKeyboardHold();
  });
  listen(grip, 'keydown', event => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (!event.repeat) toggleKeyboardHold();
      return;
    }
    if (event.key === 'Escape' && keyboardHeld) {
      event.preventDefault();
      event.stopPropagation();
      setKeyboardHold(false, 'cancel');
      return;
    }
    const vector = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!vector) return;
    event.preventDefault();
    const step = event.shiftKey ? 16 : 5;
    const dx = vector[0] * step;
    const dy = vector[1] * step;
    setPosition(x + dx, y + dy);
    if (!lifted) onMove({ dx, dy });
  });
  return {
    setProfile,
    reset() { toggleLift(false); },
    destroy() {
      cancelAll();
      abort.abort();
      window.clearTimeout(wheelVisualTimer);
      wrapper.remove();
    },
  };
}
