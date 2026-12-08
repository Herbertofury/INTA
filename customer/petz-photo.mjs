const PHOTO_NAME = /^[A-Za-z0-9 _-]{1,64}\.bmp$/i;
const RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.bmp$/i;

function photoDialog(title) {
  const dialog = document.createElement('dialog');
  dialog.className = 'petz-native-dialog';
  dialog.setAttribute('aria-label', title);
  const heading = document.createElement('h2');
  heading.textContent = title;
  dialog.append(heading);
  document.body.append(dialog);
  return dialog;
}

export function createCatzPhotos() {
  const savedNames = new Set();
  let closed = false;
  let cancelPicker;
  let closeDownload;

  function choose(suggestion) {
    if (closed || cancelPicker) return Promise.resolve(null);
    closeDownload?.();
    return new Promise(resolve => {
      const dialog = photoDialog('Save Catz photo');
      const form = document.createElement('form');
      const label = document.createElement('label');
      label.textContent = 'File name';
      const input = document.createElement('input');
      input.type = 'text';
      input.required = true;
      input.maxLength = 68;
      input.value = PHOTO_NAME.test(suggestion) ? suggestion : 'Catz photo.bmp';
      input.autofocus = true;
      label.append(input);
      const actions = document.createElement('div');
      actions.className = 'success-actions';
      const save = document.createElement('button');
      save.type = 'submit';
      save.className = 'button primary';
      save.textContent = 'Save';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'button secondary';
      cancel.textContent = 'Cancel';
      actions.append(save, cancel);
      form.append(label, actions);
      dialog.append(form);

      function finish(filename) {
        if (!cancelPicker) return;
        cancelPicker = undefined;
        dialog.close();
        dialog.remove();
        resolve(filename);
      }

      cancelPicker = () => finish(null);
      cancel.addEventListener('click', cancelPicker);
      dialog.addEventListener('cancel', event => {
        event.preventDefault();
        finish(null);
      });
      input.addEventListener('input', () => input.setCustomValidity(''));
      form.addEventListener('submit', event => {
        event.preventDefault();
        const text = input.value.trim();
        const filename = /\.bmp$/i.test(text) ? text : `${text}.bmp`;
        const stem = filename.slice(0, -4);
        let message = '';
        if (!PHOTO_NAME.test(filename) || stem !== stem.trim() || RESERVED_NAME.test(filename)) {
          message = 'Use up to 64 letters, numbers, spaces, hyphens or underscores.';
        } else if (savedNames.has(filename.toLowerCase())) {
          message = 'A photo already uses that name. Choose another name.';
        }
        if (message) {
          input.setCustomValidity(message);
          input.reportValidity();
        } else finish(filename);
      });
      dialog.showModal();
      input.select();
    });
  }

  function present(filename, bytes, type = 'image/bmp') {
    queueMicrotask(() => {
      if (closed) return;
      closeDownload?.();
      const dialog = photoDialog(bytes ? 'Catz photo ready' : 'Catz could not save the photo');
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'button secondary';
      done.textContent = 'Done';
      const actions = document.createElement('div');
      actions.className = 'success-actions';
      let url;
      if (bytes) {
        if (type === 'image/bmp') savedNames.add(filename.toLowerCase());
        url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], {type}));
        const preview = document.createElement('img');
        preview.className = 'petz-photo-preview';
        preview.alt = 'Photo captured by Catz';
        preview.src = url;
        preview.addEventListener('error', () => { preview.hidden = true; });
        dialog.append(preview);
        const link = document.createElement('a');
        link.className = 'button primary';
        link.href = url;
        link.download = filename;
        link.textContent = type === 'image/png' ? 'Download PNG' : 'Download BMP';
        actions.append(link);
      }
      actions.append(done);
      dialog.append(actions);
      closeDownload = () => {
        closeDownload = undefined;
        dialog.close();
        dialog.remove();
        if (url) URL.revokeObjectURL(url);
      };
      done.addEventListener('click', closeDownload);
      dialog.addEventListener('cancel', event => {
        event.preventDefault();
        closeDownload?.();
      });
      dialog.showModal();
    });
  }

  function cancel() {
    cancelPicker?.();
  }

  function close() {
    closed = true;
    cancel();
    closeDownload?.();
  }

  return {choose, present, cancel, close};
}
