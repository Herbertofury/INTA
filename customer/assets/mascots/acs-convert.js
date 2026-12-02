/* Original INTA adapter for the MIT-licensed vivify ACS reader. No executable
 * character code runs: ACS is read as binary image, sound and animation data. */
import { parseAcs } from './vendor/vivify/parse.js';
import { browserWav } from './wav-pcm.js';

export function convertAcs(input) {
  const bytes = input instanceof Uint8Array ? Uint8Array.from(input) : new Uint8Array(input);
  if (bytes.length < 40 || bytes.length > 16 * 1024 * 1024) throw new Error('Choose an ACS character between 40 bytes and 16 MB.');
  const model = parseAcs(bytes);
  const { width, height } = model.info;
  if (!width || !height || width > 512 || height > 512) throw new Error('This character is too large for the website.');
  const cells = [], cache = new Map(), animations = Object.create(null);
  let frameCount = 0, overlayCount = 0;
  for (const animation of model.animations) {
    if (!animation.frames.length) continue;
    const frames = animation.frames.map(frame => {
      if (++frameCount > 50000) throw new Error('The character contains too many frames.');
      const key = JSON.stringify(frame.images);
      let index = cache.get(key);
      if (index === undefined) { index = cells.length; cache.set(key, index); cells.push(frame.images); }
      const out = { duration: frame.durationMs, cell: index };
      if (frame.soundIndex !== undefined) out.sound = String(frame.soundIndex + 1);
      if (frame.exitFrame !== undefined) out.exitBranch = frame.exitFrame;
      if (frame.branches.length) out.branching = { branches: frame.branches.map(b => ({ frameIndex: b.frameIndex, weight: b.probability })) };
      // Preserve authored mouth metadata for future voice providers. Browser
      // speech has no reliable phoneme timeline; we do not fake lip-sync.
      if (frame.mouth) { out.mouth = frame.mouth; overlayCount += frame.mouth.overlays.length; }
      if (!frame.images.length) out.holdPrevious = true;
      return out;
    });
    animations[animation.name] = { frames, returnAnimation: animation.returnAnimation, transitionType: animation.transitionType };
  }
  if (!frameCount) throw new Error('This character has no playable animations.');
  let compositePixels=0;
  for(const refs of cells) for(const ref of refs) {
    const image=model.images[ref.imageIndex];if(!image)throw new Error('Character references a missing image.');
    const clippedWidth=Math.max(0,Math.min(image.width,width-ref.x)-Math.max(0,-ref.x));
    const clippedHeight=Math.max(0,Math.min(image.height,height-ref.y)-Math.max(0,-ref.y));
    if((compositePixels+=clippedWidth*clippedHeight)>128*1024*1024)throw new Error('ACS compositing work limit exceeded.');
  }
  const columns = Math.max(1, Math.floor(2048 / width)), rows = Math.ceil(cells.length / columns);
  const mapWidth = Math.min(columns, cells.length) * width, mapHeight = rows * height;
  if (mapWidth * mapHeight > 32 * 1024 * 1024) throw new Error('The character needs more texture memory than the website allows.');
  const rgba = new Uint8ClampedArray(mapWidth * mapHeight * 4);
  const painted = new Uint8Array(cells.length);
  cells.forEach((refs, index) => {
    const ox = (index % columns) * width, oy = Math.floor(index / columns) * height;
    // ACS stores frame layers front-to-back. Paint the background first.
    // Drawing in file order puts the chair/body over the eyes and mouth.
    for (let layer = refs.length - 1; layer >= 0; layer--) {
      const ref = refs[layer];
      const image = model.images[ref.imageIndex];
      if (!image) throw new Error('Character frame references a missing image.');
      for (let y = Math.max(0,-ref.y); y < Math.min(image.height,height-ref.y); y++) for (let x = Math.max(0,-ref.x); x < Math.min(image.width,width-ref.x); x++) {
        const dx = x + ref.x, dy = y + ref.y;
        if (dx < 0 || dy < 0 || dx >= width || dy >= height) continue;
        const src = (y * image.width + x) * 4;
        if (!image.rgba[src + 3]) continue;
        painted[index] = 1;
        const dst = ((oy + dy) * mapWidth + ox + dx) * 4;
        rgba.set(image.rgba.subarray(src, src + 4), dst);
      }
    }
  });
  for (const animation of Object.values(animations)) for (const frame of animation.frames) {
    // A referenced but fully transparent cell is also a hold, not a blink.
    if (!painted[frame.cell]) frame.holdPrevious = true;
    frame.images = frame.holdPrevious ? [] : [[(frame.cell % columns) * width, Math.floor(frame.cell / columns) * height]];
    delete frame.cell;
  }
  const sounds = Object.create(null);
  let decodedAudioBytes = 0;
  model.sounds.forEach((sound, i) => { const wav = browserWav(sound.wav); if ((decodedAudioBytes += wav.length) > 32 * 1024 * 1024) throw new Error("ACS decoded audio memory limit exceeded"); sounds[String(i + 1)] = wav; });
  const data = { framesize: [width, height], overlayCount: 1, animations, states: model.states, balloon: model.balloon, voice: model.voice, acs: { guid: model.info.guid, name: model.info.name, sourceImages: model.images.length, sourceFrames: frameCount, mouthOverlays: overlayCount, format: 'Microsoft Agent 2.0 ACS' } };
  return { data, sounds, rgba, width: mapWidth, height: mapHeight };
}
