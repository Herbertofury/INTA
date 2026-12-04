import {desktopOrigin} from './desktop-origin.mjs';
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

export function mountMacGuests(root, screen, { onChange = () => {}, onDesktopMessage = () => {} } = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const desktop = desktopOrigin(doc.querySelector('meta[name="inta-desktop-origin"]')?.content, win.location.href);
  const systems = new Map(SYSTEMS);
  if (desktop) systems.set('daedalos', {name:'Original daedalOS', origin:desktop});
  const guests = new Map();
  let current = null;
  let paused = false;
  let motion = true;
  const section = doc.createElement('section');
  section.className = 'ws-mac-guests';
  section.hidden = true;
  section.setAttribute('aria-label', 'Workstation display');
  section.innerHTML = '<p data-mac-status role="status"></p>';
  const status = section.querySelector('[data-mac-status]');
  const menu = doc.createElement('label');
  menu.className = 'ws-mac-selector';
  const menuName = 'Monitor system';
  menu.innerHTML = `<span>${menuName}</span>
    <select aria-label="${menuName}">
      ${desktop ? '<option value="daedalos">daedalOS</option>' : '<option value="unavailable" disabled>daedalOS</option>'}
      <option value="">INTA repair practice</option>
      ${[...SYSTEMS].map(([id, {name}]) => `<option value="${id}">${name}</option>`).join('')}
    </select>`;
  const select = menu.querySelector('select');
  const desktopChildren = [...screen.children].filter(child =>
    !child.matches('.ws-fault-overlay,.ws-screensaver,.ws-monitor-fullscreen,.ws-power-overlay'));
  (root.querySelector('[data-ws-systems]') || root.querySelector('.ws-header-actions')).prepend(menu);
  screen.append(section);

  function setGuestPaused(guest, value) {
    if (guest.origin && guest.ready) {
      const state = `${value}:${motion}`;
      if (guest.lastState === state) return;
      guest.lastState = state;
      guest.frame.contentWindow?.postMessage({type:'inta:desk:state',active:!value,motion}, guest.origin);
    }
    if (guest.ready && guest.mac) {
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
    if (id && !systems.has(id)) return false;
    if (!current && !id) return true;
    for (const guest of guests.values()) {
      guest.frame.hidden = true;
      setGuestPaused(guest, true);
    }
    current = id || null;
    select.value = current || '';
    section.hidden = !current;
    desktopChildren.forEach(child => { child.inert = Boolean(current); });
    screen.toggleAttribute('data-ws-guest', Boolean(current));
    if (!current) {
      showStatus(null);
      onChange(false);
      return true;
    }
    if (!guests.has(current)) {
      const system = systems.get(current);
      const frame = doc.createElement('iframe');
      frame.title = system.origin ? 'daedalOS desktop' : `${system.name} on Infinite Mac`;
      frame.allow = system.origin ? 'fullscreen; cross-origin-isolated' : 'cross-origin-isolated';
      frame.referrerPolicy = system.origin ? 'origin' : 'no-referrer';
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock allow-downloads allow-modals allow-forms allow-popups');
      if (system.origin) frame.className = 'ws-engine-frame';
      else frame.style.setProperty('--mac-ratio', `${system.width} / ${system.height}`);
      frame.src = system.origin || macGuestURL(current).href;
      const guest = { frame, origin:system.origin, mac: !system.origin, ready: false, message: `Starting ${system.name}…`, timer: null };
      guest.timer = win.setTimeout(() => {
        guest.timer = null;
        if (guest.ready) return;
        guest.message = `${system.name} is taking longer than expected. You can return to the practice desktop.`;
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
    if ((event.origin !== ORIGIN && event.origin !== desktop) || typeof event.data !== 'object' || !event.data) return;
    const guest = [...guests.values()].find(item => item.frame.contentWindow === event.source);
    if (!guest) return;
    if (guest.origin) {
      if (event.origin !== guest.origin || typeof event.data.type !== 'string' || !event.data.type.startsWith('inta:desktop:')) return;
      if (event.data.type === 'inta:desktop:ready') {
        win.clearTimeout(guest.timer);
        guest.ready = true;
        guest.message = '';
        setGuestPaused(guest, guests.get(current) !== guest || paused || doc.hidden);
        if (guests.get(current) === guest) showStatus(guest);
      } else if (guests.get(current) === guest && guest.ready && !paused) onDesktopMessage(event.data);
      return;
    }
    if (event.origin !== ORIGIN) return;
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
  select.addEventListener('change', () => selectGuest(select.value));
  win.addEventListener('message', onMessage);
  doc.addEventListener('visibilitychange', updateAvailability);
  return {
    selectGuest,
    selectDefault() {
      if (current) return;
      if (desktop) {
        selectGuest('daedalos');
        return;
      }
      current = 'unavailable';
      select.value = current;
      section.hidden = false;
      desktopChildren.forEach(child => { child.inert = true; });
      screen.setAttribute('data-ws-guest','');
      showStatus({message:'daedalOS is unavailable on this host. Another environment is available under Desktop & display.'});
      onChange(true);
    },
    isDesktopActive: () => current === 'daedalos',
    isActive: () => Boolean(current),
    setMotion(value) { motion = value; updateAvailability(); },
    sendDesktop(type, data) {
      const guest = guests.get(current);
      if (paused || !guest?.ready || !guest.origin) return false;
      guest.frame.contentWindow?.postMessage({type:`inta:desk:${type}`,...data},guest.origin);
      return true;
    },
    pause() { paused = true; updateAvailability(); },
    resume() { paused = false; updateAvailability(); },
    destroy() {
      win.removeEventListener('message', onMessage);
      doc.removeEventListener('visibilitychange', updateAvailability);
      for (const guest of guests.values()) win.clearTimeout(guest.timer);
      section.remove();
      menu.remove();
      desktopChildren.forEach(child => { child.inert = false; });
    },
  };
}
