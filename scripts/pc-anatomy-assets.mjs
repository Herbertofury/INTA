import {existsSync, readFileSync, realpathSync, lstatSync, mkdirSync, copyFileSync} from 'node:fs';
import {dirname, join, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
export const ANATOMY_REVISION = 'f73dce974db8f6c7ca4c0244d855c4f472557289';
export const ANATOMY_PREFIX = 'flagship/pc-anatomy/';
const stage = process.env.INTA_ANATOMY_STAGE || fileURLToPath(new URL('../outputs/flagship-upstream/pc-anatomy-runtime/',import.meta.url));
const approved = /^(?:index\.html|(?:entry|inspection)\.js|anatomy\.css|(?:credits|LICENSE|dependency-licenses)\.txt|chunks\/[\w.-]+\.js|models\/(?:avr|case_fans|cpu|cpu_fan|gpu|hdd|m\.2|monitor|motherboard|mouse|psu|ssd_solid_state_drive|system_unit_update)\.glb)$/u;
function inventory() {
  const manifest = join(stage,'manifest.json');
  if (!existsSync(manifest)) return null;
  const {revision,files} = JSON.parse(readFileSync(manifest));
  if (revision !== ANATOMY_REVISION || !files['index.html'] || !files['models/system_unit_update.glb']) throw Error('Incomplete PC Anatomy runtime.');
  for (const [name,hash] of Object.entries(files)) {
    if (!approved.test(name) || !/^[a-f0-9]{64}$/u.test(hash)) throw Error('Unexpected PC Anatomy asset: '+name);
  }
  return files;
}
function resolveFile(name) {
  const path = join(stage,name);
  if (!lstatSync(path).isFile() || !realpathSync(path).startsWith(realpathSync(stage)+sep)) throw Error('Invalid PC Anatomy file.');
  return path;
}
export function anatomyAsset(name) {
  if (!approved.test(name) || !Object.hasOwn(inventory() || {},name)) return null;
  return {path:resolveFile(name),extension:extname(name)};
}
export function copyAnatomy(destination) {
  for (const [name,hash] of Object.entries(inventory() || {})) {
    const path = resolveFile(name);
    if (createHash('sha256').update(readFileSync(path)).digest('hex') !== hash) throw Error('PC Anatomy integrity mismatch: '+name);
    const target = join(destination,ANATOMY_PREFIX,name);
    mkdirSync(dirname(target),{recursive:true});
    copyFileSync(path,target);
  }
}
