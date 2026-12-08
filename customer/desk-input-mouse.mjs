const BUTTONS = Object.freeze(['left', 'middle', 'right']);
const LABELS = Object.freeze({ left: 'Left click', right: 'Right click', middle: 'Middle click' });
// These are original vectors, not vendor photographs or logos.
const PROFILES = Object.freeze({
  classic: {
    label: 'Classic optical',
    description: 'Microsoft IntelliMouse Optical 1.1a',
    reference: 'https://download.microsoft.com/download/B/9/C/B9C8C2A2-7580-4EE7-B62F-021589DEC09F/TDS_IntelliMouseOptical_0906A.pdf',
  },
  gaming: {
    label: 'Gaming',
    description: 'Logitech G502 HERO',
    reference: 'https://www.logitechg.com/en-us/shop/p/g502-hero-gaming-mouse',
  },
});
let instance = 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function artwork(prefix) {
  const gradient = (id) => 'url(#' + prefix + id + ')';
  const classicBody = 'M74 26C53 26 38 30 28 43C14 61 20 81 23 99C26 120 18 142 23 165C28 187 47 199 74 200C101 199 120 187 125 165C130 142 122 120 125 99C128 81 134 61 120 43C110 30 95 26 74 26Z';
  const gamingBody = 'M74 27L105 30L128 45L136 64L129 108L130 129L138 159L124 184L101 201L76 204L51 198L33 186L21 173L10 175L5 157L12 130L22 114L19 77L22 54L35 37Z';
  return `<svg class="desk-mouse-art" viewBox="0 0 148 210" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="${prefix}plastic" cx=".36" cy=".31" r=".69">
        <stop stop-color="#fffefa"/><stop offset=".42" stop-color="#eeeae2"/>
        <stop offset=".76" stop-color="#dfded8"/><stop offset=".94" stop-color="#bdbcc0"/>
        <stop offset="1" stop-color="#939499"/>
      </radialGradient>
      <linearGradient id="${prefix}side" x1="0" x2="1" y1=".1" y2=".18">
        <stop stop-color="#66696b"/><stop offset=".13" stop-color="#a1a3a5"/>
        <stop offset=".28" stop-color="#d3d3d0"/><stop offset=".56" stop-color="#f4f0e9"/>
        <stop offset=".8" stop-color="#999b9d"/><stop offset="1" stop-color="#65686f"/>
      </linearGradient>
      <linearGradient id="${prefix}wing" x1="0" x2="1" y1=".1" y2=".78">
        <stop stop-color="#8c8d90"/><stop offset=".09" stop-color="#c3c1bd"/>
        <stop offset=".3" stop-color="#faf5ec"/><stop offset=".63" stop-color="#f2f0e9"/>
        <stop offset=".95" stop-color="#dedbd6"/><stop offset="1" stop-color="#bcbabd"/>
      </linearGradient>
      <linearGradient id="${prefix}silver">
        <stop stop-color="#45494c"/><stop offset=".22" stop-color="#727679"/>
        <stop offset=".49" stop-color="#aaa9a3"/><stop offset=".53" stop-color="#d2d4d3"/>
        <stop offset=".74" stop-color="#717477"/><stop offset="1" stop-color="#4c4e53"/>
      </linearGradient>
      <linearGradient id="${prefix}red" x1="0" x2=".1" y1="0" y2="1">
        <stop stop-color="#2f1825"/><stop offset=".51" stop-color="#8a182f"/>
        <stop offset=".86" stop-color="#d7162b"/><stop offset="1" stop-color="#fd5762"/>
      </linearGradient>
      <radialGradient id="${prefix}led">
        <stop stop-color="#ffe4b2"/><stop offset=".2" stop-color="#ff7f56"/>
        <stop offset=".44" stop-color="#ff263b"/><stop offset=".78" stop-color="#c30b37" stop-opacity=".85"/>
        <stop offset="1" stop-color="#480d25" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${prefix}tail">
        <stop stop-color="#98143d"/><stop offset=".18" stop-color="#e51b40"/>
        <stop offset=".38" stop-color="#ff6a4c"/><stop offset=".51" stop-color="#ffd7a0"/>
        <stop offset=".68" stop-color="#ff4d52"/><stop offset="1" stop-color="#981735"/>
      </linearGradient>
      <linearGradient id="${prefix}game" x1="0" x2="1" y1="0" y2="1">
        <stop stop-color="#4a5155"/><stop offset=".17" stop-color="#34393d"/>
        <stop offset=".62" stop-color="#25282d"/><stop offset="1" stop-color="#13161b"/>
      </linearGradient>
      <linearGradient id="${prefix}rubber">
        <stop stop-color="#757776"/><stop offset=".12" stop-color="#b1afaa"/>
        <stop offset=".46" stop-color="#aaa8a1"/><stop offset=".72" stop-color="#8b8982"/>
        <stop offset="1" stop-color="#4a4b4c"/>
      </linearGradient>
      <linearGradient id="${prefix}wheel" x1="0" x2="1" y1="0" y2="0">
        <stop stop-color="#1b2027"/><stop offset=".18" stop-color="#858a90"/>
        <stop offset=".43" stop-color="#bec1c3"/><stop offset=".73" stop-color="#6e747c"/>
        <stop offset="1" stop-color="#22262a"/>
      </linearGradient>
      <pattern id="${prefix}grain" width="2.5" height="2.5" patternUnits="userSpaceOnUse">
        <circle cx=".4" cy=".4" r=".22" fill="#191712" opacity=".44"/>
        <circle cx="1.76" cy="1.43" r=".23" fill="#fffdfa" opacity=".8"/>
      </pattern>
      <pattern id="${prefix}grip" width="4" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(23)">
        <path d="M0 5 2 1 4 5" fill="none" stroke="#131519" stroke-width="1.1"/>
        <path d="M1 5 2 3 3 5" fill="none" stroke="#717477" stroke-width=".4" opacity=".7"/>
      </pattern>
      <clipPath id="${prefix}rubber-clip"><rect x="68" y="41" width="12" height="35" rx="6"/></clipPath>
      <clipPath id="${prefix}wheel-clip"><rect x="66" y="48" width="17" height="30" rx="5"/></clipPath>
    </defs>
    <g class="desk-mouse-art-classic">
      <path d="M74 29C72 16 77 10 84 3" fill="none" stroke="#57534e" stroke-width="4"/>
      <path d="M73 27C71 14 77 8 83 2" fill="none" stroke="#b3b0a5" stroke-width=".65"/>
      <path d="M70 21H78L80 30H68Z" fill="#656761" stroke="#42423f"/>
      <path d="M69 24H79M69 27H79" stroke="#343536" stroke-width=".65"/>
      <path d="${classicBody}" transform="translate(0 6)" fill="${gradient('red')}" stroke="#30232a" stroke-width="1.65"/>
      <path d="M31 176C42 192 53 200 74 201C95 200 106 192 117 176C109 196 96 204 74 206C52 204 39 196 31 176Z" fill="${gradient('tail')}" opacity=".84"/>
      <path d="M43 193C51 199 61 201 74 202C87 201 97 199 105 193" fill="none" stroke="#ffada2" stroke-width="1" stroke-opacity=".7"/>
      <path d="${classicBody}" fill="${gradient('side')}" stroke="#4d4d51" stroke-width="1.55"/>
      <path d="M74 28C54 28 38 32 31 46C21 64 28 84 29 105C30 128 24 147 29 167C34 188 54 197 74 197C94 197 114 188 119 167C124 147 118 128 119 105C120 84 127 64 117 46C110 32 94 28 74 28Z" fill="${gradient('plastic')}" stroke="#888889" stroke-width=".9"/>
      <path d="M74 28C54 28 38 32 31 46C21 64 28 84 29 105C30 128 24 147 29 167C34 188 54 197 74 197C94 197 114 188 119 167C124 147 118 128 119 105C120 84 127 64 117 46C110 32 94 28 74 28Z" fill="${gradient('grain')}" opacity=".19"/>
      <path d="M34 140C32 156 33 170 39 179C46 187 58 191 70 191M106 175C103 181 92 189 79 191" fill="none" stroke="#f9f6ee" stroke-width=".65" opacity=".49"/>
      <path d="M24 98q3-5 7-3l3 3-1 15-5 7-4-4Z" fill="${gradient('silver')}" stroke="#55575d" stroke-width=".7"/>
      <path d="M124 98q-3-5-7-3l-3 3 1 15 5 7 4-4Z" fill="${gradient('silver')}" stroke="#55575d" stroke-width=".7"/>
      <path d="M25 100v12m98-12v12" fill="none" stroke="#e8e5e0" stroke-opacity=".55" stroke-width=".7"/>
      <path d="M27 81C41 92 58 99 74 99C90 99 107 92 121 81" fill="none" stroke="#fcfbf4" stroke-opacity=".75" stroke-width="2"/>
      <path class="desk-mouse-left-face" d="M73 27C54 27 38 31 30 43C23 53 22 64 26 80C40 90 58 96 73 97L74 83L74 28Z" fill="${gradient('wing')}" stroke="#6b6a6b" stroke-width="1.3"/>
      <path class="desk-mouse-right-face" d="M75 27C94 27 110 31 118 43C125 53 126 64 122 80C108 90 90 96 75 97L74 83L74 28Z" fill="${gradient('wing')}" stroke="#6b6a6b" stroke-width="1.3"/>
      <path d="M30 47Q42 31 70 30M78 30Q103 30 117 45" fill="none" stroke="#fff9f2" stroke-opacity=".66" stroke-width=".75"/>
      <rect x="65" y="38" width="18" height="42" rx="8" fill="#393d40" stroke="#a09e9b" stroke-width=".8"/>
      <rect class="desk-mouse-wheel-face" x="68" y="41" width="12" height="35" rx="6" fill="${gradient('rubber')}" stroke="#4c4d50" stroke-width=".65"/>
      <g clip-path="${gradient('rubber-clip')}"><path class="desk-mouse-wheel-grooves" d="M68 44q6-3 12 0m-12 4q6-3 12 0m-12 4q6-3 12 0m-12 4q6-3 12 0m-12 4q6-3 12 0m-12 4q6-3 12 0m-12 4q6-3 12 0m-12 4q6-3 12 0m-12 4q6-3 12 0" fill="none" stroke="#4b4d4b" stroke-width="1.05"/></g>
      <path d="M71 47q-2 9-1 15m2 8 2 .5" fill="none" stroke="#fffdf5" stroke-opacity=".4" stroke-width=".65"/>
      <g opacity=".62">
        <rect x="56" y="153" width="36" height="11" rx="1.4" fill="#cdcbc2" stroke="#dfddd3" stroke-width=".75"/>
        <text x="74" y="160.3" text-anchor="middle" fill="#4e5151" font-size="4.1" font-weight="700" letter-spacing=".55" font-family="system-ui,sans-serif">OPTICAL</text>
      </g>
    </g>
    <g class="desk-mouse-art-gaming">
      <path d="M72 0Q66 11 73 29" fill="none" stroke="#15171b" stroke-width="5" stroke-dasharray="2 1"/>
      <path d="m66 19 12-2 3 17-17 1Z" fill="#30363d" stroke="#0e1013"/>
      <path d="${gamingBody}" transform="translate(0 2)" fill="#080b0e" stroke="#050609" stroke-width="2"/>
      <path d="${gamingBody}" fill="#1b2126" stroke="#373d43" stroke-width="1.2"/>
      <path d="M35 108L52 98L71 97L88 99L117 87L122 103L120 128L130 157L117 182L98 196L76 199L53 193L38 182L27 160Z" fill="${gradient('game')}" stroke="#090a0b" stroke-width="2"/>
      <path d="M25 97L38 88L51 93L33 108L31 126L47 151L48 177L34 182L22 168L10 169L9 153L15 129Z" fill="${gradient('grip')}" stroke="#353b43"/>
      <path d="M123 105L130 130L136 157L127 177L119 182L125 159L118 132Z" fill="${gradient('grip')}" stroke="#3b4145" stroke-width=".75"/>
      <path class="desk-mouse-left-face" d="M68 28L65 53L58 72L52 81L24 82L23 65L34 43L48 35Z" fill="${gradient('game')}" stroke="#090b0f" stroke-width="1.6"/>
      <path class="desk-mouse-right-face" d="M78 29L104 31L127 46L134 64L129 82L99 94L86 75L82 52Z" fill="${gradient('game')}" stroke="#080a0e" stroke-width="1.6"/>
      <path d="M27 66L38 45L47 42M85 32L105 34L125 47" fill="none" stroke="#a0a7a9" stroke-opacity=".44" stroke-width=".85"/>
      <path d="M66 43q10-7 17 1l9 30-7 12-22 3-6-10Z" fill="#121316" stroke="#4c555c"/>
      <rect class="desk-mouse-wheel-face" x="66" y="48" width="17" height="30" rx="5" fill="${gradient('wheel')}" stroke="#15191c"/>
      <g clip-path="${gradient('wheel-clip')}"><path class="desk-mouse-wheel-grooves" d="M67 49h15m-15 4h15m-15 4h15m-15 4h15m-15 4h15m-15 4h15m-15 4h15m-15 4h15m-15 4h15" stroke="#22282c" stroke-width="1.3"/></g>
      <path d="M68 86L81 85L84 91L70 95ZM70 100L84 96L87 102L74 107Z" fill="#414750" stroke="#0c0d11"/>
      <path d="M23 60L38 37L46 34L41 48L29 67ZM22 69L28 72L27 81L21 91L20 79Z" fill="#30363c" stroke="#07090c" stroke-width=".85"/>
      <path d="M25 96L39 85L48 87L44 93L32 102L25 110Z" fill="#353a40" stroke="#0e1115" stroke-width="1.1"/>
      <path d="M22 120L35 106L45 105L42 113L31 122L23 129ZM13 146L28 133L37 140L37 146L28 152L16 155Z" fill="#454a4f" stroke="#101319" stroke-width="1.1"/>
      <path d="m53 108 5-1m-4 5 6-1m-5 5 6-1" fill="none" stroke="#71d4f9" stroke-width="1.25"/>
      <path d="M67 155l9-6 10 5-1 5-8 2-3 8m4-1 7-2 5-10" fill="none" stroke="#84dafa" stroke-opacity=".76" stroke-width="1.6"/>
      <path d="M57 170L65 188L77 195M119 163L111 181L98 190" fill="none" stroke="#a6acaf" stroke-opacity=".16"/>
    </g>
    <g class="desk-mouse-base desk-mouse-base-classic">
      <path d="M74 29C71 17 76 13 86 3" fill="none" stroke="#57534e" stroke-width="4"/>
      <path d="${classicBody}" fill="${gradient('red')}" stroke="#42152b" stroke-width="2"/>
      <path d="${classicBody}" fill="none" stroke="#ff8382" stroke-opacity=".43" stroke-width=".85" transform="translate(3 5) scale(.96)"/>
      <path d="M37 51C51 40 96 40 111 51L108 58C90 49 56 49 40 58Z M39 178C56 190 91 190 109 178L114 184C97 198 51 198 34 184Z" fill="#29282c" stroke="#110f11" stroke-width=".9"/>
      <path d="M35 86L39 83L43 85V110L41 113L36 111Z M113 86L109 83L105 85V110L107 113L112 111Z" fill="#331724" stroke="#a45360" stroke-width=".8"/>
      <rect x="45" y="63" width="58" height="25" rx="2.5" fill="#b6a69c" stroke="#592736"/>
      <text x="74" y="71" text-anchor="middle" fill="#312f2b" font-size="4.7" font-weight="800" font-family="system-ui,sans-serif">OPTICAL MOUSE</text>
      <path d="M61 76h26m-24 3h22m-25 3h28" stroke="#534841" stroke-width=".55"/>
      <rect x="65" y="104" width="18" height="21" rx="4" fill="#54142a" stroke="#9c4454"/>
      <rect x="67" y="107" width="14" height="15" rx="3" fill="#210d1c"/>
      <ellipse cx="74" cy="115" rx="20" ry="18" fill="${gradient('led')}"/>
      <ellipse cx="74" cy="115" rx="5" ry="4" fill="#ff9881"/>
      <ellipse cx="74" cy="114.5" rx="2.1" ry="1.55" fill="#fff3da"/>
      <path d="M52 151Q73 122 96 151L84 170H64Z" fill="none" stroke="#ff7783" stroke-opacity=".37" stroke-width=".85"/>
      <path d="M54 177Q74 183 94 177" fill="none" stroke="${gradient('tail')}" stroke-width="3" stroke-opacity=".83" stroke-linecap="round"/>
    </g>
    <g class="desk-mouse-base desk-mouse-base-gaming">
      <path d="M72 1Q67 12 73 30" fill="none" stroke="#1d2126" stroke-width="5" stroke-dasharray="2 1"/>
      <path d="${gamingBody}" fill="${gradient('game')}" stroke="#090c11" stroke-width="2"/>
      <path d="M27 61L42 44L60 39L59 48L46 54L34 67ZM88 39L106 40L125 54L123 62L101 51L88 48ZM124 149L129 160L118 181L109 184L114 174ZM28 154L42 179L57 189L79 194L98 188L103 195L77 201L53 196L37 188L27 175L20 159Z" fill="#111518" stroke="#676c6d" stroke-width=".65"/>
      <path d="M48 127L101 119L114 157L100 183L76 189L52 179L41 160Z" fill="#222629" stroke="#111518" stroke-width="1.15"/>
      <path d="M52 129L98 121L111 156L96 180" fill="none" stroke="#686c70" stroke-width=".85"/>
      <rect x="63" y="95" width="23" height="20" rx="2" fill="#15181a" stroke="#515558"/>
      <rect x="68" y="100" width="13" height="10" rx="2" fill="#030506" stroke="#232a32"/>
      <path d="M74 103l2 2-2 2-2-2Z" fill="#833c40" opacity=".5"/>
      <text x="74" y="144" text-anchor="middle" fill="#a4a9ae" font-size="5" font-weight="700" font-family="system-ui,sans-serif">OPTICAL / 502</text>
      <path d="M62 149h24m-21 3h18m-17 3h16" stroke="#747a7e" stroke-width=".6"/>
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
    <div class="desk-mouse-stage">
      <button type="button" class="desk-mouse-tool desk-mouse-lift" data-desk-mouse-lift aria-pressed="false" title="Lift and move the mouse without moving the pointer">Lift mouse</button>
      <div class="desk-mouse-device">
        ${artwork(prefix)}
        ${['left', 'right', 'middle'].map(button => `<button type="button" data-desk-mouse-button="${button}" class="desk-mouse-button desk-mouse-button-${button}" aria-label="${LABELS[button]}" title="${LABELS[button]}"></button>`).join('')}
        <button type="button" class="desk-mouse-grip" aria-label="Move mouse with arrow keys" aria-pressed="false" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Space Enter Escape" title="Arrow keys move, Space or Enter holds or releases, and Escape cancels."></button>
      </div>
      <div class="desk-mouse-wheel-controls" aria-label="Mouse wheel scrolling">
        <button type="button" class="desk-mouse-tool" data-desk-mouse-wheel="-96" aria-label="Scroll up" title="Scroll up">▲</button>
        <button type="button" class="desk-mouse-tool" data-desk-mouse-wheel="96" aria-label="Scroll down" title="Scroll down">▼</button>
      </div>
    </div>
    <details class="desk-mouse-settings"><summary>Mouse settings</summary><div class="desk-mouse-toolbar">
      <label>Mouse style <select data-desk-mouse-profile><option value="classic">Classic optical</option><option value="gaming">Gaming</option></select></label>
    </div><p class="desk-mouse-caption"><a data-desk-mouse-reference href="${PROFILES.classic.reference}" target="_blank" rel="noopener noreferrer">${PROFILES.classic.description}</a><span data-desk-mouse-hint>Slide the mouse or drag a button. The wheel clicks and scrolls.</span></p></details>`;
  root.append(wrapper);
  const device = wrapper.querySelector('.desk-mouse-device');
  const stage = wrapper.querySelector('.desk-mouse-stage');
  const select = wrapper.querySelector('select');
  const lift = wrapper.querySelector('[data-desk-mouse-lift]');
  const reference = wrapper.querySelector('[data-desk-mouse-reference]');
  const hint = wrapper.querySelector('[data-desk-mouse-hint]');
  const wheelControls = [...wrapper.querySelectorAll('[data-desk-mouse-wheel]')];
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
    lift.title = value ? 'Set the mouse down to control the pointer' : 'Lift the mouse to see the optical sensor and reposition without moving the pointer';
    hint.textContent = value
      ? (wrapper.dataset.profile === 'classic' ? 'Red LED exposed. Pointer paused while lifted.' : 'Optical sensor exposed. Pointer paused while lifted.')
      : 'Slide the mouse or drag a button. The wheel clicks and scrolls.';
    for (const control of [...buttonControls.values(), ...wheelControls]) control.disabled = value;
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
    reference.textContent = PROFILES[profile].description;
    reference.href = PROFILES[profile].reference;
    if (lifted) hint.textContent = profile === 'classic'
      ? 'Red LED exposed. Pointer paused while lifted.'
      : 'Optical sensor exposed. Pointer paused while lifted.';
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
    setProfile,release:cancelAll,
    reset() { toggleLift(false); },
    destroy() {
      cancelAll();
      abort.abort();
      window.clearTimeout(wheelVisualTimer);
      wrapper.remove();
    },
  };
}
