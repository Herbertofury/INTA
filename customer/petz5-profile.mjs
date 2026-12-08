export const petz5StorageId = 'catz5';
export const petz5ProfileLock = 'inta-petz5-active-profile';

const petFileLimit = 32 * 1024 * 1024;
const batchFileLimit = 16;
const batchByteLimit = 64 * 1024 * 1024;
const petMarker = new TextEncoder().encode('PfMaGiCpEtZIII');

function validPetFilename(name) {
  return /^.{1,116}\.pet$/iu.test(name) && name === name.trim() &&
    !/[\u0000-\u001f<>:"/\\|?*]/u.test(name) &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\./iu.test(name);
}

function hasPetMarker(bytes) {
  for (let start = bytes.indexOf(petMarker[0]); start >= 0; start = bytes.indexOf(petMarker[0], start + 1)) {
    if (petMarker.every((byte, index) => bytes[start + index] === byte)) return true;
  }
  return false;
}

async function getAdoptedPetz() {
  let directory = await navigator.storage.getDirectory();
  for (const part of [petz5StorageId, 'profile', 'Adopted Petz']) {
    directory = await directory.getDirectoryHandle(part, {create: true});
  }
  return directory;
}

async function listPetz(directory) {
  const pets = [];
  for await (const entry of directory.values()) {
    if (entry.kind === 'file' && validPetFilename(entry.name)) pets.push(entry);
  }
  return pets.sort((first, second) => first.name.localeCompare(second.name, undefined, {numeric: true}));
}

async function importPet(directory, file) {
  if (!validPetFilename(file.name) || file.size < 64 || file.size > petFileLimit) {
    throw new Error('Choose an original .pet file up to 32 MB.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 0xB8 || bytes[1] !== 0x0B || !hasPetMarker(bytes)) {
    throw new Error('Choose a compatible Petz 5 save.');
  }
  for await (const entry of directory.values()) {
    if (entry.name.toUpperCase() === file.name.toUpperCase()) {
      throw new Error(`${entry.name} already lives in this profile.`);
    }
  }
  const target = await directory.getFileHandle(file.name, {create: true});
  let output;
  try {
    output = await target.createWritable();
    await output.write(bytes);
    await output.close();
  } catch (error) {
    await output?.abort().catch(() => {});
    await directory.removeEntry(file.name).catch(() => {});
    throw error;
  }
}

function downloadPet(file) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function managePetz5Files() {
  if (typeof navigator.locks?.request !== 'function' || typeof navigator.storage?.getDirectory !== 'function') {
    throw new Error('This browser cannot safely open local Petz 5 files. Try the same site in a browser that supports local file storage and locking.');
  }
  await navigator.locks.request(petz5ProfileLock, {ifAvailable: true}, async lock => {
    if (!lock) throw new Error('Close Petz 5 in the other tab to manage its files.');
    const directory = await getAdoptedPetz();
    const dialog = document.createElement('dialog');
    dialog.className = 'request-dialog petz-file-dialog';
    dialog.setAttribute('aria-labelledby', 'petz-file-title');
    dialog.innerHTML = `<h2 id="petz-file-title">Petz 5 files</h2>
      <p class="dialog-subtitle">Keep a copy of your original saves or bring compatible .pet files into this browser.</p>
      <ul class="petz-file-list" aria-label="Adopted Petz"></ul>
      <p class="petz-file-empty">Your adopted Petz will appear here.</p>
      <label class="petz-file-picker">Import .pet files <input type="file" accept=".pet" multiple aria-describedby="petz-import-limit" /></label>
      <p id="petz-import-limit" class="field-note">Up to 16 files (32 MB each, 64 MB total). Existing Petz are never replaced.</p>
      <p class="petz-file-status" role="status" aria-live="polite"></p>
      <ul class="petz-import-results" aria-label="Import results" tabindex="0" hidden></ul>
      <form method="dialog"><button class="button secondary" autofocus>Back to INTA</button></form>`;
    const list = dialog.querySelector('.petz-file-list');
    const empty = dialog.querySelector('.petz-file-empty');
    const input = dialog.querySelector('input');
    const close = dialog.querySelector('form button');
    const status = dialog.querySelector('[role="status"]');
    const results = dialog.querySelector('.petz-import-results');

    async function render() {
      const pets = await listPetz(directory);
      empty.hidden = pets.length > 0;
      list.replaceChildren(...pets.map(entry => {
        const item = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = entry.name;
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'button secondary';
        save.textContent = 'Download';
        save.setAttribute('aria-label', `Download ${entry.name}`);
        save.addEventListener('click', async () => {
          try { downloadPet(await entry.getFile()); }
          catch { status.textContent = `Could not download ${entry.name}.`; }
        });
        item.append(name, save);
        return item;
      }));
    }

    input.addEventListener('change', async () => {
      const files = Array.from(input.files);
      if (!files.length) return;
      results.hidden = true;
      results.replaceChildren();
      if (files.length > batchFileLimit || files.reduce((total, file) => total + file.size, 0) > batchByteLimit) {
        status.textContent = 'Choose up to 16 files and 64 MB total. No Petz were imported.';
        input.value = '';
        return;
      }
      const returnFocus = document.activeElement === input;
      input.disabled = close.disabled = true;
      status.textContent = files.length === 1 ? `Importing ${files[0].name}…` : `Importing ${files.length} files…`;
      let imported = 0;
      try {
        for (const file of files) {
          let result;
          try {
            await importPet(directory, file);
            imported++;
            result = 'Imported.';
          } catch (error) {
            result = error?.message || 'Could not import this file.';
          }
          if (files.length === 1) {
            status.textContent = imported
              ? `${file.name} was imported into this browser. Petz 5 will check it when opened.`
              : result;
          } else {
            const item = document.createElement('li');
            item.textContent = `${file.name}: ${result}`;
            results.append(item);
          }
        }
        if (files.length > 1) {
          results.hidden = false;
          status.textContent = `${imported} imported, ${files.length - imported} not imported.${imported ? ' Petz 5 will check the imported files when opened.' : ''}`;
        }
        // A listing failure must not be reported as a failed write.
        if (imported) {
          try { await render(); }
          catch { status.textContent += ' Could not refresh the list. Reopen Pet files to check it.'; }
        }
      } finally {
        input.value = '';
        input.disabled = close.disabled = false;
        if (returnFocus && dialog.open) input.focus({preventScroll: true});
      }
    });
    dialog.addEventListener('cancel', event => { if (input.disabled) event.preventDefault(); });

    await render();
    document.body.append(dialog);
    try {
      await new Promise(resolve => {
        dialog.addEventListener('close', resolve, {once: true});
        dialog.showModal();
      });
    } finally {
      dialog.remove();
    }
  });
}
