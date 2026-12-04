import {mountAnatomy} from './pc-anatomy.mjs';
import {BUILD_CHANGE_EVENT, BUILD_STORAGE_KEY, readActiveBuild} from './build-config.mjs';
import {BUILD_SLOTS, getBuildPart} from './pc-builder-catalog.mjs';

const FAULT_PARTS = Object.freeze({
  motherboard: {name: 'Motherboard', disconnect: 'Remove board', repair: 'Install board'},
  cpu: {name: 'Processor', disconnect: 'Remove processor', repair: 'Reseat processor'},
  gpu: {name: 'Graphics card', disconnect: 'Remove graphics card', repair: 'Reseat graphics card'},
  displayCable: {name: 'Display cable', disconnect: 'Unplug display cable', repair: 'Reconnect display cable'},
  dimm: {name: 'One memory module', disconnect: 'Remove one module', repair: 'Install module'},
  powerSupply: {name: 'Power supply', disconnect: 'Disconnect power', repair: 'Reconnect power'},
  memory: {name: 'Memory', disconnect: 'Unseat all memory', repair: 'Reseat memory'},
  bootStorage: {name: 'Boot drive', disconnect: 'Disconnect boot drive', repair: 'Reconnect boot drive'},
  cooler: {name: 'Cooling', disconnect: 'Disconnect cooling', repair: 'Restore cooling'},
});

const PART_IDS = Object.keys(FAULT_PARTS);
const INITIAL_MACHINE = {stage: 'off', heat: 0, disconnected: []};
const THROTTLE_HEAT = 2;
const SHUTDOWN_HEAT = 3;

const STAGE_MESSAGES = {
  off: 'Simulated PC is off. Start it to run a power-on self-test (POST).',
  'no-power': 'No power on the last check. The simulated PC could not begin POST.',
  'no-post': 'No POST on the last start. The simulated PC had power but could not initialize memory.',
  'incomplete-board': 'No POST. The selected build needs a motherboard and processor.',
  'no-boot-device': 'POST passed. No boot drive was found.',
  'memory-interrupted': 'The running simulation stopped when its memory was disconnected.',
  'storage-interrupted': 'The running simulation lost access to its boot drive.',
  'thermal-shutdown': 'Thermal shutdown stopped the simulation.',
  running: 'POST passed. The modeled boot drive is available and the simulation is running.',
};

const HEAT_MESSAGES = ['Normal heat', 'Heat rising', 'High heat', 'Shutdown heat'];
const MONITOR_MESSAGES = {
  'no-power': 'No power',
  'no-post': 'Memory failed POST',
  'incomplete-board': 'Motherboard or processor missing',
  'no-boot-device': 'No boot drive found',
  'memory-interrupted': 'Memory disconnected during operation',
  'storage-interrupted': 'Boot drive disconnected during operation',
  'thermal-shutdown': 'Thermal shutdown',
};

/**
 * One session, one simulated machine. Missing slots come from the starting
 * build snapshot. Disconnections and the last undo step belong to this session.
 */
