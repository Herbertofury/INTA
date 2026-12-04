import {SCREEN_SAVERS, createScreensaverRenderer} from './classic-screensavers.mjs';
import {FILMS, filmSource} from './time-capsule-films.mjs';

const STORE = 'inta.customer.time-capsule.v1';
const MODES = ['legacy', 'screensavers', 'videos', 'mixed', 'playlist', 'off'];
const DELAYS = [30000, 45000, 60000, 90000, 120000, 300000];
const EVENT = 'inta-time-capsule-preferences';
const players = new WeakMap();
const idleSequence = new WeakMap();

export const TIME_CAPSULE_COLLECTIONS = Object.freeze([
  {id: 'minds-eye', title: "The Mind's Eye"},
  {id: 'animusic-hd', title: 'Animusic HD'},
  {id: 'dk-eyewitness', title: 'DK Eyewitness'},
  {id: 'classic', title: 'Classic Screensavers'},
]);

// Add video entries only after the master and a seekable browser rendition
// have been verified. Browser renditions are requested only on playback.
export const TIME_CAPSULE_CATALOG = Object.freeze([
  ...FILMS,
  ...SCREEN_SAVERS.map(({id, name}) => Object.freeze({id, title: name, collection: 'classic', kind: 'screensaver'})),
]);

const itemById = new Map(TIME_CAPSULE_CATALOG.map(item => [item.id, item]));
const videoItems = TIME_CAPSULE_CATALOG.filter(item => item.kind === 'video');
const make = (doc, tag, text) => {
  const node = doc.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};

export function normalizeCapsulePreferences(input) {
  return {
    mode: MODES.includes(input?.mode) ? input.mode : 'legacy',
    delay: DELAYS.includes(input?.delay) ? input.delay : null,
    selected: itemById.get(input?.selected)?.kind === 'screensaver' ? input.selected : null,
    playlist: [...new Set(Array.isArray(input?.playlist) ? input.playlist.filter(id => itemById.has(id)) : [])],
    crt: input?.crt === true,
  };
}

export function pickIdleItems(preferences, legacySaver, catalog = TIME_CAPSULE_CATALOG) {
  const {mode, selected, playlist} = preferences;
  if (mode === 'off') return [];
  if (mode === 'legacy') return catalog.filter(item => item.id === (selected || legacySaver));
  if (mode === 'screensavers') return catalog.filter(item => item.kind === 'screensaver');
  if (mode === 'videos') return catalog.filter(item => item.kind === 'video');
  if (mode === 'playlist') return playlist.map(id => catalog.find(item => item.id === id)).filter(Boolean);
  return catalog;
}

export function shuffleCapsule(items, lastId, random = Math.random) {
  const bag = [...items];
  for (let index = bag.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [bag[index], bag[swap]] = [bag[swap], bag[index]];
  }
  if (bag.length > 1 && bag[0].id === lastId) [bag[0], bag[1]] = [bag[1], bag[0]];
  return bag;
}

function readPreferences(win) {
  try { return normalizeCapsulePreferences(JSON.parse(win.localStorage.getItem(STORE))); }
  catch { return normalizeCapsulePreferences(); }
}

function loadStyles(doc) {
  if (doc.querySelector('link[data-time-capsule]')) return;
  const link = make(doc, 'link');
  link.rel = 'stylesheet';
  link.href = new URL('./time-capsule.css', import.meta.url).href;
  link.dataset.timeCapsule = '';
  doc.head.append(link);
}

