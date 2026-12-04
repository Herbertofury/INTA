// Read original RT_BITMAP resources directly from the already verified Catz media pack.
export function createCatzArtwork(bytes) {
  const bitmaps = new Map(), urls = new Map();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = offset => view.getUint16(offset, true);
  const dword = offset => view.getUint32(offset, true);
  const ne = dword(0x3c);
  if (word(ne) !== 0x454e) throw new Error('The original Catz resource table is unavailable.');
  const table = ne + word(ne + 0x24);
  const unit = 2 ** word(table);
  for (let offset = table + 2; word(offset);) {
    const type = word(offset);
    const count = word(offset + 2);
    offset += 8;
    for (let index = 0; index < count; index++, offset += 12) {
      if (type !== 0x8002 || !(word(offset + 6) & 0x8000)) continue;
      const start = word(offset) * unit;
      const length = word(offset + 2) * unit;
      if (length && start + length <= bytes.length)
        bitmaps.set(word(offset + 6) & 0x7fff, bytes.subarray(start, start + length));
    }
  }
  return {
    url(id) {
      if (urls.has(id)) return urls.get(id);
      const dib = bitmaps.get(id);
      if (!dib || dib.byteLength < 40) return;
      const header = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
      const size = header.getUint32(0, true);
      const depth = header.getUint16(14, true);
      const palette = header.getUint32(32, true) || (depth <= 8 ? 2 ** depth : 0);
      const pixels = size + palette * 4;
      if (size < 40 || pixels >= dib.byteLength || header.getUint32(16, true) !== 0) return;
      const bmp = new DataView(new ArrayBuffer(14));
      bmp.setUint16(0, 0x4d42, true);
      bmp.setUint32(2, 14 + dib.byteLength, true);
      bmp.setUint32(10, 14 + pixels, true);
      const url = URL.createObjectURL(new Blob([bmp.buffer, dib], {type: 'image/bmp'}));
      urls.set(id, url);
      return url;
    },
    dispose() {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    },
  };
}
