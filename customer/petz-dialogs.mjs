const SCALE = 1.75;
const VISIBLE = 0x10000000;
const DISABLED = 0x08000000;
const DEFAULT_BUTTON = 0x01;
const OWNER_DRAW = 0x0b;
let instanceCount = 0;

function dialogLabel(control, controls) {
  const {x, y, width, height} = control;
  const center = x + width / 2;
  const candidates = controls.filter(label => label.kind === 'static' && !label.element.hidden &&
    label.text.trim() && !/^(?:Text|\d+)$/i.test(label.text.trim()));

  if (control.ownerDraw) {
    return candidates.find(label => label.y >= y + height && label.y <= y + height + 12 &&
      label.x < center && label.x + label.width > center);
  }
  return candidates.find(label => x >= label.x + label.width && x - label.x - label.width <= 16 &&
    label.y < y + height && label.y + label.height > y);
}

export function createCatzDialogs(engineGetter, {onOpen, onClose} = {}) {
  const instance = ++instanceCount;
  const dialogs = new Map();
  const command = (handle, id) => engineGetter()?._inta_catz_dialog_command(handle, id);

  function beginModal(handle, title, width, height) {
    if (dialogs.has(handle)) endModal(handle);
    const dialog = document.createElement('dialog');
    dialog.className = 'petz-native-dialog';
    const heading = document.createElement('h2');
    heading.id = `catz-dialog-${instance}-${handle}`;
    heading.textContent = title || 'Catz';
    dialog.setAttribute('aria-labelledby', heading.id);

    const viewport = document.createElement('div');
    viewport.className = 'petz-native-dialog-scroll';
    const content = document.createElement('section');
    content.className = 'petz-native-controls';
    content.style.position = 'relative';
    content.style.width = `${Math.max(0, width) * SCALE}px`;
    content.style.height = `${Math.max(0, height) * SCALE}px`;
    viewport.append(content);
    dialog.append(heading, viewport);

    const record = {dialog, title: heading.textContent, content, controls: [], opened: false};
    dialogs.set(handle, record);
    document.body.append(dialog);

    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      const buttons = record.controls.filter(control => control.kind === 'button' &&
        !control.element.hidden && !control.element.disabled);
      const exit = buttons.find(control => control.id === 2) ??
        buttons.find(control => /^(?:Cancel|Exit)$/i.test(control.text));
      command(handle, exit?.id ?? 2);
    });
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing || event.target.tagName !== 'INPUT') return;
      const accept = record.controls.find(control => control.defaultButton &&
        !control.element.hidden && !control.element.disabled);
      event.preventDefault();
      command(handle, accept?.id ?? 1);
    });

    queueMicrotask(() => {
      if (dialogs.get(handle) !== record) return;
      const focus = record.controls.find(control => control.kind === 'edit' &&
        !control.element.hidden && !control.element.disabled);
      if (focus) focus.element.autofocus = true;
      for (const control of record.controls) {
        if (!control.ownerDraw && control.kind !== 'edit') continue;
        const label = dialogLabel(control, record.controls);
        if (label) {
          control.element.setAttribute('aria-labelledby', label.element.id);
          control.element.removeAttribute('aria-label');
        }
      }
      dialog.showModal();
      record.opened = true;
      onOpen?.(handle, record.title);
    });
  }

  function addControl(handle, className, text, id, style, x, y, width, height, update) {
    const record = dialogs.get(handle);
    if (!record) return;
    const kind = className.toLowerCase();
    const ownerDraw = kind === 'button' && (style & 0x0f) === OWNER_DRAW;
    const defaultButton = kind === 'button' && (style & 0x0f) === DEFAULT_BUTTON;
    let element;
    if (kind === 'edit') {
      element = document.createElement(style & 0x0004 ? 'textarea' : 'input');
      if (element.tagName === 'INPUT') element.type = style & 0x0020 ? 'password' : 'text';
      element.autocomplete = 'off';
      element.readOnly = Boolean(style & 0x0800);
      element.value = text;
      element.setAttribute('aria-label', /name your catz/i.test(record.title) ? 'Catz name' : 'Catz text field');
      element.addEventListener('input', () => {
        update(element.value);
        engineGetter()?._inta_catz_dialog_change(handle, id);
      });
    } else if (kind === 'button') {
      element = document.createElement('button');
      element.type = 'button';
      text = text.replace(/&(&?)/g, '$1');
      if (ownerDraw && (!text || /^Button$/i.test(text))) {
        element.setAttribute('aria-label', 'Catz picture control');
      } else element.textContent = text;
      element.addEventListener('click', () => command(handle, id));
    } else {
      element = document.createElement('span');
      element.textContent = text;
    }

    element.id = `${record.dialog.getAttribute('aria-labelledby')}-control-${record.controls.length}`;
    element.className = 'petz-native-control';
    if (ownerDraw) element.classList.add('petz-native-owner-draw');
    element.hidden = !(style & VISIBLE);
    if (kind === 'button' || kind === 'edit') element.disabled = Boolean(style & DISABLED);
    element.style.position = 'absolute';
    element.style.left = `${x * SCALE}px`;
    element.style.top = `${y * SCALE}px`;
    element.style.width = `${Math.max(0, width) * SCALE}px`;
    element.style.height = `${Math.max(0, height) * SCALE}px`;
    record.controls.push({element, ownerDraw, defaultButton, kind, text, id, x, y, width, height});
    record.content.append(element);
  }

  function endModal(handle) {
    const record = dialogs.get(handle);
    if (!record) return;
    dialogs.delete(handle);
    if (record.dialog.open) record.dialog.close();
    record.dialog.remove();
    if (record.opened) onClose?.(handle, record.title);
  }

  function closeAll() {
    for (const handle of [...dialogs.keys()].reverse()) endModal(handle);
  }

  return {beginModal, addControl, endModal, closeAll, hasOpenDialog: () => dialogs.size > 0};
}
