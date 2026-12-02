const desktopCanvasId = 'petz-native-desktop-alpha';
const websiteControls = '.site-header, #petz-launch, .petz-dock, [aria-label="INTA website companion"], dialog';

// Boot SDL with SDL_EMSCRIPTEN_KEYBOARD_ELEMENT set to the canvas selector.
export function mountPetz5DesktopBridge(canvas, {protectedControls = websiteControls} = {}) {
  const doc = canvas.ownerDocument;
  const view = doc.defaultView;
  const listeners = new AbortController();
  const options = {capture: true, signal: listeners.signal};
  let frame;
  let drawing;
  let priorPointerEvents;
  let hovered;
  let held;
  let claimedClick;

  function dispatch(type, event, changes) {
    // SDL listens on its own canvas. Keep client coordinates in that viewport.
    canvas.dispatchEvent(new view.PointerEvent(type, {
      pointerId: event.pointerId, pointerType: event.pointerType, isPrimary: event.isPrimary,
      clientX: event.clientX, clientY: event.clientY, screenX: event.screenX, screenY: event.screenY,
      movementX: event.movementX, movementY: event.movementY, button: event.button, buttons: event.buttons,
      shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey, metaKey: event.metaKey,
      pressure: event.pressure, tangentialPressure: event.tangentialPressure,
      tiltX: event.tiltX, tiltY: event.tiltY, twist: event.twist, ...changes,
    }));
  }

  function leave() {
    if (hovered) dispatch('pointerleave', hovered, {buttons: 0});
    hovered = undefined;
  }

  function cancel() {
    if (held) dispatch('pointerup', held.last, {button: held.button, buttons: 0});
    held = undefined;
    leave();
  }

  function sync() {
    const next = canvas.nextElementSibling;
    const active = next?.id === desktopCanvasId && !next.hidden;
    if (active && next !== frame) {
      priorPointerEvents = canvas.style.pointerEvents;
      canvas.style.pointerEvents = 'none';
      frame = next;
      drawing = frame.getContext('2d');
    } else if (!active && frame) {
      cancel();
      frame = drawing = undefined;
      canvas.style.pointerEvents = priorPointerEvents;
    }
  }

  function isGamePixel(event) {
    if (!drawing || (protectedControls && event.target instanceof view.Element && event.target.closest(protectedControls))) return false;
    const {left, top, width, height} = frame.getBoundingClientRect();
    const scale = Math.min(width / frame.width, height / frame.height);
    if (!scale) return false;
    const x = Math.floor((event.clientX - left - (width - frame.width * scale) / 2) / scale);
    const y = Math.floor((event.clientY - top - (height - frame.height * scale) / 2) / scale);
    return x >= 0 && x < frame.width && y >= 0 && y < frame.height
      && drawing.getImageData(x, y, 1, 1).data[3] !== 0;
  }

  function claim(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function pointer(event) {
    if (!event.isTrusted || !event.isPrimary) return;
    if (event.type === 'pointerdown') claimedClick = undefined;
    if (!frame && !held) return;
    const dragging = held?.id === event.pointerId;
    if (event.type === 'pointercancel') {
      if (dragging) {
        cancel();
        claim(event);
      }
      return;
    }
    if (event.type === 'pointerup' && !dragging) return;
    if (event.type === 'pointerdown' && (held || (event.button !== 0 && event.button !== 2))) return;
    if (!dragging && !isGamePixel(event)) {
      leave();
      return;
    }
    if (!hovered) dispatch('pointerenter', event);
    hovered = event;
    if (event.type === 'pointerdown') {
      held = {id: event.pointerId, button: event.button, last: event};
      claimedClick = event.pointerId;
      canvas.focus({preventScroll: true});
      dispatch('pointermove', event, {button: -1, buttons: 0});
    } else if (dragging) {
      held.last = event;
    }
    dispatch(event.type, event);
    if (event.type === 'pointerup') {
      held = undefined;
      if (!isGamePixel(event)) leave();
    }
    claim(event);
  }

  function suppressClick(event) {
    if (!event.isTrusted || claimedClick === undefined || (event.type === 'click' && event.detail === 0)) return;
    if (event.pointerId !== undefined && event.pointerId !== claimedClick) return;
    claim(event);
  }

  const observer = new view.MutationObserver(sync);
  observer.observe(canvas.parentElement, {childList: true, subtree: true, attributes: true, attributeFilter: ['hidden']});
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) view.addEventListener(type, pointer, options);
  for (const type of ['click', 'auxclick', 'contextmenu']) view.addEventListener(type, suppressClick, options);
  view.addEventListener('pointerout', event => {
    if (event.isTrusted && !event.relatedTarget && !held) leave();
  }, options);
  view.addEventListener('blur', cancel, options);
  sync();

  return () => {
    observer.disconnect();
    listeners.abort();
    if (frame) {
      cancel();
      canvas.style.pointerEvents = priorPointerEvents;
    }
  };
}
