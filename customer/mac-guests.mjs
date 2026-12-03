const ORIGIN = 'https://infinitemac.org';
const SYSTEMS = new Map([
  ['mac-system-1', { name: 'Macintosh System 1.0', disk: 'System 1.0', width: 512, height: 342 }],
  ['mac-system-6', { name: 'Macintosh System 6.0.4', disk: 'System 6.0.4', width: 512, height: 342 }],
  ['mac-system-7', { name: 'Macintosh System 7.5', disk: 'System 7.5', width: 640, height: 480 }],
]);

export function macGuestURL(id) {
  const system = SYSTEMS.get(id);
  if (!system) return null;
  const url = new URL('/embed', ORIGIN);
  url.searchParams.set('disk', system.disk);
  url.searchParams.set('auto_pause', 'true');
  return url;
}

export function mountMacGuests(root, screen, { onChange = () => {} } = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const guests = new Map();
  let current = null;
  let paused = false;
  const section = doc.createElement('section');
  section.className = 'ws-mac-guests';
  section.hidden = true;
  section.setAttribute('aria-label', 'Macintosh guest display');
  section.innerHTML = `
    <div class="ws-mac-controls">
      <button type="button" data-mac-return>Return to desktop</button>
      <button type="button" data-mac-expand>Expand desktop</button>
    </div>
    <p data-mac-status role="status"></p>`;
  const status = section.querySelector('[data-mac-status]');
  const returnButton = section.querySelector('[data-mac-return]');
  const expandButton = section.querySelector('[data-mac-expand]');
  const menu = doc.createElement('label');
  menu.className = 'ws-mac-selector';
  menu.innerHTML = `<span>Classic Macintosh</span>
    <select aria-label="Classic Macintosh">
      <option value="">Choose a guest</option>
      ${[...SYSTEMS].map(([id, {name}]) => `<option value="${id}">${name}</option>`).join('')}
    </select>`;
  const select = menu.querySelector('select');
  const desktopChildren = [...screen.children];
  root.querySelector('.ws-header-actions').append(menu);
  screen.append(section);

  function setGuestPaused(guest, value) {
    if (guest.ready) {
      guest.frame.contentWindow?.postMessage({
        type: value ? 'emulator_pause' : 'emulator_unpause',
      }, ORIGIN);
    }
  }

  function showStatus(guest) {
    status.textContent = guest?.message || '';
    status.hidden = !guest?.message;
  }

  function selectGuest(id) {
    if (id && !SYSTEMS.has(id)) return false;
    if (!current && !id) return true;
    for (const guest of guests.values()) {
      guest.frame.hidden = true;
      setGuestPaused(guest, true);
    }
    current = id || null;
    select.value = current || '';
    section.hidden = !current;
    desktopChildren.forEach(child => { child.inert = Boolean(current); });
    if (!current) {
      showStatus(null);
      onChange(false);
      select.focus({preventScroll: true});
      return true;
    }
    if (!guests.has(current)) {
      const system = SYSTEMS.get(current);
      const frame = doc.createElement('iframe');
      frame.title = `${system.name} on Infinite Mac`;
      frame.allow = 'cross-origin-isolated';
      frame.referrerPolicy = 'no-referrer';
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock allow-downloads');
      frame.style.setProperty('--mac-ratio', `${system.width} / ${system.height}`);
      frame.src = macGuestURL(current).href;
      const guest = { frame, ready: false, message: `Starting ${system.name}…`, timer: null };
      guest.timer = win.setTimeout(() => {
        guest.timer = null;
        if (guest.ready) return;
        guest.message = 'The guest is taking longer than expected. You can return to your desktop or open Infinite Mac separately.';
        if (guests.get(current) === guest) showStatus(guest);
      }, 30000);
      guests.set(current, guest);
      section.prepend(frame);
    }
    const guest = guests.get(current);
    guest.frame.hidden = false;
    setGuestPaused(guest, paused || doc.hidden);
    showStatus(guest);
    onChange(true);
    return true;
  }

  function onMessage(event) {
    if (event.origin !== ORIGIN || typeof event.data !== 'object' || !event.data) return;
    const guest = [...guests.values()].find(item => item.frame.contentWindow === event.source);
    if (!guest) return;
    if (event.data.type === 'emulator_loaded') {
      win.clearTimeout(guest.timer);
      guest.ready = true;
      guest.message = '';
      setGuestPaused(guest, guests.get(current) !== guest || paused || doc.hidden);
    } else if (event.data.type === 'emulator_exited' || event.data.type === 'emulator_error') {
      win.clearTimeout(guest.timer);
      guest.ready = false;
      guest.message = event.data.type === 'emulator_error'
        ? 'The Macintosh guest could not start. Return to the desktop to continue.'
        : 'The guest has shut down. Return to the desktop to continue.';
      guest.frame.remove();
      for (const [id, item] of guests) {
        if (item === guest) guests.delete(id);
      }
      if (!section.hidden && !section.querySelector('iframe:not([hidden])')) showStatus(guest);
      return;
    } else return;
    if (guests.get(current) === guest) showStatus(guest);
  }

  function updateAvailability() {
    const guest = guests.get(current);
    if (guest) setGuestPaused(guest, paused || doc.hidden);
  }
  function updateExpandLabel() {
    const expanded = doc.fullscreenElement === screen || screen.classList.contains('ws-screen-expanded');
    expandButton.textContent = expanded ? 'Return to monitor' : 'Expand desktop';
  }
  select.addEventListener('change', () => selectGuest(select.value));
  returnButton.addEventListener('click', () => {
    selectGuest('');
    if (doc.fullscreenElement === screen || screen.classList.contains('ws-screen-expanded')) {
      screen.querySelector('[data-ws-action="fullscreen-screen"]').focus();
    }
  });
  expandButton.addEventListener('click', () => {
    screen.querySelector('[data-ws-action="fullscreen-screen"]').click();
    updateExpandLabel();
  });
  const resizeObserver = new win.ResizeObserver(updateExpandLabel);
  resizeObserver.observe(screen);
  win.addEventListener('message', onMessage);
  doc.addEventListener('visibilitychange', updateAvailability);
  doc.addEventListener('fullscreenchange', updateExpandLabel);
  return {
    selectGuest,
    isActive: () => Boolean(current),
    pause() { paused = true; updateAvailability(); },
    resume() { paused = false; updateAvailability(); },
    destroy() {
      win.removeEventListener('message', onMessage);
      doc.removeEventListener('visibilitychange', updateAvailability);
      doc.removeEventListener('fullscreenchange', updateExpandLabel);
      resizeObserver.disconnect();
      for (const guest of guests.values()) win.clearTimeout(guest.timer);
      section.remove();
      menu.remove();
      desktopChildren.forEach(child => { child.inert = false; });
    },
  };
}
