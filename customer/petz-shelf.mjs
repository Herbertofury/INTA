const preferenceKey = 'inta-petz-shelf-style';
const shelfItems = [
  [2, 24, 44, 41, 'Options'], [47, 24, 78, 41, 'Help'],
  [10, 77, 65, 109, 'Take a Catz photo'], [69, 77, 125, 109, 'Create an Adoption Kit'],
  [129, 77, 162, 109, 'Supply shelf help'],
  [15, 112, 51, 180, 'Paint Brush'], [52, 112, 89, 180, 'Spray Bottle'],
  [90, 126, 124, 180, 'Flea Spray'], [125, 112, 164, 180, 'Catnip'],
  [15, 183, 71, 220, 'Cat Dancer'], [89, 183, 128, 220, 'Ball of Yarn'],
  [129, 194, 164, 220, 'Jingle Ball'], [15, 223, 52, 268, 'Cheese'],
  [53, 223, 87, 268, 'Squeaky Toy'], [88, 223, 111, 268, 'Hair Brush'],
  [112, 223, 161, 268, 'Fish Treats'], [15, 290, 66, 324, 'Food Dish'],
  [67, 290, 107, 324, 'Water Dish'], [108, 273, 132, 308, 'Mouse Hole'],
  [134, 271, 162, 324, 'Milk Bottle'],
];

const arrows = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
const readStyle = () => {
  try { return localStorage.getItem(preferenceKey) !== 'classic'; }
  catch { return true; }
};

