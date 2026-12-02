const MAX_WAVE_BYTES = 8 * 1024 * 1024;
const MAX_WAVE_CHUNKS = 256;
const SND_LOOP = 0x0008;
const SND_NOSTOP = 0x0010;

function decodeWave(context, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 44 || bytes.length > MAX_WAVE_BYTES) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = view.getUint32(4, true) + 8;
  const trailingPad = bytes.length - end;
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645 || // RIFF, WAVE
      end < 44 || trailingPad < 0 || trailingPad > 1) return null;

  let sampleRate = 0;
  let sampleOffset = 0;
  let sampleCount = 0;
  let offset = 12;
  let chunks = 0;
  while (offset < end) {
    if (++chunks > MAX_WAVE_CHUNKS || end - offset < 8) return null;
    const tag = view.getUint32(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    const chunkEnd = body + size;
    const hasOddSize = Boolean(size & 1);
    if (chunkEnd > end) return null;
    // Some original samples omit the final odd-byte pad from the RIFF size.
    const nextChunk = chunkEnd === end ? end : chunkEnd + Number(hasOddSize);
    if (trailingPad && nextChunk === end && (chunkEnd !== end || !hasOddSize)) return null;

    if (tag === 0x666d7420) { // fmt
      if (sampleRate || size < 16 || view.getUint16(body, true) !== 1 ||
          view.getUint16(body + 2, true) !== 1 || view.getUint16(body + 12, true) !== 1 ||
          view.getUint16(body + 14, true) !== 8) return null;
      sampleRate = view.getUint32(body + 4, true);
      if (sampleRate < 8000 || sampleRate > 96000 || view.getUint32(body + 8, true) !== sampleRate) return null;
    } else if (tag === 0x64617461) { // data
      if (sampleOffset || !size) return null;
      sampleOffset = body;
      sampleCount = size;
    }

    offset = nextChunk;
  }
  if (!sampleRate || !sampleOffset) return null;

  const buffer = context.createBuffer(1, sampleCount, sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < sampleCount; index++) {
    samples[index] = (bytes[sampleOffset + index] - 128) / 128;
  }
  return buffer;
}

export function createCatzSound(context) {
  let current;

  function stop() {
    const source = current;
    current = undefined;
    if (!source) return;
    source.onended = null;
    source.stop();
    source.disconnect();
  }

  function play(bytes, flags = 0) {
    if (bytes == null) {
      stop();
      return true;
    }
    if (!context || context.state === 'closed' || ((flags & SND_NOSTOP) && current)) return false;

    let source;
    try {
      const buffer = decodeWave(context, bytes);
      if (!buffer) return false;
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = Boolean(flags & SND_LOOP);
      source.connect(context.destination);
      source.onended = () => {
        if (current === source) current = undefined;
        source.disconnect();
      };
      source.start();
    } catch {
      if (source) source.disconnect();
      return false;
    }
    stop();
    current = source;
    return true;
  }

  return {play, stop};
}
