const SCALE = 1.75;
const PORTRAIT_IDS = new Set([100, 101, 102, 103, 104]);
const VISIBLE = 0x10000000;
const DISABLED = 0x08000000;
const DEFAULT_BUTTON = 0x01;
const OWNER_DRAW = 0x0b;
const CHECK_BUTTONS = new Set([0x02, 0x03, 0x04, 0x05, 0x06, 0x09]);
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

export function createCatzDialogs(engineGetter, {onOpen, onClose, getArtwork, getPhotoPreview} = {}) {
  let breed;
  const instance = ++instanceCount;
  const dialogs = new Map();
  const command = (handle, id) => engineGetter()?._inta_catz_dialog_command(handle, id);

  function beginModal(handle, title) {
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
      arrangeDialog(record);
      if (focus) focus.element.autofocus = true;
      for (const control of record.controls) {
        if (!control.ownerDraw && !['edit', 'scrollbar'].includes(control.kind)) continue;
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

  function picture(element, url) {
    if (!url) return;
    const img = document.createElement('img');
    img.alt = '';
    img.src = url;
    img.draggable = false;
    element.classList.add('petz-native-picture');
    element.replaceChildren(img);
  }

  function arrangeDialog(record) {
    const {dialog, content, controls} = record;
    const visible = controls.filter(control => !control.element.hidden);
    const portraits = visible.filter(control => control.ownerDraw && PORTRAIT_IDS.has(control.id));
    const buttons = visible.filter(control => control.kind === 'button' && !control.ownerDraw && !control.field);
    const photo = record.title === 'Catz Photo';
    const welcome = record.title === 'Welcome';
    const adopt = portraits.length === 5;
    const name = record.title === 'Name your Catz';
    const help = record.title === 'Catz Help';
    for (const {element, style, ownerDraw, kind, id, text} of visible) {
      if (ownerDraw && PORTRAIT_IDS.has(id)) picture(element, getArtwork?.(id));
      else if (ownerDraw && id === 7770 && breed) picture(element, getArtwork?.(breed));
      else if (kind === 'static' && id === 6000 && welcome) picture(element, getArtwork?.(701));
      else if (kind === 'static' && id === 6000 && help) picture(element, getArtwork?.(700));
      else if (kind === 'static' && [3, 11, 14].includes(style & 0x1f) && /^\d+$/u.test(text))
        picture(element, getArtwork?.(Number(text)));
      else if (photo && id === 2001) picture(element, getPhotoPreview?.());
      else if (record.title === 'About Catz' && id === 652) picture(element, getArtwork?.(21));
    }

    // The engine's modal adapter omits owner-painted static controls.
    // Restore these known resources even when it supplies no element for them.
    if ((welcome || help || photo) && !visible.some(control => control.element.classList.contains('petz-native-picture'))) {
      const element = document.createElement('span');
      picture(element, photo ? getPhotoPreview?.() : getArtwork?.(welcome ? 701 : 700));
      if (element.childElementCount) visible.push({element, y: -1});
    }

    if (welcome || adopt || name || photo || help) {
      dialog.classList.add('petz-native-reflow');
      const actions = document.createElement('div');
      actions.className = 'petz-native-actions';
      for (const {element} of buttons.sort((a, b) => a.x - b.x)) actions.append(element);
      const body = visible.filter(control => !buttons.includes(control) && !portraits.includes(control));
      if (adopt) {
        const grid = document.createElement('div');
        grid.className = 'petz-native-breeds';
        for (const portrait of portraits) {
          const label = dialogLabel(portrait, controls);
          portrait.element.setAttribute('aria-pressed', String(breed === portrait.id));
          if (label) {
            const caption = document.createElement('span');
            caption.textContent = label.text.trim();
            portrait.element.append(caption);
            portrait.element.setAttribute('aria-label', label.text.trim());
            label.element.hidden = true;
          }
          grid.append(portrait.element);
        }
        content.append(...body.filter(control => !control.element.hidden)
          .sort((a, b) => a.y - b.y).map(control => control.element), grid, actions);
      } else {
        const images = body.filter(control => control.element.classList.contains('petz-native-picture'));
        const copy = body.filter(control => !images.includes(control)).sort((a, b) => a.y - b.y);
        content.append(...images.map(control => control.element),
          ...copy.map(control => control.element), actions);
      }
      return;
    }

    // The host occasionally reports unsigned or screen-relative dialog extents.
    // Size the scrollable sheet to its actual visible controls.
    const right = Math.max(100, ...visible.map(control => control.x + control.width));
    const bottom = Math.max(20, ...visible.map(control => control.y + control.height));
    content.style.width = `${(right + 8) * SCALE}px`;
    content.style.height = `${(bottom + 8) * SCALE}px`;
    dialog.style.setProperty('--catz-dialog-width', `${(right + 8) * SCALE + 34}px`);
  }

  function addControl(handle, className, text, id, style, x, y, width, height, update) {
    const record = dialogs.get(handle);
    if (!record) return;
    const kind = className.toLowerCase();
    const subtype = style & 0x0f;
    const ownerDraw = kind === 'button' && subtype === OWNER_DRAW;
    const defaultButton = kind === 'button' && subtype === DEFAULT_BUTTON;
    const checkButton = kind === 'button' && CHECK_BUTTONS.has(subtype);
    const groupBox = kind === 'button' && subtype === 0x07;
    const disabled = Boolean(style & DISABLED);
    let element;
    let field;
    if (kind === 'edit') {
      element = document.createElement(style & 0x0004 ? 'textarea' : 'input');
      if (element.tagName === 'INPUT') element.type = style & 0x0020 ? 'password' : 'text';
      element.autocomplete = 'off';
      element.readOnly = Boolean(style & 0x0800);
      element.value = text;
      element.disabled = disabled;
      element.setAttribute('aria-label', /name your catz/i.test(record.title) ? 'Catz name' : 'Catz text field');
      element.addEventListener('focus', () => engineGetter()?._inta_catz_dialog_focus?.(handle, id));
      element.addEventListener('input', () => {
        update(element.value);
        engineGetter()?._inta_catz_dialog_change(handle, id);
      });
    } else if (kind === 'scrollbar') {
      element = document.createElement('input');
      element.type = 'range';
      element.disabled = disabled;
      element.setAttribute('aria-label', 'Catz setting');
      element.addEventListener('input', () => engineGetter()?._inta_catz_dialog_scroll?.(handle, id, element.valueAsNumber));
      if (style & 1) element.style.writingMode = 'vertical-lr';
    } else if (checkButton) {
      element = document.createElement('label');
      field = document.createElement('input');
      field.type = [0x04, 0x09].includes(subtype) ? 'radio' : 'checkbox';
      field.disabled = disabled;
      const label = document.createElement('span');
      label.textContent = text.replace(/&(&?)/g, '$1');
      element.append(field, label);
      field.addEventListener('change', () => engineGetter()?._inta_catz_dialog_check?.(handle, id, Number(field.checked)));
    } else if (groupBox) {
      element = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = text;
      element.append(legend);
    } else if (kind === 'button') {
      element = document.createElement('button');
      element.type = 'button';
      text = text.replace(/&(&?)/g, '$1');
      if (ownerDraw && (!text || /^Button$/i.test(text))) {
        element.setAttribute('aria-label', 'Catz picture control');
      } else element.textContent = text;
      element.disabled = disabled;
      element.addEventListener('click', () => {
        if (ownerDraw && PORTRAIT_IDS.has(id)) {
          breed = id;
          for (const control of record.controls.filter(control => control.ownerDraw && PORTRAIT_IDS.has(control.id)))
            control.element.setAttribute('aria-pressed', String(control.id === id));
        }
        command(handle, id);
      });
    } else {
      element = document.createElement('span');
      element.textContent = text;
    }

    element.id = `${record.dialog.getAttribute('aria-labelledby')}-control-${record.controls.length}`;
    element.className = 'petz-native-control';
    if (defaultButton) element.dataset.petzDefault = '';
    if (ownerDraw) element.classList.add('petz-native-owner-draw');
    element.hidden = !(style & VISIBLE);
    element.style.position = 'absolute';
    element.style.left = `${x * SCALE}px`;
    element.style.top = `${y * SCALE}px`;
    element.style.width = `${Math.max(0, width) * SCALE}px`;
    element.style.height = `${Math.max(0, height) * SCALE}px`;
    record.controls.push({element, field, ownerDraw, defaultButton, kind, text, id, style, x, y, width, height});
    record.content.append(element);
  }

  function updateControl(handle, id, text, limit, checked, minimum, maximum, position) {
    const control = dialogs.get(handle)?.controls.findLast(control => control.id === id);
    if (!control) return;
    const {element, field, kind} = control;
    if (kind === 'edit') {
      element.maxLength = limit;
      if (element.value !== text) element.value = text;
    } else if (kind === 'scrollbar') {
      element.min = minimum;
      element.max = maximum;
      element.value = position;
    } else if (field) {
      field.checked = checked === 1;
      field.indeterminate = checked === 2;
    } else if (kind === 'static' && !element.classList.contains('petz-native-picture')) {
      control.text = text;
      element.textContent = text;
    }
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

  return {beginModal, addControl, updateControl, endModal, closeAll, hasOpenDialog: () => dialogs.size > 0};
}
