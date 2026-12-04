import * as THREE from 'three/webgpu';

const minimum = 87.5;
const maximum = 108;
const tuningStep = 0.2;
const setting = 'inta:free-roam:radio';
const stationDatabase = 'inta-free-roam-radio';
const initial = { frequency: minimum, volume: 0.42, on: false, presets: [null, null, null, null, null], shuffle: false };
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const reception = (station, tuning) => {
  const strength = clamp(1 - Math.abs(station - tuning) / tuningStep, 0, 1);
  return strength > 0.9 ? 1 : strength < 0.1 ? 0 : strength;
};

function streamUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function loadPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(setting));
    if (!saved || !Array.isArray(saved.presets)) return {...initial};
    return {
      frequency: Number.isFinite(saved.frequency) ? clamp(saved.frequency, minimum, maximum) : minimum,
      volume: Number.isFinite(saved.volume) ? clamp(saved.volume, 0, 1) : initial.volume,
      on: saved.on === true,
      shuffle: saved.shuffle === true,
      presets: Array.from({length: 5}, (_, index) => Number.isFinite(saved.presets[index])
        ? clamp(saved.presets[index], minimum, maximum) : null),
    };
  } catch {
    return {...initial};
  }
}

function openTrackLibrary() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(stationDatabase, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', {autoIncrement:true});
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function storeTracks(database, records) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('tracks', 'readwrite');
    const store = transaction.objectStore('tracks');
    for (const record of records) store.add(record);
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}

