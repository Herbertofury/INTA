export function nativePopup(canvas, popup, width = 640, height = 480) {
  let engine;
  let popupPosition = [0, 0, 0];
  let closePopup;

  function showPopup(json, address) {
    const choose = command => Atomics.store(engine.HEAP32, address >>> 2, command);
    closePopup?.();
    let items;
    try {
      items = JSON.parse(json);
    } catch {
      choose(-1);
      return;
    }
    const events = new AbortController();
    closePopup = (command = -1) => {
      events.abort();
      popup.hidden = true;
      popup.replaceChildren();
      canvas.focus({preventScroll: true});
      closePopup = undefined;
      choose(command);
    };

    const addItems = (parent, entries) => {
      for (const item of entries) {
        if (!item) {
          parent.append(document.createElement('hr'));
          continue;
        }
        const label = item.label.replace(/&&|&(?=\\S)/gu, match => match === '&&' ? '&' : '');
        if (item.sub) {
          const group = document.createElement('details');
          const heading = document.createElement('summary');
          heading.textContent = label;
          const children = document.createElement('div');
          addItems(children, item.sub);
          group.append(heading, children);
          parent.append(group);
          continue;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = (item.checked ? '✓ ' : '') + label;
        button.disabled = !item.id;
        button.addEventListener('click', () => closePopup(item.id));
        parent.append(button);
      }
    };

    addItems(popup, items);
    popup.hidden = false;
    const [x, y, flags] = popupPosition;
    const bounds = canvas.getBoundingClientRect();
    const alignment = flags & 8 ? popup.offsetWidth : flags & 4 ? popup.offsetWidth / 2 : 0;
    const left = bounds.left + x * bounds.width / width - alignment;
    const top = bounds.top + y * bounds.height / height;
    popup.style.left = Math.max(0, Math.min(left, innerWidth - popup.offsetWidth)) + 'px';
    popup.style.top = Math.max(0, Math.min(top, innerHeight - popup.offsetHeight)) + 'px';
    popup.querySelector('button:not(:disabled), summary')?.focus({preventScroll: true});
    document.addEventListener('pointerdown', event => {
      if (!popup.contains(event.target)) {
        event.stopImmediatePropagation();
        closePopup();
      }
    }, {capture: true, signal: events.signal});
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closePopup();
      }
    }, {capture: true, signal: events.signal});
    window.addEventListener('blur', () => closePopup(), {signal: events.signal});
  }
  return {
    cancel() { closePopup?.(); },
    connect(module) { engine = module; },
    position(...coordinates) { popupPosition = coordinates; },
    show: showPopup,
  };
}
