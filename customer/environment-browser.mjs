/** Bounded, browser-local navigation. These pages never impersonate a real site. */
export const LOCAL_PAGES = Object.freeze({
  home: 'A little world of possibilities',
  help: 'Help & support',
  printer: 'Printer help',
  notifications: 'Notification practice',
  bookmarks: 'Bookmarks',
  history: 'History',
  downloads: 'Downloads',
  settings: 'Browser settings',
});
export const MAX_LOCAL_ADDRESS = 1000;
export const LOCAL_BOOKMARKS = Object.freeze(['inta://home', 'inta://help', 'inta://printer']);

export function resolveLocalAddress(input) {
  const address = String(input ?? '').trim();
  const tooLong = () => ({ kind: 'invalid', address: address.slice(0, MAX_LOCAL_ADDRESS), title: 'Address is too long', reason: 'length' });
  if (address.length > MAX_LOCAL_ADDRESS) return tooLong();
  const key = address.replace(/^inta:\/\//i, '').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (Object.hasOwn(LOCAL_PAGES, key)) return { kind: 'local', address: `inta://${key}`, page: key, title: LOCAL_PAGES[key] };
  if (!address) return { kind: 'local', address: 'inta://home', page: 'home', title: LOCAL_PAGES.home };
  if (/^https?:\/\//i.test(address) || /^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}(?:[/?#]|$)/i.test(address)) {
    try {
      const url = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('Invalid address');
      if (url.href.length > MAX_LOCAL_ADDRESS) return tooLong();
      return { kind: 'external', address: url.href, title: url.hostname, url: url.href };
    } catch { return { kind: 'invalid', address, title: 'Check that address' }; }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return { kind: 'invalid', address, title: 'Use an INTA page or web address' };
  return { kind: 'search', address, query: address, title: 'Find some help' };
}

export function createBrowserSession() {
  return { active: 1, nextId: 2, tabs: [{ id: 1, history: ['inta://home'], index: 0 }], visits: [] };
}

export function activeBrowserTab(session) { return session.tabs.find(tab => tab.id === session.active) || session.tabs[0]; }

export function navigateBrowser(session, address) {
  const destination = resolveLocalAddress(address);
  if (destination.kind === 'invalid') return { session, destination };
  const tab = activeBrowserTab(session);
  if (!tab) return { session: createBrowserSession(), destination };
  const visits = [destination.address, ...session.visits.filter(item => item !== destination.address)].slice(0, 40);
  if (tab.history[tab.index] === destination.address) return { destination, session: { ...session, visits } };
  const history = [...tab.history.slice(0, tab.index + 1), destination.address].slice(-30);
  const next = { ...tab, history, index: history.length - 1 };
  return { destination, session: { ...session, tabs: session.tabs.map(item => item.id === tab.id ? next : item), visits } };
}

export function browserHistoryStep(session, direction) {
  const tab = activeBrowserTab(session);
  const index = Math.max(0, Math.min(tab.history.length - 1, tab.index + (direction < 0 ? -1 : 1)));
  return { ...session, tabs: session.tabs.map(item => item.id === tab.id ? { ...item, index } : item) };
}

export function addBrowserTab(session, address = 'inta://home') {
  if (session.tabs.length >= 8) return session;
  const page = resolveLocalAddress(address);
  if (page.kind === 'invalid') return session;
  return { ...session, active: session.nextId, nextId: session.nextId + 1, tabs: [...session.tabs, { id: session.nextId, history: [page.address], index: 0 }] };
}

export function closeBrowserTab(session, id) {
  if (!session.tabs.some(tab => tab.id === id)) return session;
  if (session.tabs.length === 1) return { ...createBrowserSession(), visits: session.visits };
  const index = session.tabs.findIndex(tab => tab.id === id), tabs = session.tabs.filter(tab => tab.id !== id);
  return { ...session, tabs, active: session.active === id ? tabs[Math.min(index, tabs.length - 1)].id : session.active };
}

export function normalizeBookmarks(value) {
  if (!Array.isArray(value)) return [...LOCAL_BOOKMARKS];
  const safe = value.filter(address => typeof address === 'string' && address.trim()).map(resolveLocalAddress).filter(page => ['local', 'external'].includes(page.kind));
  return [...new Set(safe.map(page => page.address))].slice(0, 40);
}