export function installRadio(game, vehicle, noiseSrc, status) {
  const preferences = loadPreferences();
  const dashboard = document.querySelector('[data-inta-radio-dialog]');
  const toggleButton = document.querySelector('[data-inta-radio]');
  const power = dashboard.querySelector('[data-radio-power]');
  const tuning = dashboard.querySelector('[data-radio-tuning]');
  const volume = dashboard.querySelector('[data-radio-volume]');
  const readout = dashboard.querySelector('[data-radio-readout]');
  const tuneOutput = dashboard.querySelector('[data-radio-frequency]');
  const shuffle = dashboard.querySelector('[data-radio-shuffle]');
  const importInput = dashboard.querySelector('[data-radio-files]');
  const libraryStatus = dashboard.querySelector('[data-radio-library-status]');
  const streamForm = dashboard.querySelector('[data-radio-stream]');
  const seekBack = dashboard.querySelector('[data-radio-seek-back]');
  const seekForward = dashboard.querySelector('[data-radio-seek-forward]');
  const nextButton = dashboard.querySelector('[data-radio-next]');
  const previousButton = dashboard.querySelector('[data-radio-previous]');
  const memoryButtons = [...dashboard.querySelectorAll('[data-radio-preset]')];
  const sound = new Audio();
  sound.crossOrigin = 'anonymous';
  const noise = new Audio();
  noise.loop = true;
  noise.preload = 'none';
  sound.preload = 'none';
  if (noiseSrc) noise.src = noiseSrc;
  const relative = new THREE.Vector3();
  let nodes;
  let activeStation;
  let playable = false;
  let powerAvailable = false;
  const stations = [];
  let library;

  function loadTracks(records) {
    for (const {frequency, file, stream, name} of records) {
      if (!Number.isFinite(frequency) || frequency < minimum || frequency > maximum) continue;
      const address = streamUrl(stream);
      if (!(file instanceof Blob) && !address) continue;
      let station = stations.find(item => item.frequency === frequency);
      if (!station) {
        station = {frequency, tracks:[], index:0};
        stations.push(station);
      }
      if (address) station.tracks.push({name,url:address,remote:true});
      else station.tracks.push({name:file.name || 'Local audio',url:URL.createObjectURL(file),remote:false});
    }
    updateStation();
    updateControls();
  }

  function initializeLibrary() {
    library ??= openTrackLibrary().then(database => {
      return new Promise((resolve, reject) => {
        const request = database.transaction('tracks').objectStore('tracks').getAll();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          loadTracks(request.result);
          resolve(database);
        };
      });
    }).catch(() => {
      libraryStatus.textContent = 'Local storage is unavailable. Added tracks will play for this drive.';
      return null;
    });
    return library;
  }

  function updateControls() {
    power.textContent = preferences.on ? 'Power off' : 'Power on';
    power.setAttribute('aria-pressed', String(preferences.on));
    tuning.value = preferences.frequency;
    volume.value = preferences.volume;
    tuneOutput.textContent = `${preferences.frequency.toFixed(1)} MHz`;
    const track = activeStation?.tracks[activeStation.index];
    if (!powerAvailable) readout.textContent = 'Turn the ignition to accessory or run.';
    else if (!preferences.on) readout.textContent = 'Radio off';
    else if (track) readout.textContent = track.name;
    else readout.textContent = 'No station at this frequency. Add your own tracks to create one.';
    previousButton.disabled = nextButton.disabled = !track || activeStation.tracks.length < 2;
    seekBack.disabled = !stations.some(station => station.frequency < preferences.frequency - 0.01);
    seekForward.disabled = !stations.some(station => station.frequency > preferences.frequency + 0.01);
    shuffle.checked = preferences.shuffle;
    memoryButtons.forEach(button => {
      const frequency = preferences.presets[Number(button.dataset.radioPreset)];
      button.title = frequency === null ? 'Empty preset' : `${frequency.toFixed(1)} MHz`;
      button.setAttribute('aria-label', `Preset ${Number(button.dataset.radioPreset) + 1}, ${button.title}`);
    });
  }

  function unlock() {
    if (!nodes) {
      const context = new AudioContext();
      const listener = context.createPanner();
      listener.distanceModel = 'inverse';
      listener.refDistance = 1.8;
      listener.maxDistance = 35;
      listener.panningModel = 'HRTF';
      listener.rolloffFactor = 1.6;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      const signal = context.createGain();
      const staticNoise = context.createGain();
      signal.gain.value = staticNoise.gain.value = 0;
      context.createMediaElementSource(sound).connect(signal);
      context.createMediaElementSource(noise).connect(staticNoise);
      signal.connect(filter);
      staticNoise.connect(filter);
      filter.connect(listener).connect(context.destination);
      nodes = {context, listener, filter, signal, staticNoise};
    }
    if (nodes.context.state !== 'running') nodes.context.resume().catch(() => {});
  }

  function pause() {
    playable = false;
    sound.pause();
    noise.pause();
  }

  function playTrack() {
    const track = activeStation?.tracks[activeStation.index];
    if (!track) {
      sound.pause();
      sound.removeAttribute('src');
    } else {
      sound.src = track.url;
      if (playable) sound.play().catch(() => {});
    }
    updateControls();
  }

  function switchTrack(direction) {
    if (!activeStation) return;
    const count = activeStation.tracks.length;
    if (preferences.shuffle && count > 1) {
      const offset = 1 + Math.floor(Math.random() * (count - 1));
      activeStation.index = (activeStation.index + offset) % count;
    } else {
      activeStation.index = (activeStation.index + direction + count) % count;
    }
    playTrack();
  }

  function updateStation() {
    const candidate = stations.reduce((best, station) => {
      const offset = Math.abs(station.frequency - preferences.frequency);
      return reception(station.frequency,preferences.frequency) > 0 && (!best || offset < Math.abs(best.frequency - preferences.frequency)) ? station : best;
    }, null);
    if (candidate !== activeStation) {
      activeStation = candidate;
      playTrack();
    }
  }

  function save() {
    localStorage.setItem(setting, JSON.stringify(preferences));
    updateStation();
    updateControls();
  }

  function frequency(value) {
    unlock();
    preferences.frequency = Math.round(clamp(value, minimum, maximum) * 10) / 10;
    save();
  }
  function toggle() {
    unlock();
    preferences.on = !preferences.on;
    if (!preferences.on) pause();
    save();
    if (!powerAvailable) status.textContent = 'The radio needs accessory power.';
  }
  function preset(index, store = false) {
    unlock();
    if (store) {
      preferences.presets[index] = activeStation?.frequency ?? preferences.frequency;
      save();
    } else if (preferences.presets[index] !== null) {
      frequency(preferences.presets[index]);
    }
  }

  async function addTracks(tracks) {
    const database = await initializeLibrary();
    loadTracks(tracks);
    if (!database) return;
    try {
      await storeTracks(database, tracks);
      libraryStatus.textContent = 'Tracks saved on this device.';
    } catch {
      libraryStatus.textContent = 'These tracks are available for this drive. Local storage could not save them.';
    }
  }

  function seek(direction) {
    const choices = stations.filter(station => direction * (station.frequency - preferences.frequency) > 0.01);
    choices.sort((a,b) => direction * (a.frequency - b.frequency));
    if (choices.length) frequency(choices[0].frequency);
  }

  power.addEventListener('click', toggle);
  tuning.addEventListener('input', () => frequency(Number(tuning.value)));
  volume.addEventListener('input', () => {
    unlock();
    preferences.volume = Number(volume.value);
    save();
  });
  shuffle.addEventListener('change', () => {
    preferences.shuffle = shuffle.checked;
    save();
  });
  for (const button of memoryButtons) button.addEventListener('click', event => {
    preset(Number(button.dataset.radioPreset), event.shiftKey || dashboard.querySelector('[data-radio-store]').checked);
  });
  nextButton.addEventListener('click', () => switchTrack(1));
  previousButton.addEventListener('click', () => switchTrack(-1));
  seekBack.addEventListener('click', () => seek(-1));
  seekForward.addEventListener('click', () => seek(1));
  sound.addEventListener('ended', () => switchTrack(1));
  sound.addEventListener('error', () => {
    const track = activeStation?.tracks[activeStation.index];
    readout.textContent = track?.remote ? 'Station unavailable. Check the direct HTTPS audio stream or try another station.' :
      'This track could not be played by your browser.';
  });
  importInput.addEventListener('change', async () => {
    const tracks = [...importInput.files].map(file => ({frequency:preferences.frequency, file}));
    if (!tracks.length) return;
    importInput.value = '';
    await addTracks(tracks);
  });
  streamForm.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = new FormData(streamForm);
    const stream = streamUrl(fields.get('url'));
    if (!stream) {
      libraryStatus.textContent = 'Enter a direct HTTPS audio stream URL.';
      return;
    }
    const name = String(fields.get('name')).trim();
    if (!name) return;
    await addTracks([{frequency:preferences.frequency, stream, name}]);
    streamForm.reset();
  });
  toggleButton.addEventListener('click', () => {
    unlock();
    updateControls();
    dashboard.showModal();
    game.intaRadioOpen = true;
    initializeLibrary();
    window.dispatchEvent(new CustomEvent('inta-radio-panel', {detail:true}));
  });
  dashboard.addEventListener('close', () => {
    game.intaRadioOpen = false;
    window.dispatchEvent(new CustomEvent('inta-radio-panel', {detail:false}));
    toggleButton.focus({preventScroll:true});
  });
  window.addEventListener('pagehide', event => {
    pause();
    if (!event.persisted) for (const station of stations) for (const track of station.tracks) {
      if (!track.remote) URL.revokeObjectURL(track.url);
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  return {
    toggle,
    pause,
    preset,
    tune: direction => frequency(preferences.frequency + direction * tuningStep),
    adjustVolume: direction => {
      unlock();
      preferences.volume = clamp(preferences.volume + direction * 0.1, 0, 1);
      save();
    },
    update(available, doorsOpen) {
      if (powerAvailable !== available) {
        powerAvailable = available;
        updateControls();
      }
      const shouldPlay = Boolean(nodes && available && preferences.on && !game.audio.mute.active && !document.hidden);
      if (playable !== shouldPlay) {
        if (!shouldPlay) pause();
        else {
          playable = true;
          initializeLibrary();
          if (activeStation) sound.play().catch(() => {});
          if (noiseSrc) noise.play().catch(() => {});
        }
      }
      if (playable) {
        const camera = game.view.camera;
        relative.copy(vehicle.position);
        relative.y += 0.54;
        camera.worldToLocal(relative);
        const now = nodes.context.currentTime;
        nodes.listener.positionX.setTargetAtTime(relative.x, now, 0.03);
        nodes.listener.positionY.setTargetAtTime(relative.y, now, 0.03);
        nodes.listener.positionZ.setTargetAtTime(relative.z, now, 0.03);
        nodes.filter.frequency.setTargetAtTime(relative.length() < 1.6 || doorsOpen ? 17800 : 1250, now, 0.12);
        const signal = activeStation && sound.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ?
          reception(activeStation.frequency,preferences.frequency) : 0;
        nodes.signal.gain.setTargetAtTime(preferences.volume * signal, now, 0.1);
        nodes.staticNoise.gain.setTargetAtTime(preferences.volume * (1 - signal) * 0.21, now, 0.1);
      }
      return preferences;
    },
    describe: () => ({
      frequency:preferences.frequency, volume:preferences.volume, on:preferences.on,
      signal:activeStation?.frequency ?? null,
      playing:!sound.paused && sound.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA,
    }),
  };
}
