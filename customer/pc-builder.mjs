import {mountHardwareInspection} from './hardware-inspection.mjs';
import {RETAILER_PRODUCTS} from './retailer-products.mjs';
import {mountAnatomy} from './pc-anatomy.mjs';
import {loadSnapshot, SNAPSHOT_URL} from './pc-builder-snapshot.mjs';
import { BUILD_CATALOG, BUILD_SLOTS, CATALOG_REVIEWED_ON, getBuildPart, searchBuildCatalog } from './pc-builder-catalog.mjs';
import {
  CONFIG_SLOTS, UPGRADE_INTENTS, reviseBuild, undoBuild, BUILD_STORAGE_KEY, compareBuildPart, createBuild, getBuildCompatibility, normalizeBuild, readActiveBuild, readBuildLibrary,
  saveActiveBuild, summarizeBuild,
} from './build-config.mjs';
import { BUILD_INVENTORY_KEY, compareInventory, describeInventoryModel, inspectBrowserHints, readBuildInventory, saveInventoryEdits } from './build-inventory.mjs';
import { WINDOWS_REPORT_MAX_BYTES, previewHardwareReport } from './build-windows-report.mjs';

const STATUS = Object.freeze({
  compatible: 'Fits published specifications',
  incompatible: 'Incompatible',
  conditional: 'Check before purchase',
  unknown: 'More information needed',
});

const MODES = ['build', 'replacement', 'upgrade'];

