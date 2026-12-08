import {createHash} from 'node:crypto';
import {readFile, rename, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {gzip, gunzip} from 'node:zlib';

const encode = promisify(gzip);
const decode = promisify(gunzip);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export async function compressDesktopPackage(directory) {
  const manifest = join(directory,'desktop-files.json');
  const inventory = JSON.parse(await readFile(manifest,'utf8'));
  const hashes = [...new Set(Object.values(inventory.files).flatMap(file=>file.chunks))].sort();
  const compressed = new Set();
  let next = 0, bytes = 0;
  async function compressBlocks() {
    while (next < hashes.length) {
      const hash = hashes[next++];
      if (!/^[a-f0-9]{64}$/u.test(hash)) throw Error('Invalid desktop chunk digest');
      const path = join(directory,'chunks',hash);
      const original = await readFile(path);
      if (digest(original) !== hash) {
        const expanded = await decode(original);
        if (digest(expanded) !== hash) throw Error(`Desktop chunk checksum mismatch: ${hash}`);
        compressed.add(hash);
        bytes += original.length;
        continue;
      }
      const packed = await encode(original);
      if (packed.length + 64 >= original.length) { bytes += original.length; continue; }
      if (!(await decode(packed)).equals(original)) throw Error(`Desktop compression did not round trip: ${hash}`);
      const temp = path + '.compressed';
      await writeFile(temp,packed);
      // Replace the packaged name, so the original cached hard link stays intact.
      await rename(temp,path);
      compressed.add(hash);
      bytes += packed.length;
    }
  }
  await Promise.all(Array.from({length:12},compressBlocks));
  const temp = manifest + '.compressed';
  await writeFile(temp,JSON.stringify({...inventory,gzip:[...compressed].sort()}));
  await rename(temp,manifest);
  return {chunks:hashes.length,compressed:compressed.size,bytes};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(await compressDesktopPackage(process.argv[2]));
}
