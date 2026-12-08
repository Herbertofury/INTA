const STORAGE_KEY = 'inta.customer.wallpaper.v1';
const MODES = ['auto', 'system', 'galaxy', 'still'];
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/bmp'];

export const WALLPAPER_CHOICES = Object.freeze({
  auto: 'Automatic',
  system: 'Operating system wallpaper',
  galaxy: 'daedalOS Galaxy',
  still: 'daedalOS Galaxy (still)',
});

export function chooseWallpaper(mode, hasLocalImport) {
  if (mode === 'auto' && hasLocalImport) return 'local';
  if (mode === 'system') return 'system';
  return mode === 'still' ? 'still' : 'galaxy';
}

function wallpaperDatabase(win) {
  return new Promise((resolve, reject) => {
    const request = win.indexedDB.open(STORAGE_KEY, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('wallpaper');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function localImage(win, action, file) {
  const db = await wallpaperDatabase(win);
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('wallpaper', action === 'read' ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('wallpaper');
      const request = action === 'read' ? store.get('current') :
        action === 'clear' ? store.delete('current') : store.put(file, 'current');
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || request.error);
    });
  } finally { db.close(); }
}

export function mountDesktopWallpaper(root) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const screen = root.querySelector('.ws-screen');
  const wallpaper = screen.querySelector('.ws-wallpaper');
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new win.AbortController();
  const {signal} = controller;
  let mode = 'auto', paused = false, inView = !win.IntersectionObserver, disposed = false;
  let imageUrl = null, assetVersion = 0, rendererGeneration = 0, loading = false, loadingImage = Boolean(win.indexedDB);
  let canvas = null, renderer = null, stillRequest = 0, loaderFailed = false;
  let backingWidth = 0, backingHeight = 0;
  try {
    const saved = win.localStorage.getItem(STORAGE_KEY);
    if (MODES.includes(saved)) mode = saved;
  } catch {}

  const visible = () => !paused && inView && !doc.hidden && !root.querySelector('.ws-screensaver:not([hidden])');
  const still = () => mode === 'still' || reduced.matches || root.dataset.motion === 'off';
  const cancelStill = () => {
    if (stillRequest) win.cancelAnimationFrame(stillRequest);
    stillRequest = 0;
  };

  function stopRenderer() {
    rendererGeneration++;
    loading = false;
    cancelStill();
    const oldCanvas = canvas;
    canvas = null;
    oldCanvas?.remove();
    renderer?.destroy();
    renderer = null;
    backingWidth = 0;
    backingHeight = 0;
    delete root.dataset.galaxyState;
  }
  function showScene() {
    if (!renderer || !visible()) return;
    renderer.setVisible(true);
    root.dataset.galaxyState = still() ? 'still' : 'animated';
    cancelStill();
    if (still()) {
      stillRequest = win.requestAnimationFrame(() => {
        stillRequest = win.requestAnimationFrame(() => {
          stillRequest = 0;
          if (still()) renderer?.setVisible(false);
        });
      });
    }
  }
  function fitCanvas() {
    if (!renderer || !visible()) return;
    const scale = Math.min(win.devicePixelRatio || 1, 1.5);
    const width = Math.floor(wallpaper.clientWidth * scale);
    const height = Math.floor(wallpaper.clientHeight * scale);
    if (!width || !height || (width === backingWidth && height === backingHeight)) return;
    backingWidth = width;
    backingHeight = height;
    renderer.resize(width, height);
    showScene();
  }
  async function beginGalaxy() {
    if (loading || loaderFailed) return;
    loading = true;
    const generation = ++rendererGeneration;
    try {
      const {createGalaxyRenderer} = await import('./daedalos-galaxy-renderer.mjs');
      if (disposed || generation !== rendererGeneration) return;
      loading = false;
      if (!visible()) return;
      const scale = Math.min(win.devicePixelRatio || 1, 1.5);
      backingWidth = Math.max(1, Math.floor(wallpaper.clientWidth * scale));
      backingHeight = Math.max(1, Math.floor(wallpaper.clientHeight * scale));
      canvas = doc.createElement('canvas');
      canvas.className = 'ws-galaxy-canvas';
      canvas.width = backingWidth;
      canvas.height = backingHeight;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener('webglcontextlost', event => {
        if (generation !== rendererGeneration) return;
        event.preventDefault();
        cancelStill();
        renderer?.destroy();
        renderer = null;
        root.dataset.galaxyState = 'context-lost';
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (disposed || generation !== rendererGeneration) return;
        try {
          renderer = createGalaxyRenderer(canvas);
          fitCanvas();
          if (visible()) showScene();
          else renderer.setVisible(false);
        } catch { loaderFailed = true; stopRenderer(); root.dataset.galaxyState = 'unavailable'; }
      });
      renderer = createGalaxyRenderer(canvas);
      wallpaper.append(canvas);
      showScene();
    } catch {
      if (disposed || generation !== rendererGeneration) return;
      loaderFailed = true;
      stopRenderer();
      root.dataset.galaxyState = 'unavailable';
    }
  }
  function sync() {
    if (disposed) return;
    const chosen = chooseWallpaper(mode, Boolean(imageUrl));
    root.dataset.wallpaperChoice = chosen;
    if (chosen === 'local' || chosen === 'system') {
      if (canvas || loading) stopRenderer();
      return;
    }
    if (!visible()) {
      cancelStill();
      renderer?.setVisible(false);
      if (renderer) root.dataset.galaxyState = 'paused';
      return;
    }
    if (loadingImage && mode === 'auto') return;
    if (renderer) {
      fitCanvas();
      showScene();
    } else if (!canvas) void beginGalaxy();
  }
  function replaceLocal(file) {
    if (imageUrl) win.URL.revokeObjectURL(imageUrl);
    imageUrl = file ? win.URL.createObjectURL(file) : null;
    if (imageUrl) wallpaper.style.setProperty('--imported-wallpaper', `url("${imageUrl}")`);
    else wallpaper.style.removeProperty('--imported-wallpaper');
  }
  function setMode(next) {
    if (!MODES.includes(next)) return;
    mode = next;
    try { win.localStorage.setItem(STORAGE_KEY, mode); } catch {}
    sync();
  }
  const resize = win.ResizeObserver ? new win.ResizeObserver(fitCanvas) : null;
  resize?.observe(wallpaper);
  const observer = win.IntersectionObserver ? new win.IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  }) : null;
  observer?.observe(screen);
  const conditions = new win.MutationObserver(sync);
  conditions.observe(root, {attributes: true, attributeFilter: ['data-motion']});
  const screensaver = root.querySelector('.ws-screensaver');
  if (screensaver) conditions.observe(screensaver, {attributes: true, attributeFilter: ['hidden']});
  reduced.addEventListener('change', sync, {signal});
  doc.addEventListener('visibilitychange', sync, {signal});
  screen.addEventListener('pointermove', event => {
    if (!renderer || still() || !visible() || event.buttons) return;
    const rect = screen.getBoundingClientRect();
    if (rect.width && rect.height) renderer.setTilt(
      Math.tanh(((event.clientX - rect.left) / rect.width * 2 - 1) * 0.22),
      Math.tanh(((event.clientY - rect.top) / rect.height * 2 - 1) * 0.22),
    );
  }, {passive: true, signal});
  if (loadingImage) {
    const initial = assetVersion;
    localImage(win, 'read').then(file => {
      if (!disposed && assetVersion === initial && file && TYPES.includes(file.type)) replaceLocal(file);
    }).catch(() => {}).finally(() => { loadingImage = false; sync(); });
  }
  sync();

  return {
    get mode() { return mode; },
    get hasImport() { return Boolean(imageUrl); },
    setMode,
    async importImage(file) {
      if (!file || !TYPES.includes(file.type)) throw new Error('Choose a JPEG, PNG, WebP, AVIF or BMP image.');
      const operation = ++assetVersion;
      const probe = win.URL.createObjectURL(file);
      try {
        const image = new win.Image();
        image.src = probe;
        await image.decode();
      } catch { throw new Error('This file could not be decoded as a wallpaper.'); }
      finally { win.URL.revokeObjectURL(probe); }
      if (disposed || operation !== assetVersion) return false;
      replaceLocal(file);
      setMode('auto');
      try { await localImage(win, 'write', file); return true; }
      catch { return false; }
    },
    async clearImage() {
      ++assetVersion;
      replaceLocal(null);
      sync();
      try { await localImage(win, 'clear'); return true; }
      catch { return false; }
    },
    pause() { paused = true; sync(); },
    resume() { paused = false; sync(); },
    destroy() {
      disposed = true;
      controller.abort();
      resize?.disconnect();
      observer?.disconnect();
      conditions.disconnect();
      stopRenderer();
      replaceLocal(null);
    },
  };
}
