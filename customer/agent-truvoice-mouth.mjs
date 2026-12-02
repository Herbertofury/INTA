const sources = new Map([
  ['robby', {guid: '{C3B6C862-B278-11D0-B464-0080C7F5EE85}', length: 2616477,
    sha256: '3506e26875f530c0eeaa0035a1ffa30d036da6143735793f8a9a7a0dd0c05858'}],
  ['einstein', {guid: '{D9FBF85E-D067-46BF-93C2-0F38B4A7CE3C}', length: 438662,
    sha256: '98939041d021c5ee78f558eb5fe0df3cc50f1fb0ad123b46931323c22fbf9ca9'}],
]);
const sourceImages = new Map();

export function hasOriginalMouthImages(character, guid) {
  const source = sources.get(character);
  return Boolean(source && source.guid === guid);
}

// AgentMouthOverlay selection from Vivify's lipsync.ts (Kris Bennett, MIT).
// See assets/mascots/vendor/vivify/LICENSE.txt and Vivify ADR-0018.
export function truVoiceMouthType(height, width) {
  if (height <= 20) return 0; // Closed
  if (width <= 40) return 6; // Narrow
  if (width >= 60 && height >= 120) return 4;
  if (width >= 160 && height >= 60) return 3;
  if (width >= 130 && height >= 40) return 2;
  if (height <= 90) return 1;
  return 5; // Medium
}

const overlayKey = ({type, imageIndex, x, y}) => `${type}/${imageIndex}/${x}/${y}`;

async function decodeMouthSource(character, source) {
  const response = await fetch(new URL(`./assets/mascots/${character}/source.acs`, import.meta.url));
  if (!response.ok) throw new Error('The original mouth images are unavailable.');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== source.length) throw new Error('The original character size does not match.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join('') !== source.sha256) {
    throw new Error('The original character identity does not match.');
  }
  const {parseAcs} = await import('./assets/mascots/vendor/vivify/parse.js');
  const model = parseAcs(bytes);
  if (model.info.guid !== source.guid) throw new Error('The original ACS identifier does not match.');
  const images = new Map();
  for (const animation of model.animations) for (const frame of animation.frames) {
    for (const overlay of frame.mouth?.overlays ?? []) {
      if (overlay.replaceFlag) continue;
      const image = model.images[overlay.imageIndex];
      if (image?.rgba.length && !images.has(overlayKey(overlay))) images.set(overlayKey(overlay), image);
    }
  }
  return {width: model.info.width, height: model.info.height, images};
}

function getMouthSource(character, source) {
  if (!sourceImages.has(character)) {
    sourceImages.set(character, decodeMouthSource(character, source).catch(error => {
      sourceImages.delete(character);
      throw error;
    }));
  }
  return sourceImages.get(character);
}

function validEvent(event) {
  return Number.isFinite(event?.timeMs) && event.timeMs >= 0 && [event.height, event.width].every(
    value => Number.isInteger(value) && value >= 0 && value <= 255,
  );
}

export function mountTruVoiceMouth(sprites) {
  let currentFrame;
  let playback;

  function stop() {
    if (!playback) return;
    cancelAnimationFrame(playback.request);
    for (const {canvas} of playback.layers) canvas.remove();
    playback = undefined;
  }

  function paint(session) {
    const now = session.elapsed();
    while (session.events[session.index + 1]?.timeMs <= now) session.index++;
    const event = session.events[session.index];
    const type = event ? truVoiceMouthType(event.height, event.width) : 0;
    const overlay = currentFrame?.mouth?.overlays.find(item => item.type === type && !item.replaceFlag);
    const key = overlay ? overlayKey(overlay) : undefined;
    if (key === session.drawn) return;
    session.drawn = key;
    const image = session.source.images.get(key);
    for (const {canvas, context} of session.layers) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      canvas.hidden = !image;
      if (image) {
        context.putImageData(new ImageData(image.rgba, image.width, image.height), overlay.x, overlay.y);
        canvas.dataset.mouthType = String(type);
      }
    }
  }

  return {
    frame(frame) { currentFrame = frame; if (playback?.source) paint(playback); },
    play(character, guid, timeline, elapsed) {
      stop();
      const source = sources.get(character);
      const events = timeline.filter(validEvent);
      if (!hasOriginalMouthImages(character, guid) || !events.length) return;
      const session = {events, elapsed, index:-1, layers:[]};
      playback = session;
      void getMouthSource(character, source).then(images => {
        if (playback !== session) return;
        session.source = images;
        for (const sprite of sprites) {
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (!context) continue;
          canvas.className = 'companion-mouth-overlay';
          canvas.setAttribute('aria-hidden', 'true');
          canvas.width = images.width; canvas.height = images.height;
          canvas.hidden = true;
          Object.assign(canvas.style, {position:'absolute', inset:'0', pointerEvents:'none'});
          sprite.append(canvas);
          session.layers.push({canvas, context});
        }
        if (!session.layers.length) return;
        const tick = () => {
          if (playback !== session) return;
          paint(session);
          session.request = requestAnimationFrame(tick);
        };
        tick();
      }).catch(() => { if (playback === session) stop(); });
      return () => { if (playback === session) stop(); };
    },
  };
}
