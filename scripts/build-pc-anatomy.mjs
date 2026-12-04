// Build the learning workspace from the installed, pinned upstream checkout.
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync, mkdirSync, writeFileSync, linkSync, renameSync, existsSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {ANATOMY_REVISION} from './pc-anatomy-assets.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const adapter = join(here, 'anatomy');
const source = resolve(process.argv[2] || join(here, '../outputs/flagship-upstream', 'pc-anatomy-' + ANATOMY_REVISION));
if (basename(source) !== 'pc-anatomy-' + ANATOMY_REVISION) throw Error('Expected the pinned PC Anatomy checkout.');
const sha = data => createHash('sha256').update(data).digest('hex');
const archive = source + '.tar.gz';
const archiveHash = '9305d39783207838caffca7cd66818c0153aad9510b3b2948909efc3eabff34e';

function run(program, args, cwd = dirname(source)) {
  const result = spawnSync(program, args, {cwd, stdio: 'inherit'});
  if (result.error || result.status !== 0) throw Error('PC Anatomy preparation failed: ' + program);
}

if (!existsSync(source)) {
  mkdirSync(dirname(source), {recursive: true});
  if (!existsSync(archive)) {
    const response = await fetch('https://codeload.github.com/brickshow/pc-anatomy/tar.gz/' + ANATOMY_REVISION,
      {signal: AbortSignal.timeout(180000)});
    if (!response.ok) throw Error('PC Anatomy source download failed.');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha(bytes) !== archiveHash) throw Error('Unexpected PC Anatomy source archive.');
    writeFileSync(archive + '.part', bytes, {flag: 'wx'});
    renameSync(archive + '.part', archive);
  }
  if (sha(readFileSync(archive)) !== archiveHash) throw Error('Unexpected saved PC Anatomy archive.');
  run('tar', ['-xf', archive, '-C', dirname(source)]);
}
if (sha(readFileSync(join(source, 'package-lock.json'))) !== '34360203096f189f32aa7fed34c4d7455b738a28ed09c3df8040954fcd7d445e') throw Error('Wrong upstream dependency lock.');
const runtime = join(dirname(source), 'pc-anatomy-runtime');
const require = createRequire(join(source, 'package.json'));
try { require.resolve('vite'); }
catch {
  if (process.platform === 'win32') run('cmd.exe', ['/d', '/s', '/c', 'npm ci --ignore-scripts'], source);
  else run('npm', ['ci', '--ignore-scripts'], source);
}
const {build} = await import(pathToFileURL(require.resolve('vite')));
const src = join(source, 'src');
const pinned = JSON.parse(readFileSync(join(adapter, 'sources.json')));
for (const [name, hash] of Object.entries(pinned)) {
  if (sha(readFileSync(join(source, name))) !== hash) throw Error('Source mismatch: ' + name);
}
const aliases = {'@':src, 'next/dynamic':join(adapter,'dynamic.jsx'), 'next/image':join(adapter,'image.jsx'), 'next/link':join(adapter,'link.jsx'), 'inta-tower':join(adapter,'model-state.jsx')};
for (const pkg of ['react/jsx-runtime','react-dom/client','react']) aliases[pkg] = require.resolve(pkg);
const bundle = await build({configFile:false,root:source,logLevel:'error',base:'./',publicDir:false,resolve:{alias:[
    {find: /^three\/addons\//u, replacement: join(source,'node_modules','three','examples','jsm') + '/'},
    {find: /^three$/u, replacement: join(source,'node_modules','three','build','three.module.js')},
    ...Object.entries(aliases).filter(([name]) => name !== 'three').map(([find,replacement])=>({find,replacement})),
  ]},
  plugins:[{name:'inta-anatomy-paths', enforce:'pre', transform(code,id) {
    if (!id.replaceAll('\\','/').includes('/src/')) return;
    let next = code.replaceAll('"/models/', '"./models/');
    if (id.endsWith('/SystemUnitViewer.tsx')) {
      next = 'import {useTowerState} from "inta-tower";\n' + next.replace('  // Tell the parent', '  useTowerState(model);\n  // Tell the parent');
    }
    if (id.endsWith('/ComponentViewer.tsx')) {
      next = next.replace('export function ComponentViewer(', 'function OriginalComponentViewer(') + `
export function ComponentViewer(props: ComponentViewerProps) {
  if (["ram.glb","keyboard.glb","ups.glb"].includes(props.component.split("/").pop() || "")) return <p className="p-5">The original model requires separate distribution permission. Component information and assembly instructions are available.</p>;
  return <OriginalComponentViewer {...props}/>;
}`;
    }
    return next;
  }}],build:{write:false,license:{fileName:'dependency-licenses.txt'},rolldownOptions:{preserveEntrySignatures:'strict',input:{entry:join(adapter,'entry.jsx'),inspection:join(adapter,'inspection.js')},output:{entryFileNames:'[name].js',chunkFileNames:'chunks/[name]-[hash].js'}}}});
const files = {};
function emit(name, bytes, original) {
  mkdirSync(dirname(join(runtime,name)),{recursive:true});
  const path = join(runtime,name);
  if (original) {
    if (!existsSync(path)) linkSync(original,path);
    if (sha(readFileSync(path)) !== sha(bytes)) throw Error('Stale original model: '+name);
  } else writeFileSync(path,bytes);
  files[name] = sha(bytes);
}
for (const part of bundle.output) emit(part.fileName,part.type === 'chunk' ? part.code : part.source);
const cssSource = join(source, 'src/app/globals.css');
const postcss = require('postcss');
const tailwind = require('@tailwindcss/postcss');
const styles = await postcss([tailwind({base: source, optimize: true})])
  .process(readFileSync(cssSource, 'utf8'), {from: cssSource});
emit('anatomy.css', styles.css);
emit('index.html',readFileSync(join(adapter,'index.html')));
emit('LICENSE.txt',readFileSync(join(source,'LICENSE')));
const credits = [];
for (const name of Object.keys(pinned).filter(name=>name.endsWith('.glb'))) {
  const original = join(source,name), bytes = readFileSync(original);
  const {asset} = JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  const meta = asset.extras;
  credits.push([basename(name),meta.title,meta.author,meta.source,meta.license].join('\n'));
  if (!meta.license.startsWith('CC-BY-4.0 ') || ['system_unit.glb','keyboard_hero.glb'].includes(basename(name))) continue;
  emit('models/'+basename(name),bytes,original);
}
emit('credits.txt',credits.join('\n\n'));
writeFileSync(join(runtime,'manifest.json'),JSON.stringify({revision:ANATOMY_REVISION,files},null,2));
console.log(runtime);
