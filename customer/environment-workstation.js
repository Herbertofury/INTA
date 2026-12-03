import {fluent,isModernWindows} from './windows-practice.mjs';
import {mountDesktopWallpaper, WALLPAPER_CHOICES} from './desktop-wallpaper.mjs';
import { OS, BROWSERS, DEVICES, DEFAULTS, normalizeEnvironment, resolveEnvironment, localEnvironment } from './environment.mjs';
import { LOCAL_PAGES, createBrowserSession, activeBrowserTab, navigateBrowser, browserHistoryStep, addBrowserTab, closeBrowserTab, normalizeBookmarks, resolveLocalAddress } from './environment-browser.mjs';

const STORAGE = 'inta.customer.environment.v1';
const BOOKMARK_STORAGE = 'inta.customer.browser.bookmarks.v1';
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const symbol = name => {
  const paths = {
    back: '<path d="m14 5-7 7 7 7M7 12h13"/>',
    next: '<path d="m10 5 7 7-7 7M17 12H4"/>',
    home: '<path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9"/>',
    reload: '<path d="M19 8a8 8 0 1 0 1 7M19 3v6h-6"/>',
    star: '<path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1 6.2-5.6-3-5.6 3 1-6.2L3 9.6l6.2-.9z"/>',
    settings: '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
    shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c6 5 6 13 0 18-6-5-6-13 0-18"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || paths.globe}</svg>`;
};

/** Adds presentation and local browser apps to the existing window manager. */
export function mountAdaptiveEnvironment(root, { openApp, onHelp, onRequest, onAction, announce, download, onResize } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  const wallpaper = mountDesktopWallpaper(root);
  let wallpaperStatus = '';
  let detected = localEnvironment(win.navigator), preferences = { ...DEFAULTS }, resolved;
  let session = createBrowserSession(), bookmarks, browserElement = null, settingsElement = null;
  let paused = false, disposed = false, clockTimer = null, allowDemoNotifications = true, downloads = [];
  try { const saved = win.localStorage.getItem(STORAGE); if (saved !== null) preferences = normalizeEnvironment(JSON.parse(saved)); } catch {}
  try { bookmarks = normalizeBookmarks(JSON.parse(win.localStorage.getItem(BOOKMARK_STORAGE))); } catch { bookmarks = normalizeBookmarks(); }
  const bar = doc.createElement('div');
  bar.className = 'ws-environment-bar';
  bar.innerHTML = '<span class="ws-environment-summary"></span><button type="button" data-ws-app="environment" title="Change the operating system, browser, computer shape and local clock">Personalize this computer</button>';
  root.querySelector('.ws-header').after(bar);
  const clock = doc.createElement('button');
  clock.type = 'button'; clock.className = 'ws-clock'; clock.dataset.wsApp = 'environment';
  clock.title = 'Personalize the time zone and computer';
  root.querySelector('.ws-taskbar').insertBefore(clock, root.querySelector('.ws-screen-expand'));
  const menu = doc.createElement('div');
  menu.className = 'ws-system-menubar';
  menu.innerHTML = '<button type="button" data-ws-action="start" aria-expanded="false" aria-haspopup="true" title="Open the app menu"><span class="ws-system-mark" aria-hidden="true"></span><b>INTA</b></button><span>Computer</span><button type="button" data-ws-app="environment">View</button><button type="button" data-ws-app="help">Help</button><span class="ws-system-region"></span>';
  root.querySelector('.ws-screen').prepend(menu);
  const startMark = doc.createElement('span');
  startMark.className = 'ws-os-mark'; startMark.setAttribute('aria-hidden', 'true');
  root.querySelector('.ws-start').prepend(startMark);
  root.querySelector('.ws-start').insertAdjacentHTML('afterbegin',fluent('apps','plain'));

  function save() {
    try { win.localStorage.setItem(STORAGE, JSON.stringify(preferences)); }
    catch { announce?.('Your appearance works for this visit. This browser could not save the preference.'); }
  }
  function saveBookmarks() { try { win.localStorage.setItem(BOOKMARK_STORAGE, JSON.stringify(bookmarks)); } catch { announce?.('The bookmark is available for this visit. This browser could not save it.'); } }
  function updateClock() {
    if (clockTimer !== null) win.clearTimeout(clockTimer);
    clockTimer = null;
    if (disposed) return;
    const now = new Date();
    if (resolved.regionMode === 'off') { clock.textContent = 'INTA'; clock.title = 'Regional context is off. Personalize this computer.'; }
    else {
      const options = { hour: 'numeric', minute: '2-digit', ...(resolved.timeZone ? { timeZone: resolved.timeZone } : {}) };
      try {
        clock.textContent = new Intl.DateTimeFormat(resolved.locale || undefined, options).format(now);
        clock.title = new Intl.DateTimeFormat(resolved.locale || undefined, { ...options, weekday: 'long', month: 'long', day: 'numeric' }).format(now) + (resolved.timeZone ? ` · ${resolved.timeZone}` : '');
      } catch { clock.textContent = 'Local time'; }
    }
    if (!paused && !doc.hidden && resolved.regionMode !== 'off') clockTimer = win.setTimeout(updateClock, 60000 - (Date.now() % 60000));
  }
  function apply() {
    resolved = resolveEnvironment(preferences, detected);
    root.dataset.os = resolved.os; root.dataset.browser = resolved.browser; root.dataset.device = resolved.device;
    root.dataset.osFamily = resolved.os.startsWith('windows') ? 'windows' : ['ios', 'ipados'].includes(resolved.os) ? 'apple-mobile' : resolved.os;
    const start = root.querySelector('.ws-start');
    const launcher = ['android', 'ios', 'ipados', 'chromeos'].includes(resolved.os) ? 'Apps' : resolved.os === 'macos' ? 'Finder' : resolved.os === 'linux' ? 'Activities' : resolved.os === 'windows-xp' ? 'start' : 'Start';
    start.querySelector('b').textContent = launcher;
    start.title = `Open ${launcher}`;
    start.setAttribute('aria-label',launcher);
    const summary = root.querySelector('.ws-environment-summary');
    summary.innerHTML = `<b>${esc(resolved.os === 'windows' ? 'Windows' : resolved.osLabel)}</b><span>${esc(resolved.browserLabel)}</span><span>${esc(resolved.deviceLabel)}</span>`;
    root.querySelector('.ws-system-region').textContent = resolved.regionMode === 'off' ? '' : ((resolved.regionMode === 'manual' ? preferences.region : '') || resolved.timeZone.split('/').at(-1)?.replaceAll('_', ' ') || '');
    root.querySelector('.ws-computer-caption').lastElementChild.textContent = isModernWindows(resolved.os)?'Windows 11 practice desktop · independent INTA simulation. This is not your PC.':`${resolved.osLabel} appearance · an interactive website recreation. Vintage computer offers real emulation.`;
    const browserTitle = root.querySelector('.ws-window[data-app=browser] .ws-window-title span');
    if (browserTitle) browserTitle.textContent = resolved.browserLabel;
    const welcome = root.querySelector('.ws-welcome');
    welcome.querySelector('span').textContent = ['ios', 'ipados', 'android'].includes(resolved.os) ? 'Made for' : 'Welcome to';
    welcome.querySelector('strong').innerHTML = ['ios', 'ipados', 'android'].includes(resolved.os) ? 'a little<br>discovery.' : 'your little<br>computer.';
    updateClock(); renderSettings(); renderBrowser(); onResize?.();
    doc.dispatchEvent(new win.CustomEvent('inta:environment-change', { detail: { settings: { ...preferences }, environment: { ...resolved } } }));
  }
  function setEnvironment(value) { preferences = normalizeEnvironment({ ...preferences, ...value }); save(); apply(); return { ...resolved }; }

  function wallpaperMarkup() {
    const id = root.id + '-env-wallpaper';
    const options = Object.entries(WALLPAPER_CHOICES).map(([value, label]) =>
      `<option value="${value}" ${wallpaper.mode === value ? 'selected' : ''}>${esc(label)}</option>`).join('');
    return `<fieldset class="ws-wallpaper-settings"><legend>Desktop wallpaper</legend><label for="${id}">Wallpaper source</label><select id="${id}" data-env-wallpaper="mode">${options}</select><label for="${id}-file">Import a wallpaper from this device</label><input id="${id}-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/bmp" data-env-wallpaper="file"><button type="button" data-env-wallpaper="clear">Remove imported wallpaper</button><p>Automatic uses your locally imported image when available, then the original animated daedalOS Galaxy. Imported images stay in this browser.</p><p class="ws-wallpaper-status" role="status">${esc(wallpaperStatus)}</p></fieldset>`;
  }

  function settingsMarkup() {
    const select = (name, title, values) => `<label for="${root.id}-env-${name}">${title}</label><select id="${root.id}-env-${name}" data-env-setting="${name}"><option value="auto" ${preferences[name] === 'auto' ? 'selected' : ''}>Match my device</option>${Object.entries(values).map(([key, value]) => `<option value="${key}" ${preferences[name] === key ? 'selected' : ''}>${esc(value)}</option>`).join('')}</select>`;
    return `<div class="ws-env-settings"><p class="ws-env-eyebrow">MAKE YOURSELF AT HOME</p><h3>Your computer. Any era.</h3><p>Try a familiar desktop, or take a little trip back in time. Your open apps, notes and companion stay with you.</p><div class="ws-era-presets" aria-label="Quick appearance choices"><button type="button" data-env-preset="auto">Match my device</button><button type="button" data-env-preset="xp">Back to XP</button><button type="button" data-env-preset="modern">Modern Windows</button><button type="button" data-env-preset="mac">A little Mac</button></div><div class="ws-env-fields"><div>${select('os', 'Operating system appearance', OS)}</div><div>${select('browser', 'Browser appearance', BROWSERS)}</div><div>${select('device', 'Computer shape', DEVICES)}</div><div><label for="${root.id}-env-region-mode">Regional atmosphere</label><select id="${root.id}-env-region-mode" data-env-setting="regionMode"><option value="auto" ${preferences.regionMode === 'auto' ? 'selected' : ''}>Use my browser’s time zone</option><option value="manual" ${preferences.regionMode === 'manual' ? 'selected' : ''}>Choose a place</option><option value="off" ${preferences.regionMode === 'off' ? 'selected' : ''}>Off</option></select></div></div>${wallpaperMarkup()}${preferences.regionMode === 'manual' ? `<form class="ws-region-form" data-env-form="region"><label for="${root.id}-region">Place label</label><input id="${root.id}-region" name="region" value="${esc(preferences.region)}" placeholder="e.g. Colorado" maxlength="80"><label for="${root.id}-time-zone">Time zone</label><input id="${root.id}-time-zone" name="timeZone" value="${esc(preferences.timeZone || resolved.timeZone)}" list="${root.id}-time-zones" placeholder="America/Denver" maxlength="80" required><datalist id="${root.id}-time-zones">${['America/Denver', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Asia/Tokyo', 'Australia/Sydney', 'UTC'].map(zone => `<option value="${zone}">`).join('')}</datalist><button type="submit" data-env-action="save-region">Set place & clock</button><p class="ws-region-feedback" role="status"></p></form>` : ''}<div class="ws-env-detected"><b>What this browser shares</b><p>${esc(OS[detected.os])} · ${esc(BROWSERS[detected.browser])}</p><p>${detected.os === 'windows' ? 'Windows 10 and 11 often identify themselves the same way. Choose your version above for the look you want. ' : ''}A browser cannot reliably tell a desktop from a laptop. You can change any choice.</p><p>Time zone comes from your browser. No GPS, IP lookup or computer scan.</p></div><div class="ws-inline-actions"><button type="button" data-ws-app="browser">Try your browser</button><button type="button" data-ws-app="display">Screensavers</button></div></div>`;
  }
  function renderSettings() {
    if (!settingsElement?.isConnected) return;
    const focused = settingsElement.contains(doc.activeElement) ? doc.activeElement : null;
    const attribute = focused && ['data-env-setting', 'data-env-preset', 'data-env-action', 'data-env-wallpaper'].find(name => focused.hasAttribute(name));
    const value = attribute ? focused.getAttribute(attribute) : null;
    settingsElement.innerHTML = settingsMarkup();
    if (attribute) [...settingsElement.querySelectorAll(`[${attribute}]`)].find(element => element.getAttribute(attribute) === value)?.focus({ preventScroll: true });
  }
  const pageButton = (page, label = LOCAL_PAGES[page]) => `<button type="button" data-vb-page="${page}">${esc(label)}</button>`;
  function listPage(title, addresses, empty) {
    return `<article class="ws-browser-page"><p class="ws-env-eyebrow">YOUR LITTLE BROWSER</p><h3>${title}</h3>${addresses.length ? `<ul class="ws-browser-list">${addresses.map(address => { const page = resolveLocalAddress(address); return `<li><button type="button" data-vb-address="${esc(address)}"><b>${esc(page.title)}</b><small>${esc(address)}</small></button></li>`; }).join('')}</ul>` : `<p>${empty}</p>`}</article>`;
  }
  function browserPage(destination) {
    if (destination.kind === 'external') return `<article class="ws-browser-page ws-browser-outside">${symbol('globe')}<p class="ws-env-eyebrow">OUT INTO THE REAL WEB</p><h3>${esc(destination.title)}</h3><p>This little browser keeps its pages inside INTA. Open this address in a real browser tab when you are ready.</p><a href="${esc(destination.url)}" target="_blank" rel="noopener noreferrer" class="ws-browser-link">Open ${esc(destination.title)}</a><p class="ws-browser-address-caption">${esc(destination.url)}</p></article>`;
    if (destination.kind === 'search') return `<article class="ws-browser-page"><p class="ws-env-eyebrow">LET’S WORK THROUGH IT</p><h3>A helping hand.</h3><p>You asked: <strong>${esc(destination.query)}</strong></p><p>Take this question to INTA’s step-by-step help. You can message or schedule with a person from there, too.</p><button type="button" data-vb-help="${esc(destination.query)}">Find help for this problem</button><button type="button" data-vb-request="${esc(destination.query)}">Message / schedule with INTA</button></article>`;
    switch (destination.page) {
      case 'bookmarks': return listPage('Your bookmarks.', bookmarks, 'Choose the star beside an address to keep it here.');
      case 'history': return listPage('Where you have been.', session.visits, 'Open a page to start exploring. History stays in memory for this visit.');
      case 'downloads': return `<article class="ws-browser-page"><p class="ws-env-eyebrow">A LITTLE SOMETHING TO KEEP</p><h3>Your downloads.</h3><p>Save a short checklist to use when you ask for computer help. This creates a real text file on your device.</p><button type="button" data-vb-action="download-checklist">Download support checklist (.txt)</button>${downloads.length ? `<ul class="ws-browser-list">${downloads.map(name => `<li><b>${esc(name)}</b><small>Download requested from your browser.</small></li>`).join('')}</ul>` : '<p class="ws-browser-footnote">No downloads yet.</p>'}</article>`;
      case 'notifications': return `<article class="ws-browser-page ws-notification-page"><p class="ws-env-eyebrow">TRY IT HERE FIRST</p><h3>Take back your notifications.</h3><p>A website asking to “Allow notifications” does not need that permission to show you a video or a download. Practice switching it off here.</p><div class="ws-demo-notification"><span>${symbol('shield')}</span><div><b>${allowDemoNotifications ? 'You won a prize!' : 'Quiet again.'}</b><p>${allowDemoNotifications ? 'Example notification · practice only' : 'The example site can no longer interrupt.'}</p></div></div><label class="ws-demo-permission"><span><b>example-site.test</b><small>A fictional site for this practice</small></span><select data-vb-setting="notifications" aria-label="Example website notification permission"><option value="allow" ${allowDemoNotifications ? 'selected' : ''}>Allow</option><option value="block" ${allowDemoNotifications ? '' : 'selected'}>Block</option></select></label><p class="ws-browser-footnote">This changes only the example. Your real browser settings stay untouched.</p><button type="button" data-vb-help="Unwanted website notifications and pop-up spam" data-vb-guide-browser="detected">Show me the real steps</button><button type="button" data-vb-request="I need help stopping unwanted browser notifications.">Ask INTA for a hand</button></article>`;
      case 'printer': return `<article class="ws-browser-page"><p class="ws-env-eyebrow">LET’S GET IT PRINTING</p><h3>Tell us what’s on the label.</h3><p>Your printer’s exact brand and model help us find the right official driver and steps. Open printer help to enter it.</p><button type="button" data-ws-app="printer">Find help for my printer</button><div class="ws-browser-note"><b>A good first check</b><p>Make sure the printer is on, its paper is loaded, and the selected printer matches the one you want to use.</p></div></article>`;
      case 'help': return `<article class="ws-browser-page"><p class="ws-env-eyebrow">A FRIENDLY START</p><h3>What’s not quite right?</h3><div class="ws-browser-topics"><button type="button" data-vb-help="My computer is running slowly">A slow computer</button><button type="button" data-vb-help="I cannot connect to Wi-Fi">Wi-Fi trouble</button>${pageButton('notifications', 'Pop-ups & notifications')}${pageButton('printer', 'A printer that won’t print')}<button type="button" data-vb-help="I need help recovering missing files">Missing files</button><button type="button" data-vb-help="I need help with email">Email trouble</button></div><p>Plain-language first steps, useful links, and a person when you need one.</p><button type="button" data-vb-request="I would like some help with my computer.">Message / schedule with INTA</button></article>`;
      case 'settings': return `<article class="ws-browser-page"><p class="ws-env-eyebrow">A BROWSER THAT FEELS LIKE HOME</p><h3>Make it yours.</h3><label for="${root.id}-browser-style">Browser appearance</label><select id="${root.id}-browser-style" data-env-setting="browser"><option value="auto" ${preferences.browser === 'auto' ? 'selected' : ''}>Match my browser</option>${Object.entries(BROWSERS).map(([key, label]) => `<option value="${key}" ${preferences.browser === key ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select><div class="ws-browser-topics">${pageButton('bookmarks')}${pageButton('history')}${pageButton('downloads')}${pageButton('notifications', 'Practice notification settings')}</div><p class="ws-browser-footnote">Appearance and bookmarks save in this browser. Tabs and history last for this visit. Real browser preferences stay untouched.</p><button type="button" data-vb-action="clear-history">Clear this visit’s history</button><button type="button" data-ws-app="environment">Computer appearance & clock</button></article>`;
      default: return `<article class="ws-browser-page ws-browser-home"><div class="ws-browser-home-mark" aria-hidden="true">i</div><p class="ws-env-eyebrow">WELCOME TO YOUR CORNER OF THE INTERNET</p><h3>Stay curious.</h3><p>A familiar little browser. A world of things to discover.</p><div class="ws-browser-topics">${pageButton('help', 'Find a little help')}${pageButton('printer', 'Get it printing')}<button type="button" data-vb-action="discover">Learn something new</button><button type="button" data-vb-action="games">Take a play break</button></div><div class="ws-browser-note"><b>A quieter computer starts here.</b><p>Learn how to stop those persistent website notifications.</p>${pageButton('notifications', 'Try the practice')}</div><p class="ws-browser-footnote">Explore INTA pages here. Real websites open in a real tab.</p></article>`;
    }
  }
  function renderBrowser({ focus = 'preserve' } = {}) {
    if (!browserElement?.isConnected) return;
    const focused = browserElement.contains(doc.activeElement) ? doc.activeElement : null;
    const rememberAttribute = focused && ['data-env-setting', 'data-vb-setting', 'data-vb-action', 'data-vb-tab', 'data-vb-close', 'name'].find(name => focused.hasAttribute(name));
    const remembered = rememberAttribute ? { attribute: rememberAttribute, value: focused.getAttribute(rememberAttribute) } : null;
    const addressDraft = focused?.getAttribute('name') === 'address' ? { value: focused.value, start: focused.selectionStart, end: focused.selectionEnd } : null;
    const previousScroll = browserElement.querySelector('.ws-browser-content')?.scrollTop || 0;
    const tab = activeBrowserTab(session), destination = resolveLocalAddress(tab.history[tab.index]);
    const title = BROWSERS[resolved.browser];
    browserElement.dataset.browser = resolved.browser;
    browserElement.innerHTML = `<div class="ws-browser-shell"><div class="ws-browser-brand"><span class="ws-browser-logo" aria-hidden="true"></span><b>${esc(title)}</b><span>INTA edition</span></div><div class="ws-browser-tabs" role="tablist" aria-label="Browser tabs">${session.tabs.map(item => { const page = resolveLocalAddress(item.history[item.index]); return `<div class="ws-browser-tab ${item.id === session.active ? 'is-active' : ''}"><button type="button" role="tab" aria-selected="${item.id === session.active}" data-vb-tab="${item.id}">${symbol('globe')}<span>${esc(page.title)}</span></button><button type="button" class="ws-browser-close" data-vb-close="${item.id}" title="Close ${esc(page.title)}" aria-label="Close ${esc(page.title)} tab">×</button></div>`; }).join('')}<button type="button" class="ws-browser-new" data-vb-action="new-tab" title="Open a new tab" aria-label="Open a new browser tab" ${session.tabs.length >= 8 ? 'disabled' : ''}>+</button></div><form class="ws-browser-toolbar" data-vb-form="address"><button type="button" data-vb-action="back" title="Go back" aria-label="Go back" ${tab.index === 0 ? 'disabled' : ''}>${symbol('back')}</button><button type="button" data-vb-action="forward" title="Go forward" aria-label="Go forward" ${tab.index >= tab.history.length - 1 ? 'disabled' : ''}>${symbol('next')}</button><button type="button" data-vb-action="reload" title="Reload this local page" aria-label="Reload this page">${symbol('reload')}</button><label class="ws-sr-only" for="${root.id}-browser-address">Address or computer problem</label><input id="${root.id}-browser-address" name="address" value="${esc(destination.address)}" placeholder="An INTA page, web address or computer problem" maxlength="1000" autocomplete="off" spellcheck="false"><button type="button" data-vb-action="bookmark" title="${bookmarks.includes(destination.address) ? 'Remove bookmark' : 'Bookmark this page'}" aria-label="${bookmarks.includes(destination.address) ? 'Remove bookmark' : 'Bookmark this page'}" aria-pressed="${bookmarks.includes(destination.address)}">${symbol('star')}</button><button type="button" data-vb-page="settings" title="Browser settings" aria-label="Browser settings">${symbol('settings')}</button><button type="submit" class="ws-sr-only">Go</button></form><nav class="ws-browser-bookmark-bar" aria-label="Quick pages">${pageButton('home', 'Home')}${pageButton('bookmarks')}${pageButton('downloads')}${pageButton('history')}</nav><div class="ws-browser-content">${browserPage(destination)}</div><div class="ws-browser-status"><span>${destination.kind === 'local' ? 'Local INTA page' : destination.kind === 'external' ? 'External address · opens in a new tab' : 'Local help search'}</span><span>Ready</span></div></div>`;
    const pageHeading = browserElement.querySelector('.ws-browser-content h3');
    if (pageHeading) pageHeading.tabIndex = -1;
    let nextFocus = null;
    if (focus === 'page') nextFocus = pageHeading;
    else if (focus === 'tab') nextFocus = browserElement.querySelector('[role=tab][aria-selected=true]');
    else if (focus === 'address') nextFocus = browserElement.querySelector('[name=address]');
    else if (remembered) {
      nextFocus = ['data-vb-tab', 'data-vb-close'].includes(remembered.attribute)
        ? browserElement.querySelector('[role=tab][aria-selected=true]')
        : [...browserElement.querySelectorAll(`[${remembered.attribute}]`)].find(element => element.getAttribute(remembered.attribute) === remembered.value);
      if (nextFocus?.disabled) nextFocus = pageHeading;
      if (addressDraft && nextFocus?.getAttribute('name') === 'address') nextFocus.value = addressDraft.value;
    }
    if (focus === 'preserve') browserElement.querySelector('.ws-browser-content').scrollTop = previousScroll;
    nextFocus?.focus({ preventScroll: true });
    if (focus === 'address') nextFocus?.select();
    else if (addressDraft && focus === 'preserve' && nextFocus?.getAttribute('name') === 'address') nextFocus.setSelectionRange(addressDraft.start, addressDraft.end);
  }
  function navigate(address) {
    const result = navigateBrowser(session, address);
    if (result.destination.kind === 'invalid') { announce?.('Use an INTA page, an http or https website address, or describe a computer problem.'); return; }
    session = result.session; renderBrowser({ focus: 'page' });
  }
  function handleClick(event) {
    const target = event.target.closest('button'); if (!target || !root.contains(target)) return;
    if (target.dataset.envWallpaper === 'clear') {
      void wallpaper.clearImage().then(saved => {
        if (disposed) return;
        wallpaperStatus = saved ? 'Imported wallpaper removed.' : 'Wallpaper cleared for this visit. This browser could not clear its saved copy.';
        renderSettings();
      });
      return;
    }
    if (target.dataset.envPreset) {
      const presets = { auto: { os: 'auto', browser: 'auto', device: 'auto' }, xp: { os: 'windows-xp', browser: 'ie', device: 'desktop' }, modern: { os: 'windows-11', browser: 'edge', device: 'laptop' }, mac: { os: 'macos', browser: 'safari', device: 'laptop' } };
      setEnvironment(presets[target.dataset.envPreset] || {}); announce?.('Your computer appearance changed. Open apps and saved work are still here.');
    }
    if (target.dataset.vbPage) navigate(`inta://${target.dataset.vbPage}`);
    if (target.dataset.vbAddress) navigate(target.dataset.vbAddress);
    if (target.dataset.vbTab) { const chosen = Number(target.dataset.vbTab); if (session.tabs.some(tab => tab.id === chosen)) { session = { ...session, active: chosen }; renderBrowser({ focus: 'tab' }); } }
    if (target.dataset.vbClose) { session = closeBrowserTab(session, Number(target.dataset.vbClose)); renderBrowser({ focus: 'tab' }); }
    if (target.dataset.vbHelp) onHelp?.({ topic: 'general', message: target.dataset.vbHelp, ...(target.dataset.vbGuideBrowser === 'detected' ? { browser: detected.browser } : {}) });
    if (target.dataset.vbRequest) onRequest?.({ topic: 'general', message: target.dataset.vbRequest });
    switch (target.dataset.vbAction) {
      case 'back': session = browserHistoryStep(session, -1); renderBrowser({ focus: 'page' }); break;
      case 'forward': session = browserHistoryStep(session, 1); renderBrowser({ focus: 'page' }); break;
      case 'reload': renderBrowser(); announce?.('Local page refreshed.'); break;
      case 'new-tab': session = addBrowserTab(session); renderBrowser({ focus: 'address' }); break;
      case 'bookmark': {
        const tab = activeBrowserTab(session), address = tab.history[tab.index];
        bookmarks = normalizeBookmarks(bookmarks.includes(address) ? bookmarks.filter(value => value !== address) : [...bookmarks, address]);
        saveBookmarks(); renderBrowser(); break;
      }
      case 'download-checklist': {
        const name = 'inta-support-checklist.txt';
        download?.('INTA computer support checklist\n\n1. Write down the device or printer make and exact model.\n2. Note the error message and when the problem started.\n3. List the steps you have already tried.\n4. Keep passwords and one-time sign-in codes private.\n5. Tell INTA how you prefer to be contacted.\n\nCreate your request on the INTA website, or use its call and email links.\n', 'text/plain;charset=utf-8', name);
        downloads = [name, ...downloads].slice(0, 8); renderBrowser(); announce?.('Support checklist download requested.'); break;
      }
      case 'clear-history': session = { ...session, visits: [], tabs: session.tabs.map(tab => ({ ...tab, history: [tab.history[tab.index]], index: 0 })) }; renderBrowser(); announce?.('This little browser’s visit history was cleared.'); break;
      case 'games': case 'discover': onAction?.(target.dataset.vbAction); break;
    }
  }
  function handleChange(event) {
    const target = event.target;
    if (target.dataset.envWallpaper === 'mode') { wallpaper.setMode(target.value); return; }
    if (target.dataset.envWallpaper === 'file') {
      const file = target.files?.[0];
      if (!file) return;
      wallpaperStatus = 'Checking the selected wallpaper…';
      const status = settingsElement?.querySelector('.ws-wallpaper-status');
      if (status) status.textContent = wallpaperStatus;
      void wallpaper.importImage(file).then(saved => {
        wallpaperStatus = saved ? 'Wallpaper imported and saved in this browser.' : 'Wallpaper imported for this visit.';
        if (!disposed) renderSettings();
      }).catch(error => {
        wallpaperStatus = error.message;
        if (!disposed) renderSettings();
      });
      return;
    }
    if (target.dataset.envSetting) { setEnvironment({ [target.dataset.envSetting]: target.value }); return; }
    if (target.dataset.vbSetting === 'notifications') { allowDemoNotifications = target.value === 'allow'; renderBrowser(); announce?.(allowDemoNotifications ? 'The example notification is allowed.' : 'Example notification blocked. For your real browser, choose Show me the real steps.'); }
  }
  function handleSubmit(event) {
    const form = event.target;
    if (form.dataset.vbForm === 'address') { event.preventDefault(); navigate(form.elements.address.value); }
    if (form.dataset.envForm === 'region') {
      event.preventDefault();
      const zone = String(form.elements.timeZone.value).trim();
      try { new Intl.DateTimeFormat('en', { timeZone: zone }); }
      catch { form.querySelector('.ws-region-feedback').textContent = 'Choose a valid time zone, such as America/Denver.'; return; }
      setEnvironment({ region: form.elements.region.value, timeZone: zone, regionMode: 'manual' });
      announce?.('Your place label and clock were updated.');
    }
  }
  function handleKey(event) {
    if (!browserElement?.contains(event.target)) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') { event.preventDefault(); const input = browserElement.querySelector('[name=address]'); input?.focus(); input?.select(); }
    if (event.target.getAttribute('role') === 'tab' && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); const index = session.tabs.findIndex(tab => tab.id === session.active);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? session.tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + session.tabs.length) % session.tabs.length;
      session = { ...session, active: session.tabs[next].id }; renderBrowser({ focus: 'tab' });
    }
  }
  const visibility = () => updateClock();
  root.addEventListener('click', handleClick); root.addEventListener('change', handleChange); root.addEventListener('submit', handleSubmit); root.addEventListener('keydown', handleKey);
  doc.addEventListener('visibilitychange', visibility);
  apply();
  // Brave intentionally resembles Chrome in its UA. This optional, documented
  // self-identification is one shot, local, and never used for authorization.
  try { if (win.navigator.brave?.isBrave) Promise.resolve(win.navigator.brave.isBrave()).then(value => { if (value && !disposed) { detected = { ...detected, browser: 'brave' }; apply(); } }).catch(() => {}); } catch {}
  return {
    mountApp(name, element) { if (name === 'browser') { browserElement = element; renderBrowser(); const title = element.closest('.ws-window')?.querySelector('.ws-window-title span'); if (title) title.textContent = resolved.browserLabel; } if (name === 'environment') { settingsElement = element; renderSettings(); } },
    setEnvironment, getEnvironment: () => ({ settings: { ...preferences }, detected: { ...detected }, environment: { ...resolved } }),
    pause() { paused = true; wallpaper.pause(); if (clockTimer !== null) win.clearTimeout(clockTimer); clockTimer = null; },
    resume() { if (disposed) return; paused = false; wallpaper.resume(); updateClock(); },
    clearSaved() { try { win.localStorage.removeItem(STORAGE); win.localStorage.removeItem(BOOKMARK_STORAGE); } catch {} },
    destroy() { disposed = true; wallpaper.destroy(); if (clockTimer !== null) win.clearTimeout(clockTimer); root.removeEventListener('click', handleClick); root.removeEventListener('change', handleChange); root.removeEventListener('submit', handleSubmit); root.removeEventListener('keydown', handleKey); doc.removeEventListener('visibilitychange', visibility); bar.remove(); clock.remove(); menu.remove(); startMark.remove(); },
  };
}
