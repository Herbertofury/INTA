/* Shared by the technician Hub and customer site. */
(() => {
  'use strict';
  const categories = {
    advisory: 'Official advisories', vendor: 'Product updates', reporting: 'Independent reporting',
    status: 'Service health', community: 'Community', compliance: 'Standards & compliance'
  };
  const layouts = { magazine: 'Magazine', grid: 'Grid', list: 'List' };
  const buckets = { latest: 'Latest', following: 'Following', saved: 'Saved' };
  const refreshInterval = 10 * 60 * 1000;
  const preferencesKey = 'inta:news-reader:v1';
  const followingKey = 'inta:news-follows:v1';
  const lastEditions = new Map();
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  const normalize = value => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Session settings still work. */ } };
  const idSet = source => new Set(Array.isArray(source) ? source.filter(id => typeof id === 'string') : []);
  const isSafeDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) && Number.isFinite(Date.parse(value));
  const displayDate = (value, withTime = false) => isSafeDate(value) ? new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
    ...(withTime ? { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } : {})
  }).format(new Date(value)) : 'Unknown';
  function https(value) {
    if (typeof value !== 'string' || !/^https:\/\//.test(value) || /[\\\s]/u.test(value)) return null;
    try { const url = new URL(value); return url.username || url.password ? null : url; } catch { return null; }
  }
  function external(url, label, className = '') {
    const parsed = https(url);
    return parsed ? `<a class="${className}" href="${escape(parsed.href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>` : escape(label);
  }
  const tabs = (values, action) => Object.entries(values).map(([key, label]) =>
    `<button type="button" data-nr-${action}="${key}" aria-pressed="false">${label}</button>`).join('');

  function mount(root, { catalog, digest, catalogUrl, digestUrl, bundledDigestUrl, customer = false } = {}) {
    const stored = read(preferencesKey, {});
    const prefs = { layout: Object.hasOwn(layouts, stored.layout) ? stored.layout : 'magazine', autoRefresh: stored.autoRefresh !== false,
      muted: idSet(stored.muted), saved: idSet(stored.saved), read: idSet(stored.read),
      watch: typeof stored.watch === 'string' ? stored.watch.slice(0, 200) : '' };
    const savedArticles = new Map((Array.isArray(stored.savedArticles) ? stored.savedArticles : [])
      .filter(item => item && prefs.saved.has(item.id) && https(item.url) && isSafeDate(item.date) && typeof item.title === 'string')
      .map(item => [item.id, item]));
    const following = () => idSet(read(followingKey, []));
    const save = () => write(preferencesKey, { layout: prefs.layout, autoRefresh: prefs.autoRefresh, muted: [...prefs.muted],
      read: [...prefs.read].slice(-2000), watch: prefs.watch,
      saved: [...prefs.saved], savedArticles: [...savedArticles.values()] });
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let request, timer, lastAttempt = -Infinity, lastError = false, bucket = 'latest', offset = 12;
    let index = new Map(), sources = new Map(), statuses = new Map(), catalogShown;
    const previous = lastEditions.get(String(digestUrl));
    if (previous && (!digest || Date.parse(previous.digest.generatedAt) >= Date.parse(digest.generatedAt))) {
      ({ catalog, digest, lastAttempt } = previous);
    }
    root.classList.add('news-reader');
    root.innerHTML = `<div class="nr-masthead"><div><span class="nr-eyebrow">INTA NEWS</span><h1>${customer ? 'The Tech Brief' : 'The News Desk'}</h1>
      <p>${customer ? 'Product updates, security alerts and technology reporting.' : 'Publisher advisories, release notes and independent reporting.'}</p></div>
      <div class="nr-edition"><time data-nr-edition></time><span data-nr-freshness role="status"></span></div></div>
      <div class="nr-toolbar"><div class="nr-segment" role="group" aria-label="Reading shelf">${tabs(buckets, 'bucket')}</div>
      <label class="nr-search"><span class="nr-sr">Search stories</span><input type="search" placeholder="Search stories" maxlength="160"></label>
      <button type="button" data-nr-refresh>Refresh</button></div>
      <div class="nr-filters"><label>Topic <select data-nr-topic><option value="">All topics</option>${Object.entries(categories).map(([id,label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
      <label><input type="checkbox" data-nr-media> With media</label><label><input type="checkbox" data-nr-unread> Unread</label>
      <label data-nr-matches hidden><input type="checkbox" data-nr-watched> My topics</label>
      <div class="nr-segment" role="group" aria-label="Story layout">${tabs(layouts, 'layout')}</div></div>
      <div class="nr-content"><section aria-label="Stories"><p class="nr-status" data-nr-count aria-live="polite"></p><div class="nr-stories" data-nr-stories></div>
      <button type="button" data-nr-more hidden>More stories</button></section>
      <aside class="nr-rail"><details ${customer ? '' : 'open'}><summary>Manage sources</summary>
      <label class="nr-watch">My topics<input data-nr-watch type="text" maxlength="200" placeholder="Windows, printers, Android" aria-describedby="nr-watch-help"></label>
      <small id="nr-watch-help">Separate topics with commas to highlight matching headlines on this device.</small>
      <label><span class="nr-sr">Search sources</span><input data-nr-source-query type="search" placeholder="Find a source" maxlength="160"></label>
      <div data-nr-sources></div></details><details><summary>About this edition</summary><p data-nr-health></p>
      <p>Preferences are stored on this device. Publisher media loads when you select it.</p>
      <label><input type="checkbox" data-nr-auto> Refresh while reading</label></details></aside></div>`;
    const get = selector => root.querySelector(selector);
    const query = get('.nr-search input'), topic = get('[data-nr-topic]'), mediaOnly = get('[data-nr-media]');
    const sourceQuery = get('[data-nr-source-query]'), storyList = get('[data-nr-stories]');
    const refreshButton = get('[data-nr-refresh]');
    const unread = get('[data-nr-unread]'), watched = get('[data-nr-watched]'), watch = get('[data-nr-watch]');
    watch.value = prefs.watch;
    let topics;
    function updateTopics() {
      topics = [...new Set(normalize(watch.value).split(',').map(term => term.trim()).filter(Boolean))];
      get('[data-nr-matches]').hidden = !topics.length;
      if (!topics.length) watched.checked = false;
    }
    updateTopics();
    const matchesWatch = item => topics.some(term => normalize(item.title).includes(term));
    const autoRefresh = get('[data-nr-auto]');
    autoRefresh.checked = prefs.autoRefresh;
    const channel = value => categories[value] || 'Technology';
    function stateLabel(sourceId, date = false) {
      const row = statuses.get(sourceId);
      if (row?.origin === 'editorial' || (sourceId === 'windows-health' && !row?.origin)) return 'Editorial selection';
      if (!row) return 'Directory';
      if (!date) return row.status === 'ok' ? 'Publisher feed' : 'Feed unavailable';
      const successful = row.lastSuccessfulCheckAt;
      return `${row.status === 'ok' ? 'Publisher feed' : 'Retained story'} · ${isSafeDate(successful) ? `checked ${displayDate(successful, true)}` : 'last successful check unknown'}`;
    }
    function syncIndexes() {
      sources = new Map((Array.isArray(catalog?.sources) ? catalog.sources : []).map(source => [source.id, source]));
      statuses = new Map((Array.isArray(digest?.sources) ? digest.sources : []).map(row => [row.id, row]));
      index = catalog && Array.isArray(digest?.items) ? new Map(digest.items.filter(item =>
        sources.has(item.sourceId) && https(item.url) && isSafeDate(item.date) && typeof item.title === 'string').map(item => [item.id, item])) : new Map();
    }
    function displayStatus() {
      const date = digest?.generatedAt;
      const edition = get('[data-nr-edition]');
      edition.textContent = isSafeDate(date) ? displayDate(date, true) : 'Edition unavailable';
      edition.dateTime = isSafeDate(date) ? date : '';
      const status = get('[data-nr-freshness]');
      const stale = isSafeDate(date) && Date.now() - Date.parse(date) > 72 * 60 * 60 * 1000;
      status.textContent = request ? 'Checking for a new edition…' : !navigator.onLine ? (digest ? 'Offline edition' : 'Offline · no edition') :
        lastError ? (digest ? 'Refresh unavailable · showing last edition' : 'News temporarily unavailable') : stale ? 'Older edition' : digest ? 'Published snapshot' : 'Loading edition…';
      status.dataset.stale = String(stale || lastError || !navigator.onLine);
      const rows = [...statuses.values()].filter(row => row.origin !== 'editorial' && row.id !== 'windows-health');
      const unavailable = rows.filter(row => row.status !== 'ok').map(row => sources.get(row.id)?.name).filter(Boolean);
      get('[data-nr-health]').textContent = `${rows.length - unavailable.length} of ${rows.length} publisher feeds available at the last refresh.` +
        (unavailable.length ? ` Unavailable: ${unavailable.join(', ')}.` : '');
    }
    function showSources() {
      const needle = normalize(sourceQuery.value.trim());
      const follows = following();
      const ranked = [...sources.values()].sort((a, b) => Number(statuses.has(b.id)) - Number(statuses.has(a.id)) || a.name.localeCompare(b.name));
      const matches = ranked.filter(source => normalize([source.name, channel(source.category), source.description].join(' ')).includes(needle));
      const limit = needle || catalogShown ? matches.length : 8;
      get('[data-nr-sources]').innerHTML = matches.slice(0, limit).map(source => `<article class="nr-source">
        ${external(source.url, source.name)}<small>${escape(channel(source.category))} · ${escape(stateLabel(source.id))}</small>
        <div><button type="button" data-nr-follow="${escape(source.id)}" aria-pressed="${follows.has(source.id)}">${follows.has(source.id) ? 'Following' : 'Follow'}</button>
        <button type="button" data-nr-mute="${escape(source.id)}" aria-pressed="${prefs.muted.has(source.id)}">${prefs.muted.has(source.id) ? 'Muted' : 'Mute'}</button>
        ${source.feed ? external(source.feed, 'RSS') : ''}</div></article>`).join('') || '<p>No sources match.</p>';
      if (limit < matches.length) get('[data-nr-sources]').insertAdjacentHTML('beforeend', '<button type="button" data-nr-all-sources>Show all sources</button>');
    }
    function storyCard(item) {
      const source = sources.get(item.sourceId);
      const date = displayDate(item.date);
      const media = (Array.isArray(item.media) ? item.media : []).slice(0, 3);
      return `<article class="nr-story" data-nr-story="${escape(item.id)}" data-topic="${escape(source.category)}"><div class="nr-story-main">
        <p class="nr-story-meta"><span>${escape(channel(source.category))}</span>${matchesWatch(item) ? '<strong>My topics</strong>' : ''}<time datetime="${escape(item.date)}">${escape(date)}</time></p>
        <h3>${external(item.url, item.title)}</h3><p class="nr-byline">${external(source.url, source.name)} <span>· ${escape(stateLabel(source.id, true))}</span></p></div>
        <div class="nr-story-actions"><button type="button" data-nr-save="${escape(item.id)}" aria-pressed="${prefs.saved.has(item.id)}" aria-label="Save ${escape(item.title)}">${prefs.saved.has(item.id) ? 'Saved' : 'Save'}</button>
        <button type="button" data-nr-read="${escape(item.id)}" aria-pressed="${prefs.read.has(item.id)}">${prefs.read.has(item.id) ? 'Read' : 'Mark read'}</button>
        ${media.map((entry, i) => `<div class="nr-media"><button type="button" data-nr-open-media="${i}">${{image:'Show image',audio:'Load audio',video:'Load video',embed:'Load video'}[entry.kind] || 'Open media'}</button></div>`).join('')}</div></article>`;
    }
    function showStories(reset = true) {
      if (reset) offset = 12;
      const words = normalize(query.value.trim()).split(/\s+/).filter(Boolean);
      const follows = following();
      const candidates = bucket === 'saved' ? new Map([...savedArticles, ...index]) : index;
      const all = [...candidates.values()].filter(item => {
        const source = sources.get(item.sourceId);
        return source && (bucket === 'saved' ? prefs.saved.has(item.id) : !prefs.muted.has(source.id) && (bucket !== 'following' || follows.has(source.id))) &&
          (!unread.checked || !prefs.read.has(item.id)) && (!watched.checked || matchesWatch(item)) &&
          (!topic.value || topic.value === source.category) && (!mediaOnly.checked || item.media?.length) &&
          (!words.length || words.every(word => normalize(`${item.title} ${source.name} ${channel(source.category)}`).includes(word)));
      }).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
      if (customer && bucket === 'latest' && !words.length && !topic.value && !mediaOnly.checked) {
        const feature = all.findIndex(item => sources.get(item.sourceId).category === 'vendor' &&
          Date.parse(item.date) >= Date.parse(all[0].date) - 2 * 86400000);
        if (feature > 0) all.unshift(all.splice(feature, 1)[0]);
      }
      const shown = all.slice(0, offset);
      root.querySelectorAll('[data-nr-layout]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.nrLayout === prefs.layout)));
      root.querySelectorAll('[data-nr-bucket]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.nrBucket === bucket)));
      storyList.dataset.layout = prefs.layout;
      storyList.innerHTML = shown.map(storyCard).join('') || (digest ? '<p class="nr-empty">' + (bucket === 'saved' ? 'Saved stories appear here.' : bucket === 'following' ? 'Follow publishers in Manage sources to build this shelf.' : 'No stories match these filters.') + '</p>' : '');
      const more = get('[data-nr-more]');
      more.hidden = shown.length >= all.length;
      get('[data-nr-count]').textContent = all.length ? `${shown.length} of ${all.length} ${all.length === 1 ? 'story' : 'stories'}` : '';
    }
    function showMedia(button) {
      const itemId = button.closest('[data-nr-story]').dataset.nrStory;
      const item = index.get(itemId) || savedArticles.get(itemId);
      const entry = item?.media[Number(button.dataset.nrOpenMedia)];
      const url = https(entry?.url);
      if (!url) return;
      const region = button.closest('.nr-media');
      let element;
      if (entry.kind === 'embed') {
        const hosts = ['youtu.be', 'youtube.com', 'www.youtube.com', 'www.youtube-nocookie.com'];
        const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) : url.pathname.startsWith('/embed/') ? url.pathname.split('/')[2] : url.searchParams.get('v');
        if (!hosts.includes(url.hostname) || !/^[A-Za-z0-9_-]{11}$/.test(id || '')) return;
        element = document.createElement('iframe');
        element.title = item.title;
        element.allowFullscreen = true;
        element.referrerPolicy = 'strict-origin-when-cross-origin';
        element.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
        element.src = `https://www.youtube-nocookie.com/embed/${id}`;
      } else if (['image', 'audio', 'video'].includes(entry.kind)) {
        element = document.createElement(entry.kind === 'image' ? 'img' : entry.kind);
        if (entry.kind === 'image') { element.alt = `Publisher image for ${item.title}`; element.referrerPolicy = 'no-referrer'; }
        else { element.controls = true; element.preload = 'none'; }
        element.src = url.href;
      } else return;
      element.addEventListener('error', () => element.remove(), { once: true });
      region.innerHTML = external(url.href, 'Open original media');
      region.prepend(element);
      region.querySelector('a').focus();
    }
    function visible() { return !document.hidden && root.isConnected && !root.closest('[hidden]'); }
    function schedule() {
      clearTimeout(timer);
      if (visible() && digestUrl && prefs.autoRefresh && navigator.onLine) timer = setTimeout(refresh, Math.max(0, refreshInterval - (performance.now() - lastAttempt)));
    }
    async function refresh(manual = false) {
      if (request || !visible() || !digestUrl) return;
      const localOnly = !navigator.onLine || (!manual && !prefs.autoRefresh);
      if (localOnly && (digest || !bundledDigestUrl)) { displayStatus(); return; }
      if (!manual && performance.now() - lastAttempt < refreshInterval) { schedule(); return; }
      if (!localOnly) lastAttempt = performance.now();
      const current = new AbortController();
      request = current;
      const timeout = setTimeout(() => current.abort('timeout'), 12000);
      refreshButton.disabled = true;
      displayStatus();
      const load = async url => {
        const response = await fetch(url, { cache: 'no-cache', credentials: 'same-origin', signal: current.signal });
        if (!response.ok) throw new Error('News snapshot unavailable');
        return response.json();
      };
      const valid = (value, registry) => value?.schemaVersion === 1 && isSafeDate(value.generatedAt) &&
        Array.isArray(value.items) && Array.isArray(value.sources) && registry?.schemaVersion === 1 && Array.isArray(registry.sources);
      const apply = (value, registry) => {
        if (current.signal.aborted || (digest && Date.parse(value.generatedAt) <= Date.parse(digest.generatedAt))) return;
        catalog = registry; digest = value; syncIndexes(); showSources(); showStories(false);
      };
      try {
        if (!digest && bundledDigestUrl) {
          const [bundle, registry] = await Promise.all([load(bundledDigestUrl), load(catalogUrl)]);
          if (valid(bundle, registry)) apply(bundle, registry);
        }
        if (localOnly || current.signal.aborted) return;
        const [next, nextCatalog] = await Promise.all([load(digestUrl), catalog ? catalog : load(catalogUrl)]);
        if (!valid(next, nextCatalog)) throw new Error('Unsupported news snapshot');
        apply(next, nextCatalog);
        if (digest) lastEditions.set(String(digestUrl), { catalog, digest, lastAttempt });
        lastError = false;
      } catch {
        if (!current.signal.aborted || current.signal.reason === 'timeout') lastError = true;
      } finally {
        clearTimeout(timeout);
        if (request === current) { request = null; refreshButton.disabled = false; displayStatus(); schedule(); }
      }
    }
    function pause() {
      clearTimeout(timer);
      if (request) {
        request.abort(); request = null; refreshButton.disabled = false;
        if (!digest) lastAttempt = -Infinity;
      }
    }
    const visibility = () => { if (visible()) { displayStatus(); refresh(); } else pause(); };
    document.addEventListener('visibilitychange', visibility, options);
    window.addEventListener('pagehide', pause, options);
    window.addEventListener('pageshow', visibility, options);
    window.addEventListener('online', () => { if (visible()) { displayStatus(); if (prefs.autoRefresh) refresh(true); } }, options);
    window.addEventListener('offline', () => { pause(); displayStatus(); }, options);
    for (const field of [query, topic, mediaOnly, unread, watched]) field.addEventListener('input', () => showStories(), options);
    watch.addEventListener('input', () => { updateTopics(); showStories(); }, options);
    watch.addEventListener('change', () => { prefs.watch = watch.value.trim(); save(); }, options);
    sourceQuery.addEventListener('input', showSources, options);
    autoRefresh.addEventListener('change', () => {
      prefs.autoRefresh = autoRefresh.checked;
      save();
      if (prefs.autoRefresh) refresh();
      else { pause(); displayStatus(); }
    }, options);
    refreshButton.hidden = !digestUrl;
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      const data = button.dataset;
      if ('nrRefresh' in data) { refresh(true); return; }
      if ('nrOpenMedia' in data) { showMedia(button); return; }
      if ('nrMore' in data) {
        const oldCount = storyList.children.length;
        offset += 12;
        showStories(false);
        storyList.children[oldCount]?.querySelector('h3 a')?.focus();
        return;
      }
      if (data.nrLayout) {
        prefs.layout = data.nrLayout; save();
        storyList.dataset.layout = prefs.layout;
        root.querySelectorAll('[data-nr-layout]').forEach(control => control.setAttribute('aria-pressed', String(control === button)));
        return;
      }
      if (data.nrBucket) { bucket = data.nrBucket; showStories(); return; }
      const toggle = (set, key, yes, no) => {
        if (!set.delete(key)) set.add(key);
        button.setAttribute('aria-pressed', String(set.has(key)));
        button.textContent = set.has(key) ? yes : no;
      };
      if (data.nrRead) {
        const card = button.closest('[data-nr-story]');
        const position = [...storyList.children].indexOf(card);
        toggle(prefs.read, data.nrRead, 'Read', 'Mark read');
        save();
        if (unread.checked) {
          showStories(false);
          const next = storyList.children[position] || storyList.lastElementChild;
          (next?.querySelector('[data-nr-read]') || unread).focus();
        }
      }
      if (data.nrSave) {
        toggle(prefs.saved, data.nrSave, 'Saved', 'Save');
        if (prefs.saved.has(data.nrSave) && index.has(data.nrSave)) savedArticles.set(data.nrSave, index.get(data.nrSave));
        else savedArticles.delete(data.nrSave);
        save();
        if (bucket === 'saved') { showStories(); get('[data-nr-bucket="saved"]').focus(); }
      }
      if (data.nrMute) { toggle(prefs.muted, data.nrMute, 'Muted', 'Mute'); save(); showStories(); }
      if (data.nrFollow) {
        const follows = following();
        toggle(follows, data.nrFollow, 'Following', 'Follow'); write(followingKey, [...follows]);
        if (bucket === 'following') showStories();
      }
      if ('nrAllSources' in data) { catalogShown = true; showSources(); sourceQuery.focus(); }
    }, options);
    syncIndexes();
    showSources();
    showStories();
    displayStatus();
    refresh();
    return { resume: visibility, pause, destroy: () => { pause(); listeners.abort(); } };
  }
  globalThis.INTANewsReader = { mount };
})();
