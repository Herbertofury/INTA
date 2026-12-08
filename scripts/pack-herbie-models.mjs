import { createHash } from 'node:crypto';

const MAX_PART = 16 * 1024 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// Keep model binaries byte-for-byte intact. Identify shareable images using
// their actual GLB buffer views, then pack the remaining ranges unchanged.
export function packHerbieModels(models) {
  const ranges = new Map();
  function add(id, model, start, end) {
    const data = model.subarray(start, end);
    if (!data.length) return;
    const key = hash(data);
    if (!ranges.has(key)) ranges.set(key, { data, uses: new Map() });
    const uses = ranges.get(key).uses;
    if (!uses.has(id)) uses.set(id, []);
    uses.get(id).push(start);
  }
  for (const [id, model] of models) {
    if (model.toString('ascii', 0, 4) !== 'glTF' || model.readUInt32LE(8) !== model.length) throw Error('Invalid Herbie GLB');
    const jsonEnd = 20 + model.readUInt32LE(12);
    const gltf = JSON.parse(model.toString('utf8', 20, jsonEnd));
    const binStart = jsonEnd + 8;
    const images = [...new Set(gltf.images.map(image => image.bufferView))]
      .map(index => gltf.bufferViews[index])
      .sort((a, b) => (a.byteOffset ?? 0) - (b.byteOffset ?? 0));
    let position = 0;
    for (const view of images) {
      const offset = binStart + (view.byteOffset ?? 0);
      const end = offset + view.byteLength;
      if (view.buffer !== 0 || offset < position || end > model.length) throw Error('Invalid Herbie image range');
      add(id, model, position, offset);
      add(id, model, offset, end);
      position = end;
    }
    add(id, model, position, model.length);
  }

  const groups = new Map();
  for (const range of ranges.values()) {
    const group = [...range.uses.keys()].join(',');
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(range);
  }
  const parts = [];
  const modelParts = new Map([...models.keys()].map(id => [id, []]));
  for (const group of groups.values()) {
    let bytes = 0;
    let buffers = [];
    let placements = new Map();
    function flush() {
      if (!bytes) return;
      const data = Buffer.concat(buffers, bytes);
      const sha256 = hash(data);
      const path = `assets/inta-${sha256.slice(0, 20)}-herbie.bin`;
      parts.push({ path, data, sha256, bytes });
      for (const [id, segments] of placements) modelParts.get(id).push({ url: './' + path, bytes, segments });
      bytes = 0;
      buffers = [];
      placements = new Map();
    }
    for (const { data, uses } of group) {
      let offset = 0;
      while (offset < data.length) {
        const size = Math.min(MAX_PART - bytes, data.length - offset);
        buffers.push(data.subarray(offset, offset + size));
        for (const [id, locations] of uses) {
          if (!placements.has(id)) placements.set(id, []);
          for (const location of locations) placements.get(id).push([bytes, location + offset, size]);
        }
        bytes += size;
        offset += size;
        if (bytes === MAX_PART) flush();
      }
    }
    flush();
  }
  const byUrl = new Map(parts.map(part => ['./' + part.path, part.data]));
  for (const [id, model] of models) {
    const reconstructed = Buffer.alloc(model.length);
    for (const part of modelParts.get(id)) {
      const data = byUrl.get(part.url);
      for (const [start, destination, size] of part.segments) data.copy(reconstructed, destination, start, start + size);
    }
    if (!reconstructed.equals(model)) throw Error('Herbie model changed during packing: ' + id);
  }
  return { parts, modelParts };
}
