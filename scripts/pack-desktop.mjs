import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {link, mkdir, open, readFile, readdir, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {CHUNK_SIZE} from './desktop-runtime-worker.mjs';

export const revision = 'ed9c7a54cc50a6e9125333743164830ad56779a5';

export async function packDesktop(checkout, output, sharedChunks) {
  const mime = createRequire(join(resolve(checkout), 'package.json'))('mime-types');
  const files = Object.create(null), seen = new Set();
  const chunks = join(output, 'chunks');
  await mkdir(chunks, {recursive:true});
  let total = 0, stored = 0;

  async function visit(prefix) {
    const directory = join(checkout,'out',prefix);
    const entries = await readdir(directory,{withFileTypes:true});
    const contents = await Promise.all(entries.map(entry => {
      const path = prefix + entry.name;
      if(entry.isDirectory()) return visit(path + '/');
      if(!entry.isFile()) throw Error('Unexpected export entry: ' + path);
      return [path];
    }));
    return contents.flat();
  }

  async function storePart(part, hash) {
    const target = join(chunks,hash);
    try {
      const cached = sharedChunks && join(sharedChunks,hash);
      const cachedBytes = cached && await readFile(cached).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (cachedBytes?.equals(part)) await link(cached,target);
      else await writeFile(target,part,{flag:'wx'});
    } catch (error) {
      if (error.code !== 'EEXIST' || !(await readFile(target)).equals(part)) throw error;
    }
  }

  const paths = (await visit('')).sort();
  let next = 0;
  async function writeFiles() {
    while(next < paths.length) {
      const path = paths[next++];
      const bytes = await readFile(join(checkout,'out',path));
      const record = {size:bytes.length,type:mime.lookup(path) || 'application/octet-stream',chunks:[]};
      files[path] = record;
      total += bytes.length;
      for(let offset=0;offset<bytes.length;offset+=CHUNK_SIZE) {
        const part=bytes.subarray(offset,offset+CHUNK_SIZE);
        const hash=createHash('sha256').update(part).digest('hex');
        record.chunks.push(hash);
        if(seen.has(hash)) continue;
        seen.add(hash);
        stored += part.length;
        await storePart(part,hash);
      }
    }
  }

  await Promise.all(Array.from({length:12},writeFiles));
  if (!files['index.html'] || !files['.index/fs.9p.json']) throw Error('Incomplete desktop export');
  const manifest = JSON.stringify({revision,files:Object.fromEntries(paths.map(path=>[path,files[path]]))});
  const temp = await open(join(output,'desktop-files.json'),'wx').catch(async error => {
    if (error.code !== 'EEXIST' || await readFile(join(output,'desktop-files.json'),'utf8') !== manifest) throw error;
  });
  if (temp) {try {await temp.writeFile(manifest);} finally {await temp.close();}}
  return {files:paths.length,chunks:seen.size,total,stored};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(await packDesktop(process.argv[2],process.argv[3]));
}
