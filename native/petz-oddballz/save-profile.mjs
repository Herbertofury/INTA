const PROFILE = 'inta-oddballz';
const EGGZ = '/game/EGGZ';
const FOLDER = /^[a-z0-9 _-]{1,32}$/iu;
const SAVE_FILE = /^[a-z0-9 _-]{1,32}\.(?:rmb|sav)$/iu;

function openProfile() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PROFILE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saves');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function profileTransaction(database, mode, run) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('saves', mode);
    const request = run(transaction.objectStore('saves'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function withOddballzSaves(fs, play) {
  return navigator.locks.request(PROFILE, {ifAvailable: true}, async lock => {
    if (!lock) throw new Error('Oddballz is already open in another tab.');
    const database = await openProfile();
    try {
      const folders = fs.readdir(EGGZ).filter(name => FOLDER.test(name) && fs.isDir(fs.stat(`${EGGZ}/${name}`).mode));
      const mounted = new Set(folders);
      const previous = await profileTransaction(database, 'readonly', store => store.get('creatures')) ?? [];
      const unmounted = [];
      for (const [folder, name, bytes] of previous) {
        if (!FOLDER.test(folder) || !SAVE_FILE.test(name) || !(bytes instanceof Uint8Array)) continue;
        if (mounted.has(folder)) fs.writeFile(`${EGGZ}/${folder}/${name}`, bytes);
        else unmounted.push([folder, name, bytes]);
      }

      let result;
      try {
        result = await play();
      } catch (error) {
        if (error?.catzExitCode !== 0) throw error;
        result = 0;
      }
      if (result !== 0) return result;

      const saves = [...unmounted];
      for (const folder of folders) {
        const directory = `${EGGZ}/${folder}`;
        for (const name of fs.readdir(directory)) {
          if (!SAVE_FILE.test(name)) continue;
          const path = `${directory}/${name}`;
          if (fs.isFile(fs.stat(path).mode)) saves.push([folder, name, fs.readFile(path)]);
        }
      }
      await profileTransaction(database, 'readwrite', store => store.put(saves, 'creatures'));
      return result;
    } finally {
      database.close();
    }
  });
}
