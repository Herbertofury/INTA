const petDirectory = '/Adopted Petz';

export async function openPetz2Profile(engine, edition, report) {
  const {FS, IDBFS} = engine;
  const mount = `/inta-petz2-${edition}-adopted`;
  const sync = populate => new Promise((resolve, reject) => {
    FS.syncfs(populate, error => error ? reject(error) : resolve());
  });
  FS.mkdir(mount);
  FS.mount(IDBFS, {}, mount);
  try {
    await sync(true);
  } catch (error) {
    FS.unmount(mount);
    IDBFS.quit();
    throw error;
  }
  FS.symlink(mount, petDirectory);

  const openFiles = new Map();
  let dirty = false;
  let saving;
  let closed = false;
  function petFile(path) {
    if (typeof path !== 'string') return null;
    for (const directory of [mount, petDirectory]) {
      if (path.startsWith(directory + '/')) {
        const name = path.slice(directory.length + 1);
        if (name && !name.includes('/') && /\.pet$/i.test(name)) return name.toLowerCase();
      }
    }
    return null;
  }

  async function drain() {
    report('Saving adopted Petz…');
    while (dirty && !openFiles.size) {
      dirty = false;
      try {
        await sync(false);
      } catch (error) {
        dirty = true;
        throw error;
      }
    }
    if (!dirty) report('Adopted Petz saved in this browser.');
    return !dirty;
  }

  function flush() {
    if (saving) return saving;
    if (closed || !dirty || openFiles.size) return Promise.resolve(!dirty);
    saving = drain().finally(() => { saving = undefined; });
    return saving;
  }

  const schedule = () => {
    void flush().catch(() => report('Adopted Petz could not be saved to this browser.'));
  };
  const changed = (...paths) => {
    if (paths.some(petFile)) {
      dirty = true;
      schedule();
    }
  };
  const observer = FS.trackingDelegate;
  observer.onOpenFile = path => {
    const name = petFile(path);
    if (name) openFiles.set(name, (openFiles.get(name) ?? 0) + 1);
  };
  observer.onWriteToFile = (path, size) => {
    if (size > 0 && petFile(path)) dirty = true;
  };
  observer.onCloseFile = path => {
    const name = petFile(path);
    if (!name) return;
    const count = openFiles.get(name);
    if (count > 1) openFiles.set(name, count - 1);
    else openFiles.delete(name);
    schedule();
  };
  observer.onMovePath = changed;
  observer.onDeletePath = changed;
  report('Adopted Petz will be saved in this browser.');

  function close() {
    closed = true;
    for (const event of ['onOpenFile', 'onWriteToFile', 'onCloseFile', 'onMovePath', 'onDeletePath']) {
      delete observer[event];
    }
    IDBFS.quit();
  }
  return {flush, close};
}
