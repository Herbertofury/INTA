const DATABASE = 'inta-catz-profile';
const STORE = 'entries';
const PROFILE_LOCK = 'inta-catz-profile-active';
const MAX_ENTRIES = 2048;
const PROFILE_FILE = /^(?:(?:catz|kittenz|lastcat)\.ini|[a-z0-9 _'-]{1,123}\.cat)$/i;
const CONTROL = /[\x00-\x1f\x7f-\x9f]/u;
const CREDENTIAL_FIELD = /serial|regist|license|activation|product[ _-]*key/i;

function profileEntry(file, section, key, value) {
  if (typeof file !== 'string' || CONTROL.test(file) || !PROFILE_FILE.test(file) ||
      typeof section !== 'string' || typeof key !== 'string' || typeof value !== 'string') return null;

  section = section.trim();
  key = key.trim();
  if (!section || section.length > 127 || CONTROL.test(section) || /[\[\]]/u.test(section) ||
      !key || key.length > 127 || CONTROL.test(key) || key.startsWith(';') || /[=\[\]]/u.test(key) ||
      value.length > 511 || CONTROL.test(value) || CREDENTIAL_FIELD.test(section) || CREDENTIAL_FIELD.test(key)) return null;

  file = file.toUpperCase();
  const id = [file, section.toLowerCase(), key.toLowerCase()].join('\0');
  return {id, file, section, key, value};
}

function connectDatabase() {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DATABASE, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, {keyPath: 'id'});
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('The Catz profile is still open in another tab.'));
    };
  });
}

function readEntries(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll(null, MAX_ENTRIES);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function commitEntries(db, entries) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    const store = transaction.objectStore(STORE);
    for (const entry of entries) store.put(entry);
  });
}

function lockProfile() {
  const locks = globalThis.navigator?.locks;
  if (typeof locks?.request !== 'function') throw new Error('This browser cannot safely lock the Catz profile. Try Catz in an up-to-date browser.');
  return new Promise((resolve, reject) => {
    void locks.request(PROFILE_LOCK, {ifAvailable: true}, lock => {
      if (!lock) throw new Error('Catz is already open in another tab. Put it away there, then try again here.');
      return new Promise(release => resolve(release));
    }).catch(reject);
  });
}

export async function openCatzProfile() {
  if (!globalThis.indexedDB) throw new Error('This browser does not provide local Catz storage.');
  const release = await lockProfile();
  const entries = new Map();
  let db;
  try {
    db = await connectDatabase();
    for (const saved of await readEntries(db)) {
      const entry = profileEntry(saved?.file, saved?.section, saved?.key, saved?.value);
      if (entry && entry.id === saved.id) entries.set(entry.id, entry);
    }
  } catch (error) {
    db?.close();
    release();
    throw error;
  }

  const pending = new Map();
  let closed = false;
  let saving;

  function close() {
    if (closed) return;
    closed = true;
    db.close();
    // Do not hand off ownership before an already-started write settles.
    if (saving) void saving.then(release, release);
    else release();
  }
  db.onversionchange = close;

  function mount(fs) {
    const files = new Map();
    for (const entry of entries.values()) {
      if (!files.has(entry.file)) files.set(entry.file, new Map());
      const sections = files.get(entry.file);
      const sectionId = entry.section.toLowerCase();
      if (!sections.has(sectionId)) sections.set(sectionId, {name: entry.section, lines: []});
      sections.get(sectionId).lines.push(`${entry.key}="${entry.value}"`);
    }
    for (const [file, sections] of files) {
      const text = [...sections.values()].flatMap(({name, lines}) => [`[${name}]`, ...lines]).join('\r\n');
      fs.writeFile(`/game/${file}`, `${text}\r\n`);
    }
  }

  function remember(file, section, key, value) {
    if (closed) return false;
    const entry = profileEntry(file, section, key, value);
    if (!entry) return false;
    const previous = entries.get(entry.id);
    if (previous?.value === entry.value || (!previous && entries.size >= MAX_ENTRIES)) return false;
    entries.set(entry.id, entry);
    pending.set(entry.id, entry);
    return true;
  }

  async function flush() {
    while (pending.size && !closed) {
      const batch = [...pending.values()];
      try {
        await commitEntries(db, batch);
      } catch {
        return false;
      }
      for (const entry of batch) {
        if (pending.get(entry.id) === entry) pending.delete(entry.id);
      }
    }
    return !pending.size;
  }

  function save() {
    if (closed) return Promise.resolve(false);
    if (!pending.size) return Promise.resolve(true);
    saving ||= flush().finally(() => { saving = undefined; });
    return saving;
  }

  function petNames() {
    const names = new Map();
    for (const entry of entries.values()) {
      if (entry.file.endsWith('.CAT') && entry.key.toLowerCase() === 'petname' && entry.value) {
        names.set(entry.file, entry.value);
      }
    }
    return [...names.values()];
  }

  return {mount, remember, save, petNames, close};
}
