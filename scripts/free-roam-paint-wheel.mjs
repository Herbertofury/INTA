const defaults = { glow: '#b65dff', boost: '#ff7652' };
const clamp = (n, max) => Math.max(0, Math.min(max, n));
export const isPaintHex = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);

function toHSV(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255);
  const v = Math.max(r, g, b);
  const spread = v - Math.min(r, g, b);
  const sector = spread === 0 ? 0
    : v === r ? (g - b) / spread
    : v === g ? 2 + (b - r) / spread
    : 4 + (r - g) / spread;
  return { h: (sector * 60 + 360) % 360, s: v ? spread / v : 0, v };
}

function toHex({ h, s, v }) {
  const channel = offset => {
    const k = (offset + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))))
      .toString(16).padStart(2, '0');
  };
  return '#' + channel(5) + channel(3) + channel(1);
}

export function createPaintWheel(root, update) {
  root.innerHTML = `
    <div class="inta-effect-switch" role="group" aria-label="Lighting effect">
      <button type="button" data-effect="glow">Glow</button>
      <button type="button" data-effect="boost">Boost</button>
    </div>
    <div class="inta-wheel-layout">
      <div class="inta-color-wheel" aria-hidden="true"><i></i></div>
      <div class="inta-wheel-fields">
        <label>Hue <input type="range" data-channel="h" min="0" max="359"></label>
        <label>Saturation <input type="range" data-channel="s" min="0" max="100"></label>
        <label>Brightness <input type="range" data-channel="v" min="5" max="100"></label>
        <label class="inta-hex-field"><span class="inta-hex-swatch" aria-hidden="true"></span><span class="inta-hex-label">Hex</span><input type="text" aria-label="Hex color" maxlength="7" autocapitalize="off" spellcheck="false" pattern="#[0-9a-fA-F]{6}"></label>
        <button type="button" data-effect-default>Reset color</button>
      </div>
    </div>`;
  const wheel = root.querySelector('.inta-color-wheel');
  const hex = root.querySelector('.inta-hex-field input');
  const sliders = [...root.querySelectorAll('[data-channel]')];
  const tabs = [...root.querySelectorAll('[data-effect]')];
  let mode = 'glow';
  let values;
  let hsv;
  function render() {
    const angle = hsv.h * Math.PI / 180;
    wheel.style.setProperty('--pick-x', 50 + Math.cos(angle) * hsv.s * 48 + '%');
    wheel.style.setProperty('--pick-y', 50 + Math.sin(angle) * hsv.s * 48 + '%');
    root.style.setProperty('--sample', values[mode] || defaults[mode]);
    hex.value = values[mode] || defaults[mode];
    sliders.forEach(slider => {
      const channel = slider.dataset.channel;
      slider.value = Math.round(hsv[channel] * (channel === 'h' ? 1 : 100));
    });
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.effect === mode)));
  }
  function load() {
    hsv = toHSV(values[mode] || defaults[mode]);
    render();
    update(values, mode, false);
  }
  function change(next) {
    values[mode] = next;
    render();
    update(values, mode, true);
  }
  tabs.forEach(tab => tab.addEventListener('click', () => { mode = tab.dataset.effect; load(); }));
  sliders.forEach(slider => slider.addEventListener('input', () => {
    const channel = slider.dataset.channel;
    hsv[channel] = Number(slider.value) / (channel === 'h' ? 1 : 100);
    change(toHex(hsv));
  }));
  hex.addEventListener('change', () => {
    const requested = hex.value.trim();
    if (!isPaintHex(requested)) { render(); return; }
    hsv = toHSV(requested);
    change(requested.toLowerCase());
  });
  root.querySelector('[data-effect-default]').addEventListener('click', () => {
    hsv = toHSV(defaults[mode]);
    change(null);
  });
  function pick(event) {
    const rect = wheel.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    hsv.h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    hsv.s = clamp(Math.hypot(x, y) / (rect.width * .48), 1);
    if (hsv.v < .05) hsv.v = .8;
    change(toHex(hsv));
  }
  wheel.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    wheel.setPointerCapture(event.pointerId);
    pick(event);
  });
  wheel.addEventListener('pointermove', event => {
    if (wheel.hasPointerCapture(event.pointerId)) pick(event);
  });
  return colors => {
    mode = 'glow';
    values = {...colors};
    load();
  };
}