function menuButton(doc, label, action) {
  const button = make(doc, 'button', label);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

export function mountTimeCapsuleLibrary(host, play, {folder = false} = {}) {
  const doc = host.ownerDocument;
  loadStyles(doc);
  if (!folder) {
    host.classList.add('time-capsule-picker');
    const select = make(doc, 'select');
    select.setAttribute('aria-label', 'Time Capsule');
    const prompt = new doc.defaultView.Option('Time Capsule', '', true, true);
    prompt.disabled = true;
    select.append(prompt);
    for (const collection of TIME_CAPSULE_COLLECTIONS) {
      const items = TIME_CAPSULE_CATALOG.filter(item => item.collection === collection.id);
      if (!items.length) continue;
      const group = make(doc, 'optgroup');
      group.label = collection.title;
      for (const item of items) group.append(new doc.defaultView.Option(item.title, item.id));
      select.append(group);
    }
    select.addEventListener('change', () => {
      const item = itemById.get(select.value);
      if (item) play(item.id, TIME_CAPSULE_CATALOG.filter(entry => entry.collection === item.collection).map(entry => entry.id));
      select.value = '';
    });
    host.replaceChildren(select);
    return;
  }
  const sections = TIME_CAPSULE_COLLECTIONS.map(collection => {
    const group = make(doc, 'details');
    const items = TIME_CAPSULE_CATALOG.filter(item => item.collection === collection.id);
    group.open = collection.id === 'classic';
    group.append(make(doc, 'summary', collection.title));
    if (!items.length) {
      group.append(make(doc, 'p', 'Original media is awaiting verification.'));
      return group;
    }
    const list = make(doc, 'ul');
    for (const item of items) {
      const entry = make(doc, 'li');
      const button = menuButton(doc, item.title, () => play(item.id, ids));
      if (item.poster) {
        const image = make(doc, 'img');
        image.alt = '';
        image.loading = 'lazy';
        image.src = item.poster;
        image.width = 64;
        button.prepend(image);
      }
      entry.append(button);
      list.append(entry);
    }
    const ids = items.map(item => item.id);
    const actions = make(doc, 'div');
    actions.className = 'time-capsule-group-actions';
    actions.append(
      menuButton(doc, 'Play all', () => play(ids[0], ids)),
      menuButton(doc, 'Shuffle', () => {
        const shuffled = shuffleCapsule(items).map(item => item.id);
        play(shuffled[0], shuffled);
      }),
    );
    group.append(actions, list);
    return group;
  });
  host.classList.add('time-capsule-folder');
  const filter = make(doc, 'input');
  filter.type = 'search';
  filter.placeholder = 'Find a title';
  filter.setAttribute('aria-label', 'Find a Time Capsule title');
  const empty = make(doc, 'p', 'No matching titles.');
  empty.hidden = true;
  const openBeforeSearch = new Set();
  let searching = false;
  filter.addEventListener('input', () => {
    const query = filter.value.trim().toLowerCase();
    if (query && !searching) {
      openBeforeSearch.clear();
      sections.filter(section => section.open).forEach(section => openBeforeSearch.add(section));
    }
    for (const section of sections) {
      const collectionMatches = section.querySelector('summary').textContent.toLowerCase().includes(query);
      const entries = [...section.querySelectorAll('li')];
      for (const entry of entries) entry.hidden = !collectionMatches && !entry.textContent.toLowerCase().includes(query);
      section.hidden = Boolean(query) && !entries.some(entry => !entry.hidden);
      section.open = query ? !section.hidden : openBeforeSearch.has(section);
      const actions = section.querySelector('.time-capsule-group-actions');
      if (actions) actions.hidden = Boolean(query) && !collectionMatches;
    }
    searching = Boolean(query);
    empty.hidden = sections.some(section => !section.hidden);
  });
  host.replaceChildren(filter, ...sections, empty);
}

export function mountTimeCapsuleSettings(host) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  loadStyles(doc);
  const group = make(doc, 'fieldset');
  group.className = 'time-capsule-settings';
  group.append(make(doc, 'legend', 'Time Capsule'));
  const row = (labelText, control) => {
    const label = make(doc, 'label', labelText);
    label.append(control);
    group.append(label);
  };
  const select = options => {
    const control = make(doc, 'select');
    for (const [value, label] of options) control.append(new win.Option(label, value));
    return control;
  };
  const modes = [['legacy', 'One screensaver'], ['screensavers', 'Shuffle screensavers']];
  if (videoItems.length) modes.push(['videos', 'Shuffle original videos'], ['mixed', 'Shuffle videos and screensavers']);
  modes.push(['playlist', 'Custom playlist'], ['off', 'Disabled']);
  const mode = select(modes);
  const delay = select([['', 'Monitor default'], ...DELAYS.map(ms => [ms, `${ms / 1000} seconds`])]);
  const selected = select([['', 'Monitor default'], ...SCREEN_SAVERS.map(item => [item.id, item.name])]);
  const crt = make(doc, 'input');
  crt.type = 'checkbox';
  row('Idle playback', mode);
  row('Inactivity timer', delay);
  row('Screensaver', selected);
  row('CRT scanlines', crt);
  const playlist = make(doc, 'fieldset');
  playlist.append(make(doc, 'legend', 'Playlist titles'));
  let committedPreferences = readPreferences(win);
  let playlistOrder = committedPreferences.playlist;
  const choices = TIME_CAPSULE_CATALOG.map(item => {
    const choice = make(doc, 'input');
    const label = make(doc, 'label', item.title);
    choice.type = 'checkbox';
    choice.value = item.id;
    label.prepend(choice);
    playlist.append(label);
    return choice;
  });
  group.append(playlist);
  const note = make(doc, 'p', 'Playback preferences are saved in this browser.');
  note.setAttribute('role', 'status');
  group.append(note);
  function sync(preferences) {
    mode.value = preferences.mode;
    delay.value = preferences.delay || '';
    selected.value = preferences.selected || '';
    crt.checked = preferences.crt;
    playlist.hidden = preferences.mode !== 'playlist';
    playlistOrder = preferences.playlist;
    for (const choice of choices) choice.checked = preferences.playlist.includes(choice.value);
  }
  function currentPreferences() {
    const checked = choices.filter(choice => choice.checked).map(choice => choice.value);
    return normalizeCapsulePreferences({
      mode: mode.value,
      delay: Number(delay.value),
      selected: selected.value,
      crt: crt.checked,
      playlist: [...playlistOrder.filter(id => checked.includes(id)), ...checked],
    });
  }
  function save() {
    const preferences = currentPreferences();
    committedPreferences = preferences;
    try {
      win.localStorage.setItem(STORE, JSON.stringify(preferences));
      note.textContent = 'Playback preferences are saved in this browser.';
    } catch { note.textContent = 'Playback preferences apply for this visit.'; }
    win.dispatchEvent(new win.CustomEvent(EVENT, {detail: preferences}));
  }
  sync(committedPreferences);
  const form = host.closest('form');
  group.addEventListener('change', () => {
    sync(currentPreferences());
    if (!form) save();
  });
  form?.addEventListener('submit', save);
  form?.querySelector('#settings-reset')?.addEventListener('click', () => sync(normalizeCapsulePreferences()));
  host.closest('dialog')?.addEventListener('close', () => sync(committedPreferences));
  host.replaceChildren(group);
}

