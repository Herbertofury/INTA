const foregroundControls = '.site-header, #petz-launch, .petz-dock, [aria-label="INTA website companion"], dialog';

export function mountPetzOverlay({sendInput, shelfPointer, onLayout, root = document.body}) {
  const canvas = document.createElement('canvas');
  canvas.hidden = true;
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%',
    pointerEvents: 'none', zIndex: '70', imageRendering: 'pixelated',
  });
  root.append(canvas);
  const drawing = canvas.getContext('2d', {alpha: true});
  const listeners = new AbortController();
  const inputOptions = {capture: true, signal: listeners.signal};
  let currentFrame;
  let readyFrame;
  let spareFrame;
  let scheduled = 0;
  let heldPointer;
  let handledClick;
  let enabled = true;

  function draw() {
    scheduled = 0;
    if (!enabled || !readyFrame) return;
    const {width, height} = readyFrame;
    const resized = canvas.width !== width || canvas.height !== height;
    const wasHidden = canvas.hidden;
    if (resized) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.setProperty('--petz-aspect', String(width / height));
    }
    spareFrame = currentFrame;
    currentFrame = readyFrame;
    readyFrame = null;
    drawing.putImageData(currentFrame, 0, 0);
    canvas.hidden = false;
    if (resized || wasHidden) onLayout?.();
  }

  function point(event, clamp = false) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.floor((event.clientX - rect.left) * canvas.width / rect.width);
    const y = Math.floor((event.clientY - rect.top) * canvas.height / rect.height);
    if (clamp) return [Math.max(0, Math.min(canvas.width - 1, x)), Math.max(0, Math.min(canvas.height - 1, y))];
    return x >= 0 && y >= 0 && x < canvas.width && y < canvas.height ? [x, y] : null;
  }

  function send(message, event, position, buttons = event.buttons) {
    const [x, y] = position;
    const modifiers = (event.shiftKey ? 4 : 0) | (event.ctrlKey ? 8 : 0);
    const state = (buttons & 3) | (buttons & 4 ? 16 : 0) | modifiers;
    sendInput(message, state, (y << 16) | x);
  }

  function opaque(position) {
    const [x, y] = position;
    return currentFrame.data[(y * canvas.width + x) * 4 + 3] !== 0;
  }

  function dragPoint(position) {
    const {start, offset} = heldPointer;
    if (!offset) return position;
    const distance = Math.hypot(position[0] - start[0], position[1] - start[1]);
    const weight = Math.max(0, 1 - distance / (2 * Math.hypot(...offset) + 18));
    return position.map((value, axis) => {
      const bound = axis ? canvas.height : canvas.width;
      return Math.max(0, Math.min(bound - 1, Math.round(value + offset[axis] * weight)));
    });
  }

  function move(event) {
    if (!enabled || !currentFrame || !event.isPrimary) return;
    const held = event.pointerId === heldPointer?.id;
    const position = point(event, held);
    if (!position) return;
    const target = held ? dragPoint(position) : opaque(position) ? position : shelfPointer?.(event) ?? position;
    send(0x0200, event, target, held ? event.buttons : 0);
    if (held) event.preventDefault();
  }

  function down(event) {
    if (!enabled || !currentFrame || !event.isPrimary || heldPointer || ![0, 2].includes(event.button)) return;
    handledClick = undefined;
    if (event.target instanceof Element && event.target.closest(foregroundControls)) return;
    const start = point(event);
    if (!start) return;
    const onScene = opaque(start);
    const shelfChrome = event.target instanceof Element && event.target.closest('.petz-shelf');
    if (shelfChrome && !onScene) return;
    const shelfPosition = onScene ? undefined : shelfPointer?.(event);
    if (!shelfPosition && !onScene) return;
    const offset = shelfPosition?.map((value, axis) => value - start[axis]);
    heldPointer = {id: event.pointerId, button: event.button, start, offset};
    handledClick = event.pointerId;
    send(event.button === 2 ? 0x0204 : 0x0201, event, shelfPosition ?? start);
    event.preventDefault();
    if (shelfChrome) event.stopImmediatePropagation();
  }

  function blockHandledClick(event) {
    if (handledClick === undefined || event.pointerId !== handledClick || (event.type === 'click' && event.detail === 0)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    handledClick = undefined;
  }

  function release(event) {
    if (heldPointer?.id !== event.pointerId) return;
    let position = point(event, true);
    if (position && (heldPointer.offset || !opaque(position))) position = shelfPointer?.(event) ?? position;
    if (position) send(heldPointer.button === 2 ? 0x0205 : 0x0202, event, position, 0);
    heldPointer = undefined;
    event.preventDefault();
  }

  window.addEventListener('pointermove', move, inputOptions);
  window.addEventListener('pointerdown', down, inputOptions);
  window.addEventListener('pointerup', release, inputOptions);
  window.addEventListener('pointercancel', release, inputOptions);
  window.addEventListener('click', blockHandledClick, inputOptions);
  window.addEventListener('contextmenu', blockHandledClick, inputOptions);

  function setEnabled(value) {
    value = Boolean(value);
    if (enabled === value) return;
    if (enabled && !value && heldPointer) {
      sendInput(heldPointer.button === 2 ? 0x0205 : 0x0202, 0, 0);
      heldPointer = undefined;
    }
    enabled = value;
    canvas.hidden = !enabled || !currentFrame;
  }

  return {
    canvas,
    captureBlob() {
      return new Promise(resolve => currentFrame ? canvas.toBlob(resolve) : resolve(null));
    },
    capture() {
      if (!currentFrame) return;
      // The modal previews the last original render. The game writes the full
      // BMP using its own camera when the visitor confirms the save.
      return canvas.toDataURL('image/png');
    },
    setStage(stage) {
      if (stage) {
        stage.append(canvas);
        Object.assign(canvas.style, {position: 'static', width: '', height: ''});
      } else {
        root.append(canvas);
        Object.assign(canvas.style, {position: 'fixed', width: '100%', height: '100%'});
      }
    },
    present(bytes, width, height) {
      if (!enabled || !width || !height || bytes.length !== width * height * 4) return;
      if (readyFrame?.width !== width || readyFrame?.height !== height) {
        readyFrame = spareFrame?.width === width && spareFrame?.height === height
          ? spareFrame : new ImageData(width, height);
        spareFrame = null;
      }
      readyFrame.data.set(bytes);
      if (!scheduled) scheduled = requestAnimationFrame(draw);
    },
    setEnabled,
    destroy() {
      setEnabled(false);
      listeners.abort();
      cancelAnimationFrame(scheduled);
      canvas.remove();
    },
  };
}