export function mountPetzShelf({move, show, setLayer, stop, getCanvas, onCamera}) {
  const shell = document.getElementById('petz-shelf');
  const art = document.getElementById('petz-shelf-pixels');
  const camera = shell.querySelector('.petz-camera-action');
  const titleBar = document.getElementById('petz-shelf-title');
  const icon = document.getElementById('petz-shelf-icon');
  const menus = document.getElementById('petz-shelf-menus');
  const tip = document.getElementById('petz-shelf-tip');
  const minimize = document.getElementById('petz-shelf-minimize');
  const maximize = document.getElementById('petz-shelf-maximize');
  const close = document.getElementById('petz-shelf-close');
  const sizeHandle = document.getElementById('petz-shelf-resize');
  const style = document.getElementById('petz-shelf-style');
  const restore = document.getElementById('petz-shelf-restore');
  const dock = document.getElementById('petz-dock');
  const listeners = new AbortController();
  const options = {signal: listeners.signal};
  let enhanced = readStyle();
  let enabled = false;
  let shelf;
  let layout;
  let pending;
  let normalRect;
  let pointer;
  let tooltip;
  let tipTimer;
  let queuedLayout = 0;
  let queuedAction = 0;
  let hasIcon = false;
  let focusTitle = false;
  let hasPixels = false;
  let layer = false;
  let magnification = 1;
  let classicRect;
  let enhancedRect;

  function effectiveRect() {
    const {xScale, yScale, unit} = layout;
    return {...shelf,
      width: Math.round(shelf.width * magnification * unit / xScale),
      height: Math.round(shelf.height * magnification * unit / yScale),
    };
  }

  function syncLayer() {
    const active = enabled && enhanced && Boolean(shelf);
    if (active !== layer && setLayer(active)) layer = active;
  }

  function availableHeight(canvas, box = canvas.getBoundingClientRect()) {
    if (dock.hidden || !box.height) return canvas.height;
    const bottom = (dock.getBoundingClientRect().top - box.top - 4) * canvas.height / box.height;
    return Math.max(shelf.height, Math.min(canvas.height, Math.floor(bottom)));
  }

  function boundedMagnification(value, canvas) {
    const {box, xScale, yScale, unit} = layout;
    const max = Math.min((canvas.width - 4) * xScale / (shelf.width * unit),
      availableHeight(canvas, box) * yScale / (shelf.height * unit));
    const min = Math.max(.65, 104 / (shelf.width * unit), .9 / unit);
    return Math.min(max, Math.max(min, value));
  }

  function dismissTip() {
    clearTimeout(tipTimer);
    tooltip = undefined;
    tip.hidden = true;
  }

  function reposition() {
    queuedLayout = 0;
    const canvas = getCanvas();
    const box = canvas?.getBoundingClientRect();
    style.hidden = !enabled || !shelf;
    style.textContent = enhanced ? 'Classic UI' : 'Enhanced UI';
    style.title = enhanced ? 'Use the original shelf controls' : 'Use the sharper, movable supply shelf';
    restore.hidden = !enabled || !shelf || shelf.visible;
    shell.hidden = !enabled || !enhanced || !shelf?.visible || !box?.width || !box?.height;
    if (shell.hidden) { art.hidden = true; dismissTip(); return; }
    const xScale = box.width / canvas.width;
    const yScale = box.height / canvas.height;
    const unit = Math.min(xScale, yScale);
    layout = {box, xScale, yScale, unit};
    if (hasPixels) magnification = boundedMagnification(magnification, canvas);
    const {left, top, width, height} = effectiveRect();
    if (left + width > canvas.width || top + height > availableHeight(canvas, box)) moveWithinCanvas(effectiveRect());
    shell.style.left = `${box.left + left * xScale}px`;
    shell.style.top = `${box.top + top * yScale}px`;
    shell.style.width = `${width * xScale}px`;
    shell.style.height = `${height * yScale}px`;
    for (const name of ['left', 'top', 'width', 'height']) art.style[name] = shell.style[name];
    art.hidden = !layer || !hasPixels;
    shell.style.setProperty('--petz-caption-x', `${4 * unit * magnification}px`);
    shell.style.setProperty('--petz-caption-y', `${4 * unit * magnification}px`);
    shell.style.setProperty('--petz-caption-height', `${20 * unit * magnification}px`);
    shell.style.setProperty('--petz-menu-font', `${Math.max(9, Math.min(21, width * xScale / 19))}px`);
    menus.hidden = art.hidden;
    camera.hidden = art.hidden;
    maximize.hidden = !hasPixels;
    sizeHandle.hidden = !hasPixels || Boolean(normalRect);
    if (!hasIcon && hasPixels) {
      const ctx = icon.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(art, 5, 5, 16, 16, 0, 0, 16, 16);
      hasIcon = true;
    }
    if (focusTitle) {
      focusTitle = false;
      titleBar.focus({preventScroll: true});
    }
  }

  function invalidate() {
    if (!queuedLayout) queuedLayout = requestAnimationFrame(reposition);
  }

  function moveWithinCanvas(rect) {
    const canvas = getCanvas();
    const left = Math.max(0, Math.min(rect.left, canvas.width - Math.max(rect.width, shelf.width)));
    const top = Math.max(0, Math.min(rect.top, availableHeight(canvas) - Math.max(rect.height, shelf.height)));
    move(left, top);
  }

  function resize(rect) {
    const canvas = getCanvas();
    magnification = boundedMagnification(rect.height * layout.yScale / (shelf.height * layout.unit), canvas);
    moveWithinCanvas({...effectiveRect(), left: rect.left, top: rect.top});
    invalidate();
  }

  function apply(rect, kind) {
    pending = {rect, kind};
    if (queuedAction) return;
    queuedAction = requestAnimationFrame(() => {
      queuedAction = 0;
      const {rect: next, kind: action} = pending;
      pending = undefined;
      if (action === 'resize') resize(next);
      else moveWithinCanvas(next);
    });
  }

  function begin(event) {
    if (event.button !== 0 || !event.isPrimary || !shelf || !layout || normalRect) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer = {id: event.pointerId, x: event.clientX, y: event.clientY, origin: effectiveRect()};
    dismissTip();
  }

  function adjust(dx, dy, origin, kind) {
    if (kind === 'move') return {...origin, left: origin.left + dx, top: origin.top + dy};
    const horizontal = dx * layout.xScale * shelf.height / (layout.yScale * shelf.width);
    const change = Math.abs(horizontal) > Math.abs(dy) ? horizontal : dy;
    return {...origin, height: origin.height + change};
  }

  function end(event) {
    if (pointer?.id === event.pointerId) pointer = undefined;
  }

  for (const [element, kind] of [[titleBar, 'move'], [sizeHandle, 'resize']]) {
    element.addEventListener('pointerdown', begin, options);
    element.addEventListener('pointermove', event => {
      if (pointer?.id !== event.pointerId) return;
      const dx = Math.round((event.clientX - pointer.x) / layout.xScale);
      const dy = Math.round((event.clientY - pointer.y) / layout.yScale);
      apply(adjust(dx, dy, pointer.origin, kind), kind);
    }, options);
    element.addEventListener('lostpointercapture', end, options);
    element.addEventListener('pointerup', end, options);
    element.addEventListener('keydown', event => {
      const direction = Object.hasOwn(arrows, event.key) && arrows[event.key];
      if (!direction || !shelf || normalRect) return;
      event.preventDefault();
      const step = event.shiftKey ? 24 : 6;
      apply(adjust(direction[0] * step, direction[1] * step, pending?.rect ?? effectiveRect(), kind), kind);
    }, options);
  }

  function maximizeShelf() {
    if (!hasPixels || !shelf) return;
    if (normalRect) {
      const restored = normalRect;
      normalRect = undefined;
      resize(restored);
    } else {
      normalRect = effectiveRect();
      const canvas = getCanvas();
      const aspect = shelf.width * layout.yScale / (shelf.height * layout.xScale);
      const height = Math.min(availableHeight(canvas) - 12, Math.round((canvas.width - 24) / aspect));
      const width = Math.round(height * aspect);
      resize({left: Math.round((canvas.width - width) / 2), top: 12, height});
    }
    const text = normalRect ? 'Restore supply shelf size' : 'Maximize supply shelf';
    maximize.title = text;
    maximize.setAttribute('aria-label', text);
    maximize.setAttribute('aria-pressed', String(Boolean(normalRect)));
    invalidate();
  }

  minimize.addEventListener('click', () => {
    if (show(false)) { restore.hidden = false; restore.focus({preventScroll: true}); }
  }, options);
  restore.addEventListener('click', () => {
    if (show(true)) focusTitle = true;
  }, options);
  close.addEventListener('click', stop, options);
  camera.addEventListener('click', () => {
    if (shelf?.visible) onCamera(shelf.left + Math.floor(shelf.width * 37 / 167),
      shelf.top + Math.floor(shelf.height * 93 / 333));
  }, options);
  maximize.addEventListener('click', maximizeShelf, options);
  titleBar.addEventListener('dblclick', maximizeShelf, options);
  style.addEventListener('click', () => {
    if (!shelf) return;
    if (enhanced) {
      if (layout) enhancedRect = normalRect ?? effectiveRect();
    } else classicRect = shelf;
    enhanced = !enhanced;
    try { localStorage.setItem(preferenceKey, enhanced ? 'enhanced' : 'classic'); } catch { /* session preference */ }
    if (!enhanced) {
      if (normalRect) maximizeShelf();
      magnification = 1;
      move(classicRect.left, classicRect.top);
    } else if (enhancedRect) resize(enhancedRect);
    if (!shelf?.visible) show(true);
    syncLayer();
    invalidate();
  }, options);

  window.addEventListener('pointermove', event => {
    if (shell.hidden || !layout || event.buttons || event.pointerType === 'touch' || document.querySelector('dialog[open]')) {
      dismissTip(); return;
    }
    const root = shell.getBoundingClientRect();
    const x = (event.clientX - root.left) / root.width * 167;
    const y = (event.clientY - root.top) / root.height * 333;
    const item = shelfItems.find(([left, top, right, bottom]) => x >= left && x < right && y >= top && y < bottom);
    if (item === tooltip) return;
    dismissTip();
    if (!item) return;
    tooltip = item;
    tipTimer = setTimeout(() => {
      tip.textContent = item[4];
      tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(event.clientX + 10, innerWidth - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.max(4, Math.min(event.clientY + 14, innerHeight - tip.offsetHeight - 4))}px`;
    }, 550);
  }, options);
  window.addEventListener('pointerdown', dismissTip, options);
  window.addEventListener('resize', invalidate, options);
  document.addEventListener('fullscreenchange', invalidate, options);

  return {
    refresh: invalidate,
    report(left, top, width, height, visible) {
      const next = {left, top, width, height, visible: Boolean(visible)};
      if (shelf && Object.keys(next).every(key => next[key] === shelf[key])) return;
      shelf = next;
      classicRect ??= next;
      syncLayer();
      invalidate();
    },
    pixels(bytes, width, height) {
      art.width = width;
      art.height = height;
      const photo = new ImageData(new Uint8ClampedArray(bytes), width, height);
      art.getContext('2d').putImageData(photo, 0, 0);
      for (const [index, x] of [[0, 53], [1, 87]]) {
        const sample = 4 * (39 * width + x);
        menus.children[index].dataset.selected = String(bytes[sample] === 0 && bytes[sample + 2] === 128);
      }
      hasPixels = true;
      invalidate();
    },
    mapPointer(event) {
      if (art.hidden || !layout || !shelf?.visible) return;
      const box = art.getBoundingClientRect();
      const left = (event.clientX - box.left) / box.width;
      const top = (event.clientY - box.top) / box.height;
      if (left < 0 || top < 0 || left >= 1 || top >= 1) return;
      return [shelf.left + Math.floor(left * shelf.width), shelf.top + Math.floor(top * shelf.height)];
    },
    setEnabled(value) {
      enabled = value;
      if (!enabled) dismissTip();
      syncLayer();
      invalidate();
    },
    destroy() {
      listeners.abort();
      cancelAnimationFrame(queuedAction);
      cancelAnimationFrame(queuedLayout);
      dismissTip();
      shell.hidden = style.hidden = restore.hidden = art.hidden = true;
    },
  };
}