/** One playback lifecycle for either physical monitor. */
export function mountTimeCapsule(surface, {
  overlay, canvas, label, settings = {}, legacySaver = 'pipes', legacyDelay = 45000,
  shouldSuspendIdle = () => false, onPlayback = () => {}, onError = () => {}, home = false, controlsHost = null,
} = {}) {
  const doc = surface.ownerDocument;
  const win = doc.defaultView;
  const wakeTarget = home ? surface.closest(".monitor-screen")?.closest("button") ?? surface : surface;
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const controller = new win.AbortController();
  const {signal} = controller;
  let preferences = readPreferences(win);
  let visible = true;
  let paused = false;
  let disposed = false;
  let active = null;
  let idleTimer = null;
  let advanceTimer = null;
  let frame = null;
  let painter = null;
  let lastFrame = 0;
  let video = null;
  let videoResume = false;
  let lastActivity = 0;
  let focusBefore = null;
  let guardClick = false;
  let guardTimer = null;
  let manualQueue = TIME_CAPSULE_CATALOG;
  let attempt = 0;
  let controls = null;

  function prepareOverlay() {
    if (overlay) return;
    overlay = make(doc, 'span');
    overlay.className = 'time-capsule-home-stage';
    overlay.hidden = true;
    canvas = make(doc, 'canvas');
    canvas.className = 'ws-home-saver-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    overlay.append(canvas);
    surface.append(overlay);
  }
  loadStyles(doc);

  const noMotion = () => reduced?.matches || settings.motion === 'off' || settings.motion === false;
  const available = () => !disposed && !paused && visible && !doc.hidden;
  const workflowBusy = () => shouldSuspendIdle() || Boolean(doc.querySelector('dialog[open]')) ||
    Boolean(doc.activeElement?.matches('input,select,textarea,[contenteditable=true]'));
  const canIdle = () => available() && !noMotion() && settings.screensavers !== false &&
    Boolean(preferences.delay ?? legacyDelay);
  const idleItems = () => pickIdleItems(preferences, legacySaver);
  const classic = () => itemById.get(preferences.selected || legacySaver) || itemById.get('pipes');

  function cancelIdle() {
    if (idleTimer !== null) win.clearTimeout(idleTimer);
    idleTimer = null;
  }
  function schedule() {
    cancelIdle();
    if (!active && canIdle() && idleItems().length) {
      idleTimer = win.setTimeout(() => {
        idleTimer = null;
        if (!workflowBusy()) nextIdle();
        else schedule();
      }, preferences.delay ?? legacyDelay);
    }
  }
  function clearMedia() {
    ++attempt;
    if (advanceTimer !== null) win.clearTimeout(advanceTimer);
    advanceTimer = null;
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    if (canvas) sizeObserver?.unobserve(canvas);
    painter?.destroy();
    painter = null;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
      video = null;
    }
    videoResume = false;
    if (canvas) canvas.hidden = true;
  }
  function stop({focus = false} = {}) {
    if (!active) return;
    active = null;
    clearMedia();
    overlay.hidden = true;
    if (!home) surface.classList.remove('time-capsule-covered');
    if (doc.fullscreenElement === overlay) void doc.exitFullscreen().catch(() => {});
    overlay.classList.remove('time-capsule-expanded');
    controls?.remove();
    controls = null;
    if (players.get(doc) === api) players.delete(doc);
    onPlayback(false);
    if (focus && (!home || controlsHost)) {
      const target = focusBefore?.isConnected && !focusBefore.closest('[hidden]') ? focusBefore : surface;
      target.focus({preventScroll: true});
    }
    focusBefore = null;
    schedule();
  }

  function paint(time = 0) {
    frame = null;
    if (!active || !available()) return;
    if (active.item.id === 'dvd-video' || !time || time - lastFrame >= 33) {
      painter?.draw(time && lastFrame ? Math.max(0, time - lastFrame) : 0);
      lastFrame = time;
    }
    if (!noMotion()) frame = win.requestAnimationFrame(paint);
  }

  function resize() {
    if (active?.item.kind !== 'screensaver' || !available()) return;
    if (active.item.id === 'dvd-video') {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      const scale = Math.min(1, 1600 / Math.max(1, width, height));
      canvas.width = Math.max(2, Math.round(width * scale));
      canvas.height = Math.max(2, Math.round(height * scale));
      if (painter) painter.resize();
      else painter = createScreensaverRenderer(canvas, active.item.id);
      if (frame !== null) win.cancelAnimationFrame(frame);
      lastFrame = 0;
      paint();
      return;
    }
    const rect = surface.getBoundingClientRect();
    canvas.width = home ? Math.max(120, Math.round(rect.width)) : Math.max(320, Math.min(1200, Math.round(rect.width)));
    canvas.height = home ? Math.max(80, Math.round(rect.height)) : Math.max(220, Math.min(900, Math.round(rect.height)));
    painter?.destroy();
    painter = createScreensaverRenderer(canvas, active.item.id);
    if (frame !== null) win.cancelAnimationFrame(frame);
    lastFrame = 0;
    if (noMotion()) for (let i = 0; i < 39; i++) painter.draw();
    paint();
  }
  function advance() {
    if (active?.manual) move(1);
    else if (!workflowBusy() && canIdle()) nextIdle();
    else stop();
  }
  function recover(errorAttempt) {
    if (errorAttempt !== attempt || !active) return;
    if (active.manual) {
      onError('This video could not play. Your monitor session is ready.');
      stop({focus: true});
    } else {
      start(classic());
    }
  }

  function placeControls() {
    if (!controls || !controlsHost) return;
    const expanded = doc.fullscreenElement === overlay || overlay.classList.contains('time-capsule-expanded');
    const host = expanded ? overlay : controlsHost;
    if (controls.parentNode !== host) host.append(controls);
  }
  function toggleFullscreen() {
    if (overlay.classList.contains('time-capsule-expanded')) {
      overlay.classList.remove('time-capsule-expanded');
    } else if (doc.fullscreenElement === overlay) {
      void doc.exitFullscreen().catch(() => {});
    } else if (overlay.requestFullscreen && !doc.fullscreenElement) {
      overlay.requestFullscreen().catch(() => {
        overlay.classList.add('time-capsule-expanded');
        placeControls();
      });
    } else if (!doc.fullscreenElement) {
      overlay.classList.add('time-capsule-expanded');
    }
    placeControls();
  }
  function renderControls(item) {
    controls?.remove();
    controls = make(doc, 'div');
    controls.className = 'time-capsule-controls';
    controls.addEventListener('click', event => event.stopPropagation());
    const title = make(doc, 'strong', item.title);
    const actions = make(doc, 'div');
    actions.append(
      menuButton(doc, 'Previous', () => move(-1)),
      menuButton(doc, 'Next', () => move(1)),
      menuButton(doc, 'Replay', () => start(item, true)),
      menuButton(doc, 'Shuffle', () => {
        manualQueue = shuffleCapsule(manualQueue, item.id);
        start(manualQueue[0], true);
      }),
      menuButton(doc, 'Fullscreen', toggleFullscreen),
      menuButton(doc, 'Stop', () => stop({focus: true})),
    );
    if (item.kind === 'video') {
      const sound = menuButton(doc, 'Unmute', () => {
        if (video) video.muted = !video.muted;
      });
      sound.dataset.capsuleSound = '';
      actions.insertBefore(sound, actions.lastElementChild);
    }
    controls.append(title, actions);
    if (item.credits) controls.append(make(doc, 'small', item.credits));
    (controlsHost || overlay).append(controls);
    placeControls();
    if (!controls.contains(doc.activeElement)) actions.lastElementChild.focus({preventScroll: true});
  }

  function start(item, manual = false, explicitPreview = false) {
    if (!item || !available()) return;
    if (!manual && !explicitPreview && (!canIdle() || workflowBusy())) return;
    cancelIdle();
    if (!active) {
      const other = players.get(doc);
      other?.stop();
      players.set(doc, api);
      focusBefore = doc.activeElement;
      onPlayback(true);
    }
    clearMedia();
    prepareOverlay();
    active = {item, manual};
    overlay.dataset.capsuleState = manual ? 'manual' : 'idle';
    overlay.classList.toggle('time-capsule-crt', preferences.crt);
    if (!home) surface.classList.toggle('time-capsule-covered', manual);
    overlay.hidden = false;
    if (!home) {
      overlay.setAttribute('role', manual ? 'region' : 'button');
      overlay.setAttribute('aria-label', manual ? 'Time Capsule playback' : 'Screensaver. Click or press a key to return to your desktop.');
    }
    if (label) {
      label.hidden = manual;
      label.textContent = `${item.title}${noMotion() ? ' · still preview' : ''} · click or press a key to return`;
    }
    if (manual) renderControls(item);
    else { controls?.remove(); controls = null; }
    if (item.kind === 'screensaver') {
      canvas.hidden = false;
      if (item.id === 'dvd-video') sizeObserver?.observe(canvas);
      try { resize(); }
      catch { stop(); onError('Your browser could not draw the screensaver.'); return; }
      if (!manual && !explicitPreview && preferences.mode !== 'legacy') {
        advanceTimer = win.setTimeout(advance, 45000);
      }
    } else {
      const errorAttempt = attempt;
      video = make(doc, 'video');
      video.playsInline = true;
      video.preload = 'metadata';
      video.controls = manual;
      video.muted = true;
      const sound = controls?.querySelector('[data-capsule-sound]');
      if (sound) video.addEventListener('volumechange', () => {
        sound.textContent = video.muted ? 'Unmute' : 'Mute';
      });
      if (item.poster) video.poster = item.poster;
      video.setAttribute('aria-label', item.title);
      video.addEventListener('error', () => recover(errorAttempt), {once: true});
      video.addEventListener('ended', advance, {once: true});
      for (const caption of item.captions ?? []) {
        const track = make(doc, 'track');
        Object.assign(track, {kind: 'captions', src: caption.src, srclang: caption.language, label: caption.label});
        video.append(track);
      }
      overlay.prepend(video);
      video.src = filmSource(item, win.location.hostname);
      video.play().catch(error => {
        if (!manual || error.name !== 'NotAllowedError') recover(errorAttempt);
      });
    }
    if (!manual && explicitPreview && !home) overlay.focus({preventScroll: true});
  }
  function nextIdle() {
    const items = idleItems();
    const key = preferences.mode + ':' + items.map(item => item.id).join(',');
    let sequence = idleSequence.get(doc);
    if (sequence?.key !== key) {
      sequence = {key, bag: [], lastId: sequence?.lastId};
      idleSequence.set(doc, sequence);
    }
    if (!sequence.bag.length) sequence.bag = preferences.mode === 'playlist' ? [...items] : shuffleCapsule(items, sequence.lastId);
    const next = sequence.bag.shift();
    if (!next) { stop(); return; }
    sequence.lastId = next.id;
    start(next);
  }
  function play(id, queue = null) {
    const item = itemById.get(id);
    if (!item) return;
    const selectedItems = Array.isArray(queue) ? [...new Set(queue)].map(value => itemById.get(value)).filter(Boolean) : [];
    manualQueue = selectedItems.includes(item) ? selectedItems : TIME_CAPSULE_CATALOG;
    start(item, true);
  }
  function move(by) {
    if (!active?.manual || !manualQueue.length) return;
    const index = manualQueue.indexOf(active.item);
    start(manualQueue[(index + by + manualQueue.length) % manualQueue.length], true);
  }

  function handleVisibility() {
    if (!available()) {
      cancelIdle();
      if (active?.manual) {
        if (frame !== null) win.cancelAnimationFrame(frame);
        frame = null;
        if (video && !video.paused) {
          videoResume = true;
          video.pause();
        }
      } else stop();
    } else if (active?.manual) {
      if (painter && frame === null) {
        if (active.item.id === 'dvd-video') resize();
        else paint();
      }
      if (video && videoResume) {
        videoResume = false;
        video.play().catch(() => {});
      }
    } else schedule();
  }
  function setSettings(value = {}, motionChanged = false) {
    const priorMotion = noMotion();
    settings = {...settings, ...value};
    if (!active?.manual && (!canIdle() || workflowBusy())) stop();
    if (active?.manual && painter && (motionChanged || noMotion() !== priorMotion)) {
      try { resize(); } catch { stop(); }
    }
    schedule();
  }
  function applyPreferences(value) {
    preferences = value;
    if (active?.manual) overlay.classList.toggle('time-capsule-crt', preferences.crt);
    else stop();
    schedule();
  }

  function interact(event) {
    if (guardClick && event.type === 'click' && wakeTarget.contains(event.target)) {
      guardClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const withinMonitor = wakeTarget.contains(event.target);
    if (active?.manual) {
      if ((withinMonitor || controlsHost?.contains(event.target)) && event.type === 'keydown' && event.key === 'Escape') {
        if (overlay.classList.contains('time-capsule-expanded')) {
          overlay.classList.remove('time-capsule-expanded');
          placeControls();
        } else if (doc.fullscreenElement !== overlay) stop({focus: true});
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    if (active && (home || withinMonitor) && (event.type !== 'pointermove' || home)) {
      if (event.type === 'keydown' && ['Alt', 'Control', 'Shift', 'Meta'].includes(event.key)) return;
      const swallow = withinMonitor && event.type !== 'pointermove';
      if (swallow) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.type === 'pointerdown') {
          guardClick = true;
          if (guardTimer !== null) win.clearTimeout(guardTimer);
          guardTimer = win.setTimeout(() => { guardClick = false; guardTimer = null; }, 650);
        }
      }
      stop({focus: swallow});
      return;
    }
    if (!active && canIdle() && Date.now() - lastActivity > 1000) {
      lastActivity = Date.now();
      schedule();
    }
  }

  const observer = win.IntersectionObserver ? new win.IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    handleVisibility();
  }) : null;
  observer?.observe(surface);
  const sizeObserver = win.ResizeObserver ? new win.ResizeObserver(() => {
    if (active?.item.kind !== 'screensaver' || (home && active.item.id !== 'dvd-video')) return;
    try { resize(); } catch { stop(); }
  }) : null;
  sizeObserver?.observe(surface);
  for (const type of ['pointerdown', 'pointermove', 'click', 'keydown']) {
    doc.addEventListener(type, interact, {capture: true, signal});
  }
  doc.addEventListener('fullscreenchange', placeControls, {signal});
  doc.addEventListener('visibilitychange', handleVisibility, {signal});
  reduced?.addEventListener('change', () => setSettings({}, true), {signal});
  win.addEventListener(EVENT, event => applyPreferences(event.detail), {signal});
  win.addEventListener('storage', event => {
    if (event.key === STORE || event.key === null) applyPreferences(readPreferences(win));
  }, {signal});

  const api = {
    play, stop, setSettings,
    noteActivity() {
      if (active || !canIdle() || Date.now() - lastActivity < 1000) return;
      lastActivity = Date.now();
      schedule();
    },
    preview: id => start(itemById.get(id) || classic(), false, true),
    pause() { paused = true; handleVisibility(); },
    resume() { paused = false; handleVisibility(); },
    setLegacy(nextSaver, nextDelay) {
      legacySaver = nextSaver;
      legacyDelay = nextDelay;
        if (!active?.manual) stop();
      schedule();
    },
    getState: () => ({
      selected: preferences.selected || legacySaver, idleDelay: preferences.delay ?? legacyDelay,
      active: Boolean(active), mode: active?.manual ? 'manual' : active ? 'idle' : null,
      item: active?.item.id || null, animating: frame !== null || Boolean(video && !video.paused),
      paused, visible,
    }),
    destroy() {
      if (disposed) return;
      disposed = true;
      stop();
      cancelIdle();
      if (guardTimer !== null) win.clearTimeout(guardTimer);
      controller.abort();
      observer?.disconnect();
      sizeObserver?.disconnect();
      if (home && overlay !== canvas) overlay?.remove();
    },
  };
  schedule();
  return api;
}

export function mountScreenSaverPreview(container, {settings, delay, saver, shouldSuspendIdle, controlsHost} = {}) {
  if (!container?.ownerDocument) throw new TypeError('A screen container is required.');
  const inlineCanvas = container.tagName.toLowerCase() === 'canvas';
  if (inlineCanvas) {
    const surface = container.parentElement;
    if (!surface) throw new TypeError('The canvas must be within a monitor.');
    container.classList.add('time-capsule-home-stage', 'ws-home-saver-canvas');
    container.hidden = true;
    return mountTimeCapsule(surface, {overlay: container, canvas: container, settings,
      legacyDelay: delay, legacySaver: saver, shouldSuspendIdle, controlsHost, home: true});
  }
  container.classList.add('time-capsule-home-surface');
  return mountTimeCapsule(container, {settings, legacyDelay: delay, legacySaver: saver,
    shouldSuspendIdle, controlsHost, home: true});
}
