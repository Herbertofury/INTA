import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const commit = 'ed9c7a54cc50a6e9125333743164830ad56779a5';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = process.argv[2] || join(root, 'outputs', 'flagship-upstream', 'daedalOS-' + commit);
const prefix = 'components/system/Desktop/Wallpapers/Galaxy';
const license = (readFileSync(join(source, 'LICENSE'), 'utf8')).trim();
const sha = contents => createHash('sha256').update(contents).digest('hex');
const expected = {
  camera: 'ac785c17ab9837a6109a6f93f9b747ebc07dc098d97d10bbdae73089bfdf3b8f',
  config: '841c8e9a584f643027a9586fdbea0f0fa2bcd5497aa6058cf291e21d24b2bd21',
  generate: 'a1429009b8b388309f3dadcf3c7607fc301695afc74a994d19bfac1e9e492024',
  renderer: 'b2aefc746e530b853b5f50e4c913b512267d61bef6c3e396dadc4e6800ee5bd2',
};
for (const [unit, expectedSha] of Object.entries(expected)) {
  const file = prefix + '/' + unit + '.ts';
  const original = readFileSync(join(source, file));
  if (sha(original) !== expectedSha) throw Error('Unexpected Galaxy source SHA-256 for ' + file);
  const javascript = stripTypeScriptTypes(original.toString('utf8'))
    .replaceAll(/"components\/system\/Desktop\/Wallpapers\/Galaxy\/(\w+)"/g, '"./daedalos-galaxy-$1.mjs"')
    .replace(/[ \t]+$/gm, '');
  const attribution = '/*\n' + license + '\n\n' +
    'Source https://github.com/DustinBrett/daedalOS/blob/' + commit + '/' + file + '\n' +
    'Source SHA-256 ' + expectedSha + '\n' +
    'Built by scripts/build-galaxy-wallpaper.mjs. TypeScript syntax removed and module imports relocated.\n*/\n';
  writeFileSync(join(root, 'customer', 'daedalos-galaxy-' + unit + '.mjs'), attribution + javascript);
}