export function createPCFaultExperiment({missing = [], modules = 2} = {}) {
  const missingSlots = new Set(missing);
  let machine = INITIAL_MACHINE;
  let previous = null;

  function unavailable(part) {
    return missingSlots.has(part) || machine.disconnected.includes(part);
  }

  function bootStage() {
    if (unavailable('powerSupply')) return 'no-power';
    if (machine.heat >= SHUTDOWN_HEAT) return 'thermal-shutdown';
    if (unavailable('motherboard') || unavailable('cpu')) return 'incomplete-board';
    if (unavailable('memory') || (modules === 1 && unavailable('dimm'))) return 'no-post';
    if (unavailable('bootStorage')) return 'no-boot-device';
    return 'running';
  }

  function update(next) {
    if (next.stage === machine.stage && next.heat === machine.heat && next.disconnected === machine.disconnected) return false;
    previous = machine;
    machine = next;
    return true;
  }

  function changeConnection(part, disconnect) {
    if (!Object.hasOwn(FAULT_PARTS, part) || missingSlots.has(part) || unavailable(part) === disconnect) return false;
    let {stage} = machine;
    if (disconnect && stage !== 'off') {
      if (part === 'powerSupply') stage = 'no-power';
      else if (part === 'cpu' || part === 'motherboard') stage = 'incomplete-board';
      else if (stage === 'running' && (part === 'memory' || (part === 'dimm' && modules === 1))) stage = 'memory-interrupted';
      else if (stage === 'running' && part === 'bootStorage') stage = 'storage-interrupted';
    }
    const disconnected = disconnect ? [...machine.disconnected, part] : machine.disconnected.filter(id => id !== part);
    return update({...machine, stage, disconnected});
  }

  function dispatch(action, part) {
    switch (action) {
      case 'disconnect': return changeConnection(part, true);
      case 'repair': return changeConnection(part, false);
      case 'start': return update({...machine, stage: bootStage()});
      case 'power-off': return update({...machine, stage: 'off'});
      case 'thermal-step': {
        const heating = machine.stage === 'running' && unavailable('cooler');
        const heat = heating ? Math.min(SHUTDOWN_HEAT, machine.heat + 1) : Math.max(0, machine.heat - 1);
        const stage = heating && heat === SHUTDOWN_HEAT ? 'thermal-shutdown' : machine.stage;
        return update({...machine, heat, stage});
      }
      case 'reset':
        if (machine.stage === 'off' && !machine.heat && !machine.disconnected.length) return false;
        return update(INITIAL_MACHINE);
      case 'undo':
        if (!previous) return false;
        machine = previous;
        previous = null;
        return true;
      default: return false;
    }
  }

  function getState() {
    const {stage, heat, disconnected} = machine;
    return {
      stage,
      heat,
      disconnected: [...disconnected],
      throttled: stage === 'running' && heat >= THROTTLE_HEAT,
      canUndo: previous !== null,
    };
  }

  return {dispatch, getState};
}

function snapshotBuild(build) {
  const selected = build?.parts ?? {};
  const missing = build ? Object.keys(BUILD_SLOTS).filter(id => !selected[id]) : [];
  const memory = getBuildPart(selected.memory)?.specs;
  const modules = build ? memory?.modules : 2;
  if (build && !modules) missing.push('dimm');
  const capacity = build ? memory?.capacity : 16;
  const integrated = Boolean(getBuildPart(selected.cpu)?.specs?.integratedGraphics && getBuildPart(selected.motherboard)?.specs?.integratedGraphicsOutput);
  const models = Object.fromEntries(PART_IDS.map(id => {
    const model = getBuildPart(selected[id]);
    const label = model?.slot === id ? `${model.manufacturer} ${model.name}` : selected[id] ? 'Unverified model' : '';
    return [id, label];
  }));
  const key = build ? JSON.stringify([build.id, build.name, ...Object.keys(BUILD_SLOTS).map(id => selected[id])]) : '';
  return {build, modules, capacity, integrated, name: build?.name || 'Demo tower', models, missing, key};
}

const STEP_MESSAGES = {
  'power-off': 'Powered off.',
  'thermal-step': 'Advanced one thermal step.',
  reset: 'Experiment reset.',
  undo: 'Last experiment step undone.',
};

