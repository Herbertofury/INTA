import { BUILD_CATALOG, BUILD_SLOTS, CATALOG_REVIEWED_ON, getBuildPart, searchBuildCatalog } from './pc-builder-catalog.mjs';
import {
  BUILD_STORAGE_KEY, compareBuildPart, createBuild, getBuildCompatibility, normalizeBuild, readActiveBuild, readBuildLibrary,
  saveActiveBuild, summarizeBuild,
} from './build-config.mjs';
import { compareInventory, inspectBrowserHints, readBuildInventory, saveBuildInventory } from './build-inventory.mjs';
import { WINDOWS_REPORT_MAX_BYTES, WINDOWS_REPORT_SOURCE, readWindowsReport } from './build-windows-report.mjs';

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
      <form class="pc-builder-panel" aria-label="Parts list" data-build-form>
        <div class="pc-builder-heading">
          <h2>Parts list</h2>
          <button class="button primary" type="submit">Save build</button>
        </div>
        <div class="pc-builder-library">
          <label>Build name <input name="buildName" maxlength="80" required></label>
          <label>Saved builds <select name="savedBuild" aria-label="Saved builds"></select></label>
        </div>
        <div class="pc-builder-actions">
          <button type="button" class="button secondary" data-build-new>New build</button>
          <button type="button" class="button secondary" data-build-copy>Save a copy</button>
          <button type="button" class="button secondary" data-build-desktop>Open in Interactive PC</button>
        </div>
        <details class="pc-builder-details">
          <summary>Move a build between devices</summary>
          <div class="pc-builder-actions">
            <button type="button" class="button secondary" data-build-export>Export JSON</button>
            <label class="pc-builder-import">Import JSON <input type="file" accept=".json,application/json" data-build-import></label>
          </div>
        </details>
        <div class="pc-builder-slots" data-build-slots></div>
        <details class="pc-builder-details pc-builder-compatibility">
          <summary>Compatibility <strong data-build-compatibility role="status"></strong></summary>
          <ul data-build-checks></ul>
        </details>
        <div class="pc-builder-actions">
          <button class="button secondary" type="button" data-build-review>Request INTA review</button>
        </div>
      </form>
      <section class="pc-builder-panel pc-builder-catalog" aria-labelledby="pc-builder-catalog-title">
        <h2 id="pc-builder-catalog-title" data-catalog-title>Parts catalog</h2>
        <div class="pc-builder-library">
          <label>Search parts <input type="search" data-catalog-search placeholder="Brand, model, or part number" autocomplete="off"></label>
          <label>Category <select data-catalog-filter aria-label="Category"></select></label>
        </div>
        <p class="pc-builder-note">Specifications checked against manufacturer sources on <time datetime="${CATALOG_REVIEWED_ON}">December 3, 2026</time>. Check linked listings for current seller, price, and availability.</p>
        <p class="pc-builder-result-count" role="status" data-catalog-count></p>
        <div class="pc-builder-results" data-catalog-results></div>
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
          <label>Windows System Information report <input type="file" accept=".txt,text/plain" data-report-input></label>
          <div data-report-preview hidden>
            <h3>Review detected models</h3>
            <div class="pc-builder-slots" data-report-parts></div>
            <p class="pc-builder-note">Verify graphics-card variants and disk roles. The report cannot identify individual memory modules, the power supply, the case, or the cooler.</p>
            <div class="pc-builder-actions">
              <button class="button primary" type="button" data-report-apply>Apply selected to current inventory</button>
              <button class="button secondary" type="button" data-report-cancel>Cancel report import</button>
            </div>
          </div>
        </details>
        <h3>Current versus proposed</h3>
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
  const modeButtons = Array.from(root.querySelectorAll('[data-mode]'));
  const inventoryForm = find('[data-inventory-form]');
  const inventoryPanel = find('[data-inventory-panel]');
  const inventoryFields = find('[data-inventory-slots]');
  const notice = find('[data-build-notice]');
  const picks = {};
  const inventoryInputs = {};

  let draft = readActiveBuild() ?? createBuild();
  let inventory = readBuildInventory();
  let dirty = false;
  let reportGeneration = 0;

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

  function renderChecks() {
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
    const rows = compareInventory(inventory, draft.parts);
    find('[data-inventory-comparison]').replaceChildren(...rows.map(item => {
      const row = make('li');
      row.append(make('strong', item.label), make('span', `Current: ${item.current}`),
        make('span', `Proposed: ${item.proposed}`), make('span', item.status));
      return row;
    }));
  }

  function renderLibrary() {
    const library = readBuildLibrary();
    saved.replaceChildren(option('Choose a saved build', ''), ...library.builds.map(build =>
      option(`${build.name}${build.id === library.activeId ? ' · active' : ''}`, build.id)));
    saved.value = library.builds.some(build => build.id === draft.id) ? draft.id : '';
    saved.disabled = !library.builds.length;
  }

  function loadDraft(build) {
    draft = build;
    dirty = false;
    name.value = build.name;
    for (const [slot, select] of Object.entries(picks)) {
      select.querySelector('[data-unavailable-part]')?.remove();
      const id = build.parts[slot] ?? '';
      if (id && !Array.from(select.options).some(entry => entry.value === id)) {
        const unavailable = option(`Unverified part (${id})`, id);
        unavailable.dataset.unavailablePart = '';
        select.append(unavailable);
      }
      select.value = id;
    }
    renderLibrary();
    renderChecks();
  }

  function changePart(slot, id) {
    if (id) draft.parts[slot] = id;
    else delete draft.parts[slot];
    picks[slot].value = id;
    dirty = true;
    renderChecks();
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

  function renderCatalog() {
    const rows = searchBuildCatalog(search.value, filter.value);
    find('[data-catalog-count]').textContent = rows.length === 1 ? '1 part' : `${rows.length} parts`;
    catalog.replaceChildren(...rows.map(part => {
      const entry = make('article', '', 'pc-builder-product');
      const heading = make('h3', `${part.manufacturer} ${part.name}`);
      const model = make('p', part.model, 'pc-builder-model');
      const details = make('p', part.description);
      const links = make('div', '', 'pc-builder-product-links');
      links.append(link('Manufacturer specifications', part.source));
      const listings = part.retailer ? [part.retailer, ...(part.additionalListings ?? [])] : [];
      for (const listing of listings) links.append(link(`View at ${listing.name}`, listing.url));
      const use = make('button', 'Use in parts list', 'button secondary');
      use.type = 'button';
      use.setAttribute('aria-label', `Use ${part.manufacturer} ${part.name} in parts list`);
      use.addEventListener('click', () => {
        changePart(part.slot, part.id);
        say(`${part.name} selected for ${BUILD_SLOTS[part.slot].toLowerCase()}.`);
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
      return entry;
    }));
    if (!rows.length) catalog.append(make('p', 'No matches in this catalog. Try the exact part number or a shorter search.'));
  }

  function setMode(mode) {
    if (!MODES.includes(mode)) return;
    root.dataset.mode = mode;
    for (const button of modeButtons) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    inventoryPanel.hidden = mode !== 'upgrade';
    const panel = { build: form, replacement: catalogPanel, upgrade: inventoryPanel }[mode];
    find('.pc-builder-workspace').prepend(panel);
    find('[data-catalog-title]').textContent = mode === 'replacement' ? 'Replacement parts' : 'Parts catalog';
    renderInventoryComparison();
  }

  filter.append(option('All parts', ''));
  for (const [slot, label] of Object.entries(BUILD_SLOTS)) {
    filter.append(option(label, slot));
    const select = make('select');
    select.setAttribute('aria-label', label);
    select.append(option(slot === 'gpu' ? 'Use integrated graphics' : 'Choose a part', ''));
    for (const product of BUILD_CATALOG.filter(part => part.slot === slot)) {
      select.append(option(`${product.manufacturer} ${product.name}`, product.id));
    }
    const field = make('label', label);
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
    inventoryFields.append(installedLabel);
  }

  for (const button of modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  }
  search.addEventListener('input', renderCatalog);
  filter.addEventListener('change', renderCatalog);
  name.addEventListener('input', () => {
    dirty = true;
    renderChecks();
  });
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
    loadDraft(saveActiveBuild(createBuild(`${build.name.slice(0, 73)} copy`, build.parts)));
    say(`${draft.name} saved and selected for Interactive PC.`);
  }));
  find('[data-build-desktop]').hidden = typeof onOpenInteractivePC !== 'function';
  find('[data-build-desktop]').addEventListener('click', () => onOpenInteractivePC?.(readActiveBuild()));
  find('[data-build-review]').hidden = typeof onRequestReview !== 'function';
  find('[data-build-review]').addEventListener('click', () => keep(() => {
    const build = currentDraft();
    onRequestReview?.({ build, summary: summarizeBuild(build) });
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
    try {
      if (file.size > 128 * 1024) throw Error('Choose a PC Builder JSON file no larger than 128 KB.');
      const build = normalizeBuild(JSON.parse(await file.text()));
      loadDraft(createBuild(build.name, build.parts));
      say('Build imported as a new draft. Save to keep it in this browser.');
    } catch (error) {
      say(error instanceof SyntaxError ? 'This file is not valid PC Builder JSON.' : error.message);
    } finally {
      input.value = '';
    }
  });
  inventoryForm.addEventListener('submit', event => {
    event.preventDefault();
    keep(() => {
      const parts = Object.fromEntries(Object.entries(inventoryInputs).map(([slot, input]) => [slot, input.value]));
      const sources = Object.fromEntries(Object.entries(inventory.sources)
        .filter(([slot]) => parts[slot]?.trim() === inventory.parts[slot]));
      inventory = saveBuildInventory(parts, undefined, sources);
      say('Current inventory saved separately from your proposed build.');
      renderInventoryComparison();
    });
  });
  find('[data-inventory-use]').addEventListener('click', () => {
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

  const reportInput = find('[data-report-input]');
  const reportPreview = find('[data-report-preview]');
  const reportParts = find('[data-report-parts]');
  const reportApply = find('[data-report-apply]');
  function clearReport() {
    reportGeneration++;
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
    try {
      if (file.size > WINDOWS_REPORT_MAX_BYTES) throw Error('Choose a Windows System Information text export up to 8 MB.');
      const candidates = readWindowsReport(await file.arrayBuffer());
      if (generation === reportGeneration) reviewReport(candidates);
    } catch (error) {
      if (generation === reportGeneration) say(error.message || 'The selected report could not be read.');
    }
  });
  reportParts.addEventListener('change', () => {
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
    const parts = { ...inventory.parts };
    const sources = { ...inventory.sources };
    for (const select of selected) {
      parts[select.name] = select.value;
      sources[select.name] = WINDOWS_REPORT_SOURCE;
    }
    inventory = saveBuildInventory(parts, undefined, sources);
    for (const { name: slot } of selected) inventoryInputs[slot].value = inventory.parts[slot];
    clearReport();
    renderInventoryComparison();
    reportInput.focus();
    say('Selected component models saved to current inventory. Your proposed build is unchanged.');
  }));

  function refresh() {
    if (!dirty) loadDraft(readActiveBuild() ?? draft);
    else {
      renderLibrary();
      renderChecks();
    }
  }

  document.defaultView.addEventListener('storage', event => {
    if (event.key === BUILD_STORAGE_KEY) refresh();
  });
  loadDraft(draft);
  setMode('build');
  renderCatalog();
  if (readBuildLibrary().unreadable) say('Saved builds could not be read in this browser. You can still plan and export a build.');
  return { refresh };
}
