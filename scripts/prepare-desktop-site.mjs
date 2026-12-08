import {copyFile, mkdir, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {packDesktop, revision} from './pack-desktop.mjs';
import {compressDesktopPackage} from './compress-desktop-package.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [destination, projectId, sourceCommit, ...options] = process.argv.slice(2);
if (!destination || !/^appgprj_[a-f0-9]+$/u.test(projectId || '') || !/^[a-f0-9]{40}$/u.test(sourceCommit || '')) {
  throw Error('Provide the designated Sites checkout, its project ID and the INTA source commit.');
}
const checkout = join(root, 'outputs/flagship-upstream', `daedalOS-${revision}`);
const manifest = JSON.stringify({project_id: projectId, d1: null, r2: null}) + '\n';
for (const path of ['.openai','dist/.openai','dist/server','dist/client']) {
  await mkdir(join(destination,path),{recursive:true});
}
await writeFile(join(destination,'.openai/hosting.json'),manifest);
await writeFile(join(destination,'dist/.openai/hosting.json'),manifest);
await writeFile(join(destination,'.gitignore'),'dist/\n');
await writeFile(join(destination,'SOURCE.json'),JSON.stringify({
  repository:'https://github.com/Herbertofury/INTA', sourceCommit,
  upstream:'https://github.com/DustinBrett/daedalOS', revision,
  build:'node scripts/build-daedalos.mjs followed by node scripts/prepare-desktop-site.mjs',
},null,2)+'\n');
await copyFile(join(root,'scripts/desktop-runtime-worker.mjs'),join(destination,'dist/server/index.js'));
const sharedChunks = join(root,'outputs/flagship-upstream/daedalos-runtime/chunks');
const client = join(destination,'dist/client');
if (!options.includes('--reuse-verified-pack')) console.log(await packDesktop(checkout,client,sharedChunks));
console.log(await compressDesktopPackage(client));