export function mountPCBuilder(root, { onOpenInteractivePC, onRequestReview } = {}) {
  const document = root.ownerDocument;
  const stylesheet = new URL('./pc-builder.css', import.meta.url).href;
  if (!Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(link => link.href === stylesheet)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = stylesheet;
    document.head.append(link);
  }

  root.classList.add('pc-builder');
  root.innerHTML = `
    <nav class="pc-builder-modes" aria-label="PC Builder modes">
      <button type="button" data-mode="build">Build a PC</button>
      <button type="button" data-mode="replacement">Find replacement parts</button>
      <button type="button" data-mode="upgrade">Upgrade my PC</button>
    </nav>
    <p class="pc-builder-notice" role="status" data-build-notice></p>
    <div class="pc-builder-workspace">
      <aside class="pc-builder-panel pc-builder-display" aria-labelledby="builder-display-title">
        <header class="pc-builder-stage-title"><h2 id="builder-display-title" data-display-title></h2><p data-display-progress></p></header>
        <div data-build-stage><p class="pc-builder-stage-message" role="status" data-stage-message></p></div>
        <div class="pc-builder-progress" role="progressbar" aria-label="Core parts selected" aria-valuemin="0" aria-valuemax="8"><span></span></div>
        <div class="pc-builder-inspect">
          <div class="pc-builder-heading"><h3>Inspect components</h3><p class="pc-builder-note">PC Anatomy reference model</p></div>
          <div class="pc-builder-component-controls" role="group" aria-label="Components to inspect" data-inspection-controls></div>
          <div class="pc-builder-selection"><p class="pc-builder-note" data-inspected-part></p><button class="text-button" type="button" data-browse-inspected hidden></button></div>
        </div>
      </aside>
      <form class="pc-builder-panel" aria-label="Parts list" data-build-form>
        <div class="pc-builder-heading">
          <h2>Parts list</h2>
          <button class="button primary" type="submit">Save build</button>
        </div>
        <div class="pc-builder-name-row">
          <label>Build name <input name="buildName" maxlength="80" required></label>
          <button type="button" class="button secondary" data-build-undo>Undo edit</button>
        </div>
        <div class="pc-builder-slots" data-build-slots></div>
        <div data-builder-anatomy></div>
        <ul data-build-extras></ul>
        <details class="pc-builder-details pc-builder-compatibility">
          <summary>Compatibility <strong data-build-compatibility role="status"></strong></summary>
          <ul data-build-checks></ul>
        </details>
        <div class="pc-builder-actions">
          <button type="button" class="button secondary" data-build-desktop>Open in Interactive PC</button>
          <button class="button secondary" type="button" data-build-review>Request INTA review</button>
        </div>
        <details class="pc-builder-details pc-builder-saved">
          <summary>Saved builds and files</summary>
          <label>Saved builds <select name="savedBuild" aria-label="Saved builds"></select></label>
          <div class="pc-builder-actions">
            <button type="button" class="button secondary" data-build-new>New build</button>
            <button type="button" class="button secondary" data-build-copy>Save a copy</button>
            <button type="button" class="button secondary" data-build-export>Export JSON</button>
          </div>
          <label class="pc-builder-import">Import JSON <input type="file" accept=".json,application/json" data-build-import></label>
        </details>
      </form>
      <section class="pc-builder-panel pc-builder-catalog" aria-labelledby="pc-builder-catalog-title">
        <h2 id="pc-builder-catalog-title" data-catalog-title>Parts catalog</h2>
        <div class="pc-builder-library pc-builder-filters">
          <label>Search parts <input type="search" data-catalog-search placeholder="Brand, model, or part number" autocomplete="off"></label>
          <label>Category <select data-catalog-filter aria-label="Category"></select></label>
        </div>
        <details class="pc-builder-details pc-builder-sources">
          <summary>Catalog sources and price dates</summary>
          <p class="pc-builder-note">Manufacturer specifications checked <time datetime="${CATALOG_REVIEWED_ON}">December 3, 2026</time>. Historical prices come from July 2025. Use the retailer listing for current price and availability.</p>
          <p><a href="${SNAPSHOT_URL}">Source snapshot</a> · <a href="${new URL('./assets/pc-part-dataset/LICENSE.txt', import.meta.url)}">MIT license</a></p>
        </details>
        <div class="pc-builder-catalog-meta"><p role="status" data-snapshot-status>Loading historical catalog…</p><label class="pc-builder-order">Sort <select data-price-sort><option value="">Catalog order</option><option value="asc">Historical price, low to high</option><option value="desc">Historical price, high to low</option></select></label></div>
        <button type="button" hidden data-snapshot-retry>Retry missing categories</button>
        <p class="pc-builder-result-count" role="status" data-catalog-count></p>
        <div class="pc-builder-results" role="region" aria-label="Catalog results" tabindex="0" data-catalog-results></div>
        <nav class="pc-builder-pages" aria-label="Parts result pages"><button class="button secondary" type="button" data-catalog-prev>Previous</button> <span data-catalog-page></span> <button class="button secondary" type="button" data-catalog-next>Next</button></nav>
      </section>
      <section class="pc-builder-panel pc-builder-inventory" hidden aria-labelledby="pc-builder-inventory-title" data-inventory-panel>
        <div class="pc-builder-heading"><h2 id="pc-builder-inventory-title">Current computer</h2></div>
        <p class="pc-builder-note">Enter model or part numbers from your labels or manufacturer documentation. Leave serial numbers and personal information out. Your inventory stays in this browser.</p>
        <form aria-label="Current computer inventory" data-inventory-form>
          <div class="pc-builder-slots" data-inventory-slots></div>
          <div class="pc-builder-actions">
            <button class="button primary" type="submit">Save current inventory</button>
            <button class="button secondary" type="button" data-inventory-use>Add matched parts to draft</button>
            <button class="button secondary" type="button" data-inventory-hints>Show this browser’s hardware hints</button>
          </div>
          <p class="pc-builder-note" data-inventory-hint-text hidden></p>
        </form>
        <details class="pc-builder-details pc-builder-report">
          <summary>Import a Windows hardware report</summary>
          <p class="pc-builder-note">In Windows System Information, open File and choose Export. Select an English text report up to 8 MB from the computer you want to upgrade. Only the component model names you approve are saved here.</p>
          <label>Windows System Information, DxDiag or CIM report <input type="file" accept=".json,.txt,application/json,text/plain" data-report-input></label>
          <p>Alternatively, use Save All Information in DxDiag, or <a href="${new URL('./assets/windows-inventory.ps1.txt', import.meta.url)}" download="inta-inventory.ps1">download the read-only Windows PowerShell scanner</a>. Review the script, run it locally and redirect its output to a JSON file. No administrator access is required. Review the fields below before saving.</p>
          <div data-report-preview hidden><p data-report-facts></p>
            <h3>Review detected models</h3>
            <div class="pc-builder-slots" data-report-parts></div>
            <p class="pc-builder-note">Verify graphics-card variants and disk roles. Case dimensions, PSU model, cabling and cooler clearance require physical or OEM confirmation.</p>
            <div class="pc-builder-actions">
              <button class="button primary" type="button" data-report-apply>Apply selected to current inventory</button>
              <button class="button secondary" type="button" data-report-cancel>Cancel report import</button>
            </div>
          </div>
        </details>
        <h3>Current versus proposed</h3>
        <button type="button" data-capture>Use saved inventory as original</button>
        <p data-baseline></p><label>Upgrade goal <input data-goal maxlength="120"></label>
        <label>Budget with currency <input data-budget maxlength="40"></label>
        <ul class="pc-builder-comparison" data-inventory-comparison></ul>
      </section>
    </div>`;

  const find = selector => root.querySelector(selector);
  const form = find('[data-build-form]');
  const name = form.elements.buildName;
  const saved = form.elements.savedBuild;
  const slots = find('[data-build-slots]');
  const search = find('[data-catalog-search]');
  const filter = find('[data-catalog-filter]');
  const catalog = find('[data-catalog-results]');
  const catalogPanel = catalog.closest('.pc-builder-panel');
  const display = find('.pc-builder-display');
  const inspectionControls = find('[data-inspection-controls]');
  const browseInspected = find('[data-browse-inspected]');
  const modeButtons = Array.from(root.querySelectorAll('[data-mode]'));
  const inventoryForm = find('[data-inventory-form]');
  const inventoryPanel = find('[data-inventory-panel]');
  const inventoryFields = find('[data-inventory-slots]');
  const upgradeFields = ['goal', 'budget'].map(field => [field, find('[data-' + field + ']')]);
  const notice = find('[data-build-notice]');
  const picks = {};
  const inventoryInputs = {};
  const inventoryBases = {};
  const comparisonRows = {};

  const draftKey = 'inta:pc-builder:draft:v1';
  let draft;
  let recovered = false;
  try {
    const cached = localStorage.getItem(draftKey);
    if (cached) { draft = normalizeBuild(JSON.parse(cached)); recovered = true; }
  } catch { /* The saved library can still be opened. */ }
  draft ??= readActiveBuild() ?? createBuild();
  let page = 0;
  let lastPage = 0;
  let inventory = readBuildInventory();
  let dirty = false;
  let inspectedSlot = '';
  let reportGeneration = 0;
  let importGeneration = 0;
  let disposed = false;
  const stageMessage = find('[data-stage-message]');
  const stage = find('[data-build-stage]');
  let previewUnavailable = false;
  const previewOptions = {
    parts: {case:'case', motherboard:'motherboard', cpu:'cpu', memory:'ram', gpu:'gpu',
      bootStorage:'m2-ssd', powerSupply:'psu', cooler:'radiator'},
    onSelect: inspectComponent,
    onStatus(status) {
      previewUnavailable = status === 'unavailable';
      stageMessage.hidden = status === 'ready';
      stageMessage.textContent = status === 'unavailable' ? '3D preview unavailable on this device.'
        : status === 'loading' ? 'Loading the reference tower…' : '';
    },
  };
  let preview = mountHardwareInspection(stage, previewOptions);
  const anatomy = mountAnatomy(find('[data-builder-anatomy]'), {build: draft});

  function make(tag, text = '', className = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function option(text, value) {
    const entry = make('option', text);
    entry.value = value;
    return entry;
  }

  function link(text, href) {
    const element = make('a', text);
    element.href = href;
    element.target = '_blank';
    element.rel = 'noopener noreferrer';
    return element;
  }

  function say(text) {
    notice.textContent = text;
  }

  function currentDraft() {
    return normalizeBuild({ ...draft, name: name.value, parts: draft.parts });
  }

  function keep(action) {
    try {
      action();
    } catch (error) {
      say(error.name === 'QuotaExceededError' || error.name === 'SecurityError' ?
        'This browser could not save the build. You can still export your work as JSON.' : error.message);
    }
  }

  function highlightComponent(slot) {
    inspectedSlot = slot;
    preview.select(slot);
    renderInspectedPart();
  }

  function inspectComponent(slot) {
    highlightComponent(slot);
    filter.value = slot;
    page = 0;
    renderCatalog();
  }

  function renderInspectedPart() {
    for (const button of inspectionControls.children) {
      const slot = button.dataset.inspectSlot;
      button.setAttribute('aria-pressed', String(slot === inspectedSlot));
      button.toggleAttribute('data-selected-part', Boolean(draft.parts[slot]));
    }
    for (const field of slots.children) field.toggleAttribute('data-inspecting', field.dataset.buildSlot === inspectedSlot);
    const label = BUILD_SLOTS[inspectedSlot];
    const part = getBuildPart(draft.parts[inspectedSlot]);
    find('[data-inspected-part]').textContent = !label ? 'Choose a component to highlight it and filter the catalog.'
      : part ? `${label} · ${part.manufacturer} ${part.name}` : `${label} · Choose a part from the catalog.`;
    browseInspected.hidden = !label;
    browseInspected.textContent = label ? `Browse ${label.toLowerCase()} options` : '';
  }

  // Only a user edit should write a recovery draft. A late category response or
  // another tab's save must never resurrect a previous version.
  function recordEdit() {
    importGeneration++;
    dirty = true;
    try { localStorage.setItem(draftKey, JSON.stringify(currentDraft())); }
    catch { say('Draft could not be stored. Export a copy to keep your edits.'); }
    renderChecks();
  }

  function renderChecks() {
    anatomy.update({build: draft});
    renderInspectedPart();
    const partsCount = Object.keys(BUILD_SLOTS).filter(slot => draft.parts[slot]).length;
    find('[data-display-title]').textContent = name.value.trim() || draft.name || 'Your build';
    find('[data-display-progress]').textContent = `${partsCount} of ${Object.keys(BUILD_SLOTS).length} core slots selected`;
    const meter = find('.pc-builder-progress');
    meter.setAttribute('aria-valuenow', String(partsCount));
    meter.style.setProperty('--parts-progress', `${100 * partsCount / Object.keys(BUILD_SLOTS).length}%`);
    find('[data-build-undo]').disabled = !draft.history.length;
    find('[data-build-extras]').replaceChildren(...Object.entries(draft.parts).filter(([slot]) => !BUILD_SLOTS[slot]).map(([slot,id]) => {
      const row = make('li', CONFIG_SLOTS[slot] + ' · ' + (getBuildPart(id)?.name ?? id) + ' ');
      const remove = make('button','Remove'); remove.type = 'button'; remove.onclick = () => changePart(slot,''); row.append(remove); return row;
    }));
    const { status, checks } = getBuildCompatibility(draft.parts);
    const title = find('[data-build-compatibility]');
    title.textContent = STATUS[status];
    title.dataset.status = status;
    find('[data-build-checks]').replaceChildren(...checks.map(item => {
      const row = make('li');
      row.append(make('strong', STATUS[item.status]), make('span', item.message));
      return row;
    }));
    for (const comparison of catalog.querySelectorAll('details[open][data-compare-part]')) {
      renderPartComparison(comparison, getBuildPart(comparison.dataset.comparePart));
    }
    find('[data-build-review]').disabled = !Object.keys(draft.parts).length;
    find('[data-build-desktop]').disabled = !draft.updatedAt || dirty || readActiveBuild()?.id !== draft.id;
    renderInventoryComparison();
  }

  function renderInventoryComparison() {
    if (inventoryPanel.hidden) return;
    const original = draft.upgrade.capturedAt ? {
      parts: draft.upgrade.original,
      sources: Object.fromEntries(Object.entries(draft.upgrade.originalSources ?? {})
        .map(([slot, reviewed]) => [slot, reviewed.source])),
    } : inventory;
    const rows = compareInventory(original, draft.parts);
    find('[data-baseline]').textContent = draft.upgrade.capturedAt ? 'Original saved ' + draft.upgrade.capturedAt + '. Latest inventory edits stay separate until you capture again.' : 'Comparing the latest saved inventory.';
    // A peer save may update the comparison while a keyboard user is choosing
    // a decision. Reuse the controls, but always bind them to the latest rows.
    for (const item of rows) {
      if (!comparisonRows[item.slot]) {
        const row = make('li');
        const select = make('select');
        select.setAttribute('aria-label', item.label + ' upgrade decision');
        select.append(option('Choose action', ''), ...UPGRADE_INTENTS.map(intent => option(intent,intent)));
        const current = make('span'), proposed = make('span'), status = make('span');
        row.append(make('strong', item.label), current, proposed, status, select);
        find('[data-inventory-comparison]').append(row);
        comparisonRows[item.slot] = {current, proposed, status, select};
      }
      const {current, proposed, status, select} = comparisonRows[item.slot];
      current.textContent = 'Current: ' + item.current;
      proposed.textContent = 'Proposed: ' + item.proposed;
      status.textContent = item.status;
      const decision = draft.upgrade.decisions[item.slot] ?? '';
      if (select.value !== decision) select.value = decision;
      select.onchange = () => {
        const intent = select.value;
        const track = {...draft.upgrade, decisions:{...draft.upgrade.decisions,[item.slot]:intent}};
        const parts = {...draft.parts};
        if (intent === 'Keep' && original.parts[item.slot]) {
          if (item.partId) parts[item.slot] = item.partId;
          else delete parts[item.slot];
        }
        draft = reviseBuild(draft, {upgrade: track, parts});
        updatePartSelects(draft);
        recordEdit();
        if (intent && intent !== 'Keep') {
          filter.value = item.slot; search.value = intent === 'Find exact replacement' ? original.parts[item.slot] ?? '' : '';
          page = 0; renderCatalog(); search.focus();
        }
      };
    }
  }

  function editUpgrade(change) {
    draft = reviseBuild(draft, {upgrade:{...draft.upgrade,...change}});
    recordEdit();
  }
  find('[data-capture]').onclick = () => {
    refreshInventory(readBuildInventory());
    if (!inventory.updatedAt) { say('Save the current inventory first.'); return; }
    const original = {...inventory.parts};
    const originalSources = Object.fromEntries(Object.entries(inventory.sources)
      .map(([slot, source]) => [slot, {model: original[slot], source}]));
    editUpgrade({original, originalSources, capturedAt: inventory.updatedAt});
  };
  for (const [field, input] of upgradeFields) {
    // Typing takes precedence over an older file read, but only change commits the edit.
    input.oninput = () => { importGeneration++; };
    input.onchange = () => editUpgrade({[field]: input.value});
  }

  function renderLibrary() {
    const library = readBuildLibrary();
    saved.replaceChildren(option('Choose a saved build', ''), ...library.builds.map(build =>
      option(`${build.name}${build.id === library.activeId ? ' · active' : ''}`, build.id)));
    saved.value = library.builds.some(build => build.id === draft.id) ? draft.id : '';
    saved.disabled = !library.builds.length;
  }

  function loadDraft(build, {clearRecovery = true} = {}) {
    importGeneration++;
    draft = build;
    dirty = false;
    if (clearRecovery) {
      try { localStorage.removeItem(draftKey); } catch {}
    }
    name.value = build.name;
    // Background catalog redraws must not replace uncommitted text or IME composition.
    for (const [field, input] of upgradeFields) input.value = build.upgrade[field];
    updatePartSelects(build);
    renderLibrary();
    renderChecks();
  }

  function updatePartSelects(build) {
    for (const [slot, select] of Object.entries(picks)) {
      select.querySelector('[data-unavailable-part]')?.remove();
      const id = build.parts[slot] ?? '';
      if (id && !Array.from(select.options).some(entry => entry.value === id)) {
        const unavailable = option(getBuildPart(id)?.name ?? `Unverified part (${id})`, id);
        unavailable.dataset.unavailablePart = '';
        select.append(unavailable);
      }
      select.value = id;
    }
  }

  function changePart(slot, id) {
    const parts = {...draft.parts};
    if (id) parts[slot] = id;
    else delete parts[slot];
    draft = reviseBuild(draft, {parts});
    const select = picks[slot];
    if (BUILD_SLOTS[slot]) highlightComponent(slot);
    if (select) {
      if (id && !Array.from(select.options).some(item => item.value === id)) select.append(option(getBuildPart(id)?.name ?? id,id));
      select.value = id;
    }
    recordEdit();
  }

  function renderPartComparison(details, part) {
    const selected = getBuildPart(draft.parts[part.slot]);
    const { status, checks } = compareBuildPart(part.id, draft.parts);
    const content = details.querySelector('div');
    content.replaceChildren(
      make('p', selected ? `In your list: ${selected.manufacturer} ${selected.name} · ${selected.description}` : 'This slot is empty in your parts list.'),
      make('strong', STATUS[status]),
      ...checks.map(item => make('p', item.message)),
    );
  }

  function addLiveBestBuy(entry, part) {
    if (!Object.hasOwn(RETAILER_PRODUCTS, part.id) || document.defaultView.location.hostname === 'herbertofury.github.io') return;
    const check = make('button', 'Check current Best Buy offer', 'button secondary');
    check.type = 'button';
    const result = make('div', '', 'pc-builder-note');
    result.setAttribute('role', 'status');
    const dollars = cents => new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'}).format(cents / 100);
    check.addEventListener('click', async () => {
      check.disabled = true;
      result.textContent = 'Checking Best Buy…';
      try {
        const url = new URL('./api/retailer-offers', document.location.href);
        url.searchParams.set('part', part.id);
        const response = await fetch(url, {headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(8000)});
        const payload = await response.json();
        const offer = payload.offer;
        if (!response.ok || payload.status !== 'verified' || offer?.model !== part.model) {
          result.textContent = 'Current offer unavailable here. The product listing can show the latest terms.';
          return;
        }
        const stock = offer.onlineAvailability === null ? 'Online stock unknown'
          : offer.onlineAvailability ? 'Available online' : 'Unavailable online';
        const price = offer.priceCents === null ? 'Price unavailable' : dollars(offer.priceCents);
        result.replaceChildren(
          make('p', price + ' · ' + stock),
          make('p', offer.lowestListedShippingCents === null ? 'Shipping shown at retailer' :
            'Lowest listed shipping ' + dollars(offer.lowestListedShippingCents) + '. Tax and actual delivery depend on your order.'),
          make('p', offer.productRating === null ? 'Product rating unavailable' :
            'Product rating ' + offer.productRating + '/5' +
              (offer.productReviewCount === null ? '' : ' (' + offer.productReviewCount + ' reviews)')),
          make('p', 'Checked ' + new Date(offer.observedAt).toLocaleString()),
          link('Open current Best Buy listing', offer.url),
        );
      } catch {
        result.textContent = 'Current offer unavailable here. The product listing can show the latest terms.';
      } finally {
        check.disabled = false;
      }
    });
    entry.append(check, result);
  }

  function renderCatalog() {
    const rows = searchBuildCatalog(search.value, filter.value);
    const order = find('[data-price-sort]').value;
    if (order) rows.sort((a,b) => a.price == null ? Number(b.price != null) : b.price == null ? -1 : (a.price - b.price) * (order === 'asc' ? 1 : -1));
    lastPage = Math.max(0,Math.ceil(rows.length / 32)-1);
    page = Math.min(page,lastPage);
    find('[data-catalog-page]').textContent = 'Page ' + (page+1) + ' of ' + (lastPage+1);
    find('[data-catalog-prev]').disabled = !page;
    find('[data-catalog-next]').disabled = page === lastPage;
    find('[data-catalog-count]').textContent = rows.length === 1 ? '1 part' : `${rows.length} parts`;
    catalog.replaceChildren(...rows.slice(page*32,(page+1)*32).map(part => {
      const entry = make('article', '', 'pc-builder-product');
      const heading = make('h3', `${part.manufacturer} ${part.name}`);
      const model = make('p', part.model, 'pc-builder-model');
      const details = make('p', part.description);
      const links = make('div', '', 'pc-builder-product-links');
      if (part.historical) {
        links.append(link('Original category data', part.source));
        details.append(make('p', part.price == null ? 'Historical price unavailable' : 'Historical price (July 2025): $' + part.price.toFixed(2)));
      } else links.append(link('Manufacturer specifications', part.source));
      const listings = part.retailer ? [part.retailer, ...(part.additionalListings ?? [])] : [];
      for (const listing of listings) links.append(link(`View at ${listing.name}`, listing.url));
      const use = make('button', 'Use in parts list', 'button secondary');
      use.type = 'button';
      use.setAttribute('aria-label', `Use ${part.manufacturer} ${part.name} in parts list`);
      use.addEventListener('click', () => {
        changePart(part.slot, part.id);
        say(`${part.name} selected for ${CONFIG_SLOTS[part.slot].toLowerCase()}.`);
      });
      entry.append(heading, model, details);
      if (part.notes) entry.append(make('p', part.notes, 'pc-builder-note'));
      const comparison = make('details', '', 'pc-builder-details');
      comparison.dataset.comparePart = part.id;
      comparison.append(make('summary', 'Compare with my parts list'), make('div'));
      comparison.addEventListener('toggle', () => {
        if (comparison.open) renderPartComparison(comparison, part);
      });
      entry.append(links, use, comparison);
      addLiveBestBuy(entry, part);
      return entry;
    }));
    if (!rows.length) catalog.append(make('p', 'No matches in this catalog. Try the exact part number or a shorter search.'));
  }

  function setMode(mode) {
    if (!MODES.includes(mode)) return;
    root.dataset.mode = mode;
    for (const button of modeButtons) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    inventoryPanel.hidden = mode !== 'upgrade';
    const panel = {build: display, replacement: catalogPanel, upgrade: inventoryPanel}[mode];
    const workspace = find('.pc-builder-workspace');
    if (workspace.firstElementChild !== panel) workspace.prepend(panel);
    find('[data-catalog-title]').textContent = mode === 'replacement' ? 'Replacement parts' : 'Parts catalog';
    renderInventoryComparison();
  }

  filter.append(option('All parts', ''));
  browseInspected.addEventListener('click', () => {
    inspectComponent(inspectedSlot);
    search.focus();
  });
  for (const [slot, label] of Object.entries(BUILD_SLOTS)) {
    filter.append(option(label, slot));
    const inspect = make('button', label);
    inspect.type = 'button';
    inspect.dataset.inspectSlot = slot;
    inspect.addEventListener('click', () => inspectComponent(slot));
    inspectionControls.append(inspect);
    const select = make('select');
    select.setAttribute('aria-label', label);
    select.append(option(slot === 'gpu' ? 'Use integrated graphics' : 'Choose a part', ''));
    for (const product of BUILD_CATALOG.filter(part => part.slot === slot)) {
      select.append(option(`${product.manufacturer} ${product.name}`, product.id));
    }
    const field = make('label', label);
    field.dataset.buildSlot = slot;
    field.append(select);
    select.addEventListener('change', () => changePart(slot, select.value));
    picks[slot] = select;
    slots.append(field);

    const input = make('input');
    input.name = slot;
    input.maxLength = 100;
    input.autocomplete = 'off';
    input.value = inventory.parts[slot] ?? '';
    const installedLabel = make('label', label);
    installedLabel.append(input);
    inventoryInputs[slot] = input;
    inventoryBases[slot] = inventory;
    inventoryFields.append(installedLabel);
  }

  for (const button of modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  }
  for (const [slot,label] of Object.entries(CONFIG_SLOTS)) if (!BUILD_SLOTS[slot]) filter.append(option(label,slot));
  const resetPage = () => {page = 0; renderCatalog();};
  search.addEventListener('input', resetPage);
  filter.addEventListener('change', resetPage);
  find('[data-price-sort]').onchange = resetPage;
  find('[data-catalog-prev]').onclick = () => {if(page) page--; renderCatalog();};
  find('[data-catalog-next]').onclick = () => {if(page < lastPage) page++; renderCatalog();};
  find('[data-build-undo]').onclick = () => {
    const next = undoBuild(currentDraft()); loadDraft(next); recordEdit();
  };
  name.addEventListener('input', recordEdit);
  form.addEventListener('submit', event => {
    event.preventDefault();
    keep(() => {
      loadDraft(saveActiveBuild(currentDraft()));
      say(`${draft.name} saved and selected for Interactive PC.`);
    });
  });
  saved.addEventListener('change', () => {
    const build = readBuildLibrary().builds.find(item => item.id === saved.value);
    if (!build) {
      renderLibrary();
      return;
    }
    loadDraft(build);
    say(`${build.name} opened. Save it to select it for Interactive PC.`);
  });
  find('[data-build-new]').addEventListener('click', () => {
    loadDraft(createBuild());
    say('New build started.');
    name.focus();
    name.select();
  });
  find('[data-build-copy]').addEventListener('click', () => keep(() => {
    const build = currentDraft();
    loadDraft(saveActiveBuild({...build, ...{id:createBuild().id, name:`${build.name.slice(0,73)} copy`, updatedAt:null}}));
    say(`${draft.name} saved and selected for Interactive PC.`);
  }));
  find('[data-build-desktop]').hidden = typeof onOpenInteractivePC !== 'function';
  find('[data-build-desktop]').addEventListener('click', () => onOpenInteractivePC?.(readActiveBuild()));
  find('[data-build-review]').hidden = typeof onRequestReview !== 'function';
  find('[data-build-review]').addEventListener('click', () => keep(() => {
    const build = currentDraft();
    const items = Object.entries(build.parts).map(([slot, catalogId]) => {
      const part = getBuildPart(catalogId);
      const description = part ? [part.manufacturer, part.name].filter(Boolean).join(' ') : 'Unverified part';
      const identity = part && !part.historical ? ' (' + part.model + ')' : ' · unverified model';
      return {slot, catalogId, label: (CONFIG_SLOTS[slot] + ' · ' + description + identity).slice(0, 140)};
    });
    onRequestReview?.({build, summary: summarizeBuild(build, {includeParts:false}), partsRequest: {
      version: 1, name: build.name, service: 'compatibility', items,
    }});
  }));
  find('[data-build-export]').addEventListener('click', () => keep(() => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(currentDraft(), null, 2)], { type: 'application/json' }));
    const download = make('a');
    download.href = url;
    download.download = 'inta-pc-build.json';
    root.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }));
  find('[data-build-import]').addEventListener('change', async event => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    // A slow file read must not replace a later edit, save or second import.
    const generation = ++importGeneration;
    const superseded = () => {
      if (disposed) return true;
      if (generation === importGeneration) return false;
      const message = 'Earlier file import canceled by a newer action.';
      if (!notice.textContent.endsWith(message)) say((notice.textContent + ' ' + message).trim());
      return true;
    };
    try {
      if (file.size > 8 * 1024 * 1024) throw Error('Choose a PC Builder JSON file no larger than 8 MB.');
      const contents = await file.text();
      if (superseded()) return;
      const build = normalizeBuild(JSON.parse(contents));
      loadDraft({...build,id:createBuild().id,updatedAt:null}); recordEdit();
      say('Build imported as a new draft. Save to keep it in this browser.');
    } catch (error) {
      if (!superseded()) say(error instanceof SyntaxError ? 'This file is not valid PC Builder JSON.' : error.message);
    }
  });
  // A dirty field keeps its own starting point even as untouched siblings move
  // forward. Never assign to a pending input: that would also reset its caret.
  function refreshInventory(next, accepted = []) {
    for (const [slot, input] of Object.entries(inventoryInputs)) {
      if (!accepted.includes(slot) && input.value !== (inventoryBases[slot].parts[slot] ?? '')) continue;
      inventoryBases[slot] = next;
      const model = next.parts[slot] ?? '';
      if (model !== input.value) input.value = model;
    }
    inventory = next;
    if (!draft.upgrade.capturedAt) renderInventoryComparison();
  }

  function reviewInventory(container, edits, conflicts, latest) {
    const review = make('div', '', 'pc-builder-panel pc-builder-details');
    review.dataset.inventoryReview = '';
    say('The saved inventory changed. Nothing was saved.');
    review.append(make('p', 'The inventory changed. Choose which models to keep.'));
    const choices = {};
    const apply = make('button', 'Save choices', 'button primary');
    apply.disabled = true;
    apply.type = 'button';
    for (const slot of conflicts) {
      const edit = edits[slot];
      const savedModel = describeInventoryModel(latest.parts[slot], latest.sources[slot]);
      const pending = edit.model?.trim() ? describeInventoryModel(edit.model, edit.source) : 'Remove model';
      const row = make('div', '', 'pc-builder-model pc-builder-actions');
      const summary = make('div');
      summary.id = 'pc-builder-conflict-' + (container === inventoryForm ? 'manual-' : 'report-') + slot;
      summary.append(make('strong', BUILD_SLOTS[slot]), make('p', 'Saved: ' + savedModel), make('p', 'Your change: ' + pending));
      const select = make('select');
      select.setAttribute('aria-label', BUILD_SLOTS[slot] + ' inventory conflict');
      select.setAttribute('aria-describedby', summary.id);
      select.append(option('Choose which to keep', ''), option('Keep saved model', 'saved'), option('Use my change', 'local'));
      select.onchange = () => { apply.disabled = Object.values(choices).some(choice => !choice.value); };
      row.append(summary, select);
      review.append(row);
      choices[slot] = select;
    }
    apply.onclick = () => keep(() => {
      if (!container.contains(review) || apply.disabled) return;
      const reviewed = {...edits};
      for (const [slot, choice] of Object.entries(choices)) {
        reviewed[slot] = {...edits[slot], base: latest, keepSaved: choice.value === 'saved'};
      }
      // A second change while reviewing must be reviewed again.
      commitInventory(container, reviewed);
    });
    const actions = make('div', '', 'pc-builder-actions');
    actions.append(apply);
    review.append(actions);
    container.append(review);
    // The focused choice can otherwise land under the floating companion.
    review.scrollIntoView({block: 'start', behavior: 'instant'});
    choices[conflicts[0]].focus();
  }

  function commitInventory(container, edits) {
    const {inventory: latest, conflicts} = saveInventoryEdits(edits);
    const review = container.querySelector('[data-inventory-review]');
    review?.remove();
    const manual = container === inventoryForm;
    refreshInventory(latest, manual && !conflicts.length ? Object.keys(edits) : []);
    if (conflicts.length) return reviewInventory(container, edits, conflicts, latest);
    if (manual) {
      if (review) inventoryForm.querySelector('[type=submit]').focus();
      say('Current inventory saved separately from your proposed build.');
    } else {
      clearReport();
      reportInput.focus();
      say(review ? 'Inventory choices confirmed. Your proposed build is unchanged.' :
        'Selected component models saved to current inventory. Your proposed build is unchanged.');
    }
  }

  inventoryFields.addEventListener('input', () => inventoryForm.querySelector('[data-inventory-review]')?.remove());
  inventoryForm.addEventListener('submit', event => {
    event.preventDefault();
    keep(() => {
      const edits = {};
      for (const [slot, input] of Object.entries(inventoryInputs)) {
        const base = inventoryBases[slot];
        if (input.value === (base.parts[slot] ?? '')) continue;
        const source = input.value.trim() === base.parts[slot] ? base.sources[slot] : undefined;
        edits[slot] = {base, model: input.value, source};
      }
      commitInventory(inventoryForm, edits);
    });
  });
  find('[data-inventory-use]').addEventListener('click', () => {
    refreshInventory(readBuildInventory());
    const matches = compareInventory(inventory, draft.parts).filter(item => item.partId && !draft.parts[item.slot]);
    for (const item of matches) changePart(item.slot, item.partId);
    say(matches.length ? `Added ${matches.length} exact catalog match${matches.length === 1 ? '' : 'es'} to empty slots in your draft.` :
      'No exact catalog matches for empty slots. Save a manufacturer model or part number to match it.');
  });
  find('[data-inventory-hints]').addEventListener('click', () => {
    const element = find('[data-inventory-hint-text]');
    element.hidden = false;
    element.textContent = inspectBrowserHints(document.defaultView.navigator);
  });

  let reportSource;
  let reportBase;
  const reportInput = find('[data-report-input]');
  const reportPreview = find('[data-report-preview]');
  const reportParts = find('[data-report-parts]');
  const reportApply = find('[data-report-apply]');
  function clearReport() {
    reportGeneration++;
    reportPreview.querySelector('[data-inventory-review]')?.remove();
    reportParts.replaceChildren();
    reportInput.value = '';
    reportPreview.hidden = true;
  }
  function reviewReport(candidates) {
    for (const [slot, values] of Object.entries(candidates)) {
      if (!values.length) continue;
      const labelText = slot === 'bootStorage' ? 'Choose the boot drive if known' : BUILD_SLOTS[slot];
      const label = make('label', labelText);
      const select = make('select');
      select.name = slot;
      select.setAttribute('aria-label', labelText);
      select.append(option('Leave unchanged', ''), ...values.map(model => option(model, model)));
      if (slot !== 'bootStorage' && values.length === 1) select.value = values[0];
      label.append(select);
      reportParts.append(label);
    }
    reportApply.disabled = !reportParts.querySelector('select option:checked[value]:not([value=""])');
    reportPreview.hidden = false;
    say('Review the detected component models and choose which to save.');
  }
  reportInput.addEventListener('change', async () => {
    const file = reportInput.files?.[0];
    clearReport();
    if (!file) return;
    const generation = reportGeneration;
    reportBase = inventory;
    try {
      if (file.size > WINDOWS_REPORT_MAX_BYTES) throw Error('Choose a Windows System Information text export up to 8 MB.');
      const report = previewHardwareReport(await file.arrayBuffer());
      if (generation === reportGeneration) {
        reportSource = report.source;
        find('[data-report-facts]').textContent = [report.scannedAt, ...report.facts].filter(Boolean).join(' · ');
        reviewReport(report.candidates);
      }
    } catch (error) {
      if (generation === reportGeneration) say(error.message || 'The selected report could not be read.');
    }
  });
  reportParts.addEventListener('change', () => {
    reportPreview.querySelector('[data-inventory-review]')?.remove();
    reportApply.disabled = !reportParts.querySelector('select option:checked[value]:not([value=""])');
  });
  find('[data-report-cancel]').addEventListener('click', () => {
    clearReport();
    reportInput.focus();
    say('Report import canceled.');
  });
  reportApply.addEventListener('click', () => keep(() => {
    const selected = Array.from(reportParts.querySelectorAll('select')).filter(select => select.value);
    if (!selected.length) return;
    const edits = Object.fromEntries(selected.map(select =>
      [select.name, {base: reportBase, model: select.value, source: reportSource}]));
    commitInventory(reportPreview, edits);
  }));

  function refreshFromStorage(event) {
    if (event.key === BUILD_INVENTORY_KEY || event.key === null) refreshInventory(readBuildInventory());
    if (event.key !== BUILD_STORAGE_KEY) return;
    const editing = upgradeFields.some(([field, input]) =>
      document.activeElement === input && input.value !== draft.upgrade[field]);
    if (!dirty && !editing) loadDraft(readActiveBuild() ?? draft, {clearRecovery: false});
    else {
      importGeneration++;
      renderLibrary();
      renderChecks();
    }
  }

  document.defaultView.addEventListener('storage', refreshFromStorage);
  loadDraft(draft, {clearRecovery: false});
  if (recovered) {dirty = true; renderChecks();}
  setMode('build');
  renderCatalog();
  if (readBuildLibrary().unreadable) say('Saved builds could not be read in this browser. You can still plan and export a build.');
  const retry = find('[data-snapshot-retry]');
  async function fetchCatalog() {
    if (retry.disabled) return;
    retry.disabled = true;
    const failures = await loadSnapshot();
    if (disposed) return;
    retry.disabled = false;
    find('[data-snapshot-status]').textContent = failures ? failures + ' snapshot categories unavailable.' : 'All 25 snapshot categories loaded.';
    retry.hidden = !failures;
    for (const select of Object.values(picks)) {
      const item = select.querySelector('[data-unavailable-part]');
      if (item && getBuildPart(item.value)) item.textContent = getBuildPart(item.value).name;
    }
    renderCatalog(); renderChecks();
  }
  retry.onclick = fetchCatalog;
  fetchCatalog();

  // The router hides this view between visits. Keep the live form, frame and
  // subscriptions, including a selected saved build that isn't the active one.
  return {
    refresh() {
      if (disposed) return;
      renderLibrary();
      if (!retry.hidden) fetchCatalog();
      if (previewUnavailable) {
        preview.destroy();
        previewUnavailable = false;
        preview = mountHardwareInspection(stage, previewOptions);
        if (inspectedSlot) preview.select(inspectedSlot);
      }
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      reportGeneration++;
      document.defaultView.removeEventListener('storage', refreshFromStorage);
      preview.destroy();
      anatomy.destroy();
      if (root.contains(form)) root.replaceChildren();
    },
  };
}