export function mountPCFaults(root, {onOverlayChange = () => {}, onStateChange = () => {}} = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const panel = doc.createElement('section');
  const entry = doc.createElement('button');
  const screen = root.querySelector('.ws-screen');
  const id = `${root.id}-pc-faults`;
  const overlay = doc.createElement('section');
  overlay.className = 'ws-fault-overlay';
  overlay.setAttribute('aria-labelledby', `${id}-monitor`);
  overlay.hidden = true;
  overlay.innerHTML = `<h3 id="${id}-monitor">Simulated monitor</h3><p></p>`;
  const monitorStatus = overlay.querySelector('p');
  entry.type = 'button';
  entry.className = 'ws-fault-entry';
  entry.textContent = 'Simulate hardware faults';
  entry.setAttribute('aria-controls', id);
  entry.setAttribute('aria-expanded', 'false');
  panel.id = id;
  panel.className = 'ws-faults';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', `${id}-title`);
  panel.innerHTML = `
    <h3 id="${id}-title" tabindex="-1">Hardware fault simulation</h3>
    <p>Practice on a virtual PC. The model covers power, display, POST, boot storage and cooling. Your computer, desktop apps, guest systems and saved builds are separate from this exercise.</p>
    <p data-fault-build></p><div data-fault-anatomy></div>
    <p data-fault-missing hidden>Select any missing parts in <a href="#pc-builder">PC Builder</a> and reopen the simulation.</p>
    <ul class="ws-fault-parts" role="list" aria-label="Simulated hardware">
      ${PART_IDS.map(part => `
        <li data-fault-part="${part}">
          <div><strong>${FAULT_PARTS[part].name}</strong><div data-fault-part-state></div></div>
          <button type="button" data-fault-action="disconnect"></button>
        </li>`).join('')}
    </ul>
    <p>Start or restart the simulation after a repair to check the result.</p>
    <div class="ws-fault-actions">
      <button type="button" data-fault-action="start" title="Test simulated power, POST and boot storage">Start or restart simulation</button>
      <button type="button" data-fault-action="power-off">Power off simulation</button>
      <button type="button" data-fault-action="thermal-step" aria-describedby="${id}-thermal">Advance thermal step</button>
      <button type="button" data-fault-action="undo">Undo last step</button>
      <button type="button" data-fault-action="reset" title="Clear simulated faults and return to a powered-off PC">Reset experiment</button>
    </div>
    <p id="${id}-thermal">Heat rises one level per step while running without cooling. The model throttles after two steps and shuts down after three. With cooling or power off, each step lowers heat by one level.</p>
    <p class="ws-feedback" data-fault-result role="status" aria-atomic="true"></p>
    <button type="button" data-fault-action="exit" title="Discard this experiment">Exit simulation</button>`;
  const heading = panel.querySelector('h3');
  const buildLabel = panel.querySelector('[data-fault-build]');
  const result = panel.querySelector('[data-fault-result]');
  const partRows = [...panel.querySelectorAll('[data-fault-part]')];
  let anatomy = null;
  let experiment = null;
  let selection = null;
  let simulatedOff = false;

  function renderMonitor(stage) {
    const detached = experiment?.getState().disconnected || [];
    const unavailable = id => selection?.missing.includes(id) || detached.includes(id);
    const noDisplay = stage === 'running' && (unavailable('displayCable') || (unavailable('gpu') && !selection.integrated));
    const message = noDisplay ? 'No display signal. Check the cable and graphics path.' :
      (experiment && simulatedOff && stage === 'off' ? 'Computer powered off' : MONITOR_MESSAGES[stage]);
    const blocked = Boolean(message);
    const changed = overlay.hidden === blocked;
    monitorStatus.textContent = message || '';
    overlay.hidden = !blocked;
    screen.toggleAttribute('data-ws-fault-blocked', blocked);
    if (changed) onOverlayChange(blocked);
  }

  function renderBuildLabel(latest) {
    const description = `Starting build: ${selection.name}.`;
    buildLabel.textContent = selection.key === latest.key
      ? description
      : `${description} Reopen the simulation to use the current PC Builder selection.`;
  }

  function render(message = '') {
    const {stage, heat, disconnected, throttled, canUndo} = experiment.getState();
    for (const row of partRows) {
      const part = row.dataset.faultPart;
      const missing = selection.missing.includes(part);
      const detached = disconnected.includes(part);
      const model = selection.models[part];
      const button = row.querySelector('button');
      const state = missing ? 'No part selected' : detached ? 'Disconnected' : 'Connected';
      row.querySelector('[data-fault-part-state]').textContent = model ? `${model} · ${state}` : state;
      button.hidden = missing;
      button.dataset.faultAction = detached ? 'repair' : 'disconnect';
      button.textContent = FAULT_PARTS[part][button.dataset.faultAction];
    }
    panel.querySelector('[data-fault-action="power-off"]').setAttribute('aria-disabled', String(stage === 'off'));
    panel.querySelector('[data-fault-action="undo"]').setAttribute('aria-disabled', String(!canUndo));
    panel.querySelector('[data-fault-action="reset"]').setAttribute('aria-disabled', String(stage === 'off' && !heat && !disconnected.length));
    const canHeat = stage === 'running' && (selection.missing.includes('cooler') || disconnected.includes('cooler'));
    panel.querySelector('[data-fault-action="thermal-step"]').setAttribute('aria-disabled', String(!canHeat && heat === 0));
    const temperature = throttled ? 'High heat. Performance is throttled.' : `${HEAT_MESSAGES[heat]}.`;
    const count = disconnected.includes('memory') ? 0 : Math.max(0, (selection.modules || 0) - Number(disconnected.includes('dimm')));
    const memory = selection.modules ? `Memory installed: ${count} of ${selection.modules} modules (${selection.capacity * count / selection.modules} GB).` : '';
    anatomy?.update({build:selection.build, disconnected});
    result.textContent = [message, STAGE_MESSAGES[stage], memory, temperature].filter(Boolean).join(' ');
    renderMonitor(stage);
    onStateChange(experiment.getState());
  }

  function begin() {
    if (experiment) return;
    selection = snapshotBuild(readActiveBuild());
    experiment = createPCFaultExperiment(selection);
    panel.querySelector('[data-fault-missing]').hidden = !selection.missing.length;
    renderBuildLabel(selection);
  }

  function toggle() {
    if (!panel.hidden) {
      anatomy?.destroy();
      anatomy = null;
      experiment = null;
      selection = null;
      simulatedOff = false;
      panel.hidden = true;
      renderMonitor('off');
      onStateChange(null);
      entry.textContent = 'Simulate hardware faults';
      entry.setAttribute('aria-expanded', 'false');
      entry.focus();
      return;
    }
    begin();
    anatomy = mountAnatomy(panel.querySelector('[data-fault-anatomy]'), {build:selection.build});
    panel.hidden = false;
    entry.textContent = 'Exit hardware simulation';
    entry.setAttribute('aria-expanded', 'true');
    renderBuildLabel(selection);
    render();
    heading.focus();
  }

  function onAction(event) {
    const button = event.target.closest('[data-fault-action]');
    if (!button || !experiment || button.getAttribute('aria-disabled') === 'true') return;
    const action = button.dataset.faultAction;
    if (action === 'exit') {
      toggle();
      return;
    }
    const part = button.closest('[data-fault-part]')?.dataset.faultPart;
    if (action === 'power-off') simulatedOff = true;
    else if (action === 'reset' || action === 'start') simulatedOff = false;
    if (!experiment.dispatch(action, part) && action !== 'start') return;
    const message = part ? `${FAULT_PARTS[part].name} ${action === 'repair' ? 'restored' : 'disconnected'}.` : STEP_MESSAGES[action];
    render(message || 'Ran simulated power and boot checks.');
  }

  function onBuildChange(event) {
    if (event.type === 'storage' && event.key !== null && event.key !== BUILD_STORAGE_KEY) return;
    if (experiment) renderBuildLabel(snapshotBuild(readActiveBuild()));
  }

  entry.addEventListener('click', toggle);
  panel.addEventListener('click', onAction);
  win.addEventListener(BUILD_CHANGE_EVENT, onBuildChange);
  win.addEventListener('storage', onBuildChange);
  (root.querySelector('[data-ws-fault-entry]') || root.querySelector('.ws-header-actions')).append(entry);
  const tools = root.querySelector('[data-ws-fault-tools]');
  if (tools) tools.append(panel);
  else root.querySelector('.ws-layout').before(panel);
  screen.append(overlay);

  return {
    state: () => experiment?.getState() || null,
    togglePart(part) {
      begin();
      if (experiment.getState().stage === 'off' && !simulatedOff) experiment.dispatch('start');
      const repair = experiment.getState().disconnected.includes(part);
      if (!experiment.dispatch(repair ? 'repair' : 'disconnect', part)) return false;
      if (repair && !simulatedOff && experiment.getState().stage !== 'running') experiment.dispatch('start');
      render(`${FAULT_PARTS[part].name} ${repair ? 'reconnected' : 'disconnected'}.`);
      return true;
    },
    togglePower() {
      const stage = experiment?.getState().stage;
      if (!stage || (stage !== 'off' && stage !== 'no-power')) {
        begin();
        simulatedOff = true;
        experiment.dispatch('power-off');
      } else {
        simulatedOff = false;
        experiment.dispatch('start');
      }
      render();
    },
    destroy() {
      anatomy?.destroy();
      win.removeEventListener(BUILD_CHANGE_EVENT, onBuildChange);
      win.removeEventListener('storage', onBuildChange);
      entry.removeEventListener('click', toggle);
      panel.removeEventListener('click', onAction);
      experiment = null;
      selection = null;
      renderMonitor('off');
      overlay.remove();
      panel.remove();
      entry.remove();
    },
  };
}
