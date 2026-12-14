const entry = new URL('./flagship/pc-anatomy/inspection.js', import.meta.url);
const credits = new URL('./flagship/pc-anatomy/credits.txt', import.meta.url);

export function mountHardwareInspection(host, {onSelect, parts, inWorkstation = false, onStatus}) {
  const doc = host.ownerDocument;
  const figure = doc.createElement('div');
  figure.className = 'hardware-inspection';
  figure.hidden = true;
  figure.innerHTML = `<div class="hardware-inspection-stage">
    <canvas aria-label="Rotatable PC Anatomy reference tower" role="img"></canvas>
    <div class="hardware-inspection-actions" role="group" aria-label="Rotate the reference tower">
      <button type="button" data-turn="-1" aria-label="Rotate tower left">↶</button>
      <button type="button" data-turn="1" aria-label="Rotate tower right">↷</button>
      <button type="button" data-overview>Reset view</button>
    </div>
    </div><p class="hardware-inspection-caption"><span>Drag to rotate · select a component to inspect</span>
    <a href="${credits.href}" target="_blank" rel="noopener">Model credits</a></p>`;
  host.append(figure);
  let inspection;
  let assembly;
  let selectedPart;
  let disposed = false;
  const routes = new Map(Object.entries(parts).map(([id, model]) => [model, id]));
  routes.set('ssd', routes.get('m2-ssd'));
  routes.set('pump', routes.get('radiator'));
  function load() {
    observer?.disconnect();
    onStatus?.('loading');
    const canvas = figure.querySelector('canvas');
    // The fallback illustration remains in place while the real mesh loads.
    // Unhide the canvas for measurement, while keeping it off the drawing surface.
    figure.hidden = false;
    figure.inert = true;
    figure.classList.add('hardware-inspection-loading');
    import(entry.href)
      .then(({createInspection}) => disposed ? undefined : createInspection(canvas, part => {
        const id = routes.get(part);
        if (id) onSelect(id);
      }, () => !disposed, {inWorkstation}))
      .then(async result => {
        if (disposed || !result) return;
        inspection = result;
        if (assembly) inspection.configure?.(assembly);
        if (selectedPart) inspection.focusPart(selectedPart);
        // A deferred Builder frame must not replace the loading state with an empty canvas.
        if (inspection.prepared) await inspection.prepared;
        if (disposed) return;
        figure.inert = false;
        figure.classList.remove('hardware-inspection-loading');
        host.classList.add('has-inspection');
        onStatus?.('ready');
      })
      .catch(error => {
        if (disposed) return;
        figure.hidden = true;
        onStatus?.('unavailable');
        console.warn("The 3D reference tower could not load.", error.message);
      });
  }
  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) load(); })
    : null;
  if (observer) observer.observe(host);
  else load();
  figure.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.turn) inspection?.rotate(Number(button.dataset.turn));
    if (button?.hasAttribute('data-overview')) inspection?.focusPart();
  });
  return {
    configure(value) { assembly = value; inspection?.configure?.(value); },
    select(part) {
      selectedPart = parts[part];
      inspection?.focusPart(selectedPart);
    },
    destroy() {
      disposed = true;
      observer?.disconnect();
      inspection?.dispose();
      host.classList.remove('has-inspection');
      figure.remove();
    },
  };
}
