import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {TIME_CAPSULE_CATALOG, TIME_CAPSULE_COLLECTIONS} from '../customer/time-capsule.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const revision = 'ed9c7a54cc50a6e9125333743164830ad56779a5';
const checkout = join(root, 'outputs/flagship-upstream', `daedalOS-${revision}`);
const timeCapsule = join(checkout, 'public/Users/Public/Desktop/Time Capsule');
const hook = join(checkout, 'components/system/Files/FileEntry/useFile.ts');
const initial = '  return async (pid: string, icon?: string) => {\n';
const shortcut = `    if (/^inta-capsule:[a-z0-9-]+$/u.test(url) && window.parent !== window) {
      window.dispatchEvent(new CustomEvent("inta-capsule-open", { detail: url.slice(13) }));
      return;
    }
`;
const source = readFileSync(hook, 'utf8').replaceAll('\r\n','\n');
if (!source.includes(initial)) throw Error('The pinned upstream file-open hook changed.');
if (!source.includes(shortcut)) writeFileSync(hook, source.replace(initial, initial + shortcut));
const galaxyInput = join(checkout,'components/system/Desktop/Wallpapers/Galaxy/input.ts');
const originalVisibility = 'onVisibility(!document.hidden)';
const embeddedVisibility = 'onVisibility(!document.hidden && !document.documentElement.hasAttribute("data-inta-desktop-inactive"))';
const galaxySource = readFileSync(galaxyInput,'utf8');
if (!galaxySource.includes(embeddedVisibility)) {
  if (!galaxySource.includes(originalVisibility)) throw Error('The pinned Galaxy visibility hook changed.');
  writeFileSync(galaxyInput,galaxySource.replace(originalVisibility,embeddedVisibility));
}

const startIcon = join(checkout,'components/system/Taskbar/StartButton/StartButtonIcon.tsx');
const startArtwork = '/inta-start.png';
const startSource = readFileSync(startIcon,'utf8');
if (!startSource.includes('viewBox="0 0 588.42 568.88"') && !startSource.includes(`src="${startArtwork}"`)) {
  throw Error('The pinned Start button icon changed.');
}
copyFileSync(join(root,'assets/inta-brand/application-64.png'),join(checkout,'public',startArtwork.slice(1)));
writeFileSync(startIcon,`import styled from "styled-components";

const IntaMark = styled.img\`
  display: block;
  width: 22px;
  height: 22px;
  max-width: calc(100% - 8px);
  max-height: calc(100% - 6px);
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 1px 2px rgb(0 0 0 / 60%));

  @media (prefers-reduced-motion: no-preference) {
    transition: transform 130ms ease-out;

    button:hover &,
    button:focus-visible & {
      transform: translateY(-1px);
    }

    button:active & {
      transform: translateY(1px);
    }
  }
\`;

const StartButtonIcon: FC = () => (
  <IntaMark alt="" aria-hidden="true" draggable={false} src="${startArtwork}" />
);

export default StartButtonIcon;
`);

for (const collection of TIME_CAPSULE_COLLECTIONS) {
  const folder = join(timeCapsule, collection.title);
  mkdirSync(folder, {recursive:true});
  const items = TIME_CAPSULE_CATALOG.filter(item => item.collection === collection.id);
  if (!items.length) writeFileSync(join(folder, 'Collection availability.txt'),
    'Verified original titles will appear here when streaming is available.\n');
  for (const item of items) {
    const filename = item.title.replace(/[<>:"/\\|?*]/gu, '');
    writeFileSync(join(folder, `${filename}.url`), [
      '[InternetShortcut]', 'BaseURL=Browser', `URL=inta-capsule:${item.id}`,
      'IconFile=/System/Icons/pc.webp', 'Comment=Play in the INTA monitor', '',
    ].join('\n'));
  }
}

const run = args => execFileSync(process.execPath, args, {
  cwd:checkout, stdio:'inherit', env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},
});
run(['scripts/cacheShortcuts.js']);
run(['scripts/fs2json.js','--exclude','.index,private','--out','public/.index/fs.9p.json','./public']);
run(['node_modules/next/dist/bin/next','build','--webpack']);
const out = join(checkout,'out');
const index = join(out,'index.html');
if (!existsSync(index)) throw Error('Missing daedalOS static entry point.');
writeFileSync(index, readFileSync(index,'utf8').replace('</body>',
  '<script type="module" src="/inta-desktop-bridge.js"></script></body>'));
copyFileSync(join(root,'scripts/daedalos-bridge.js'),join(out,'inta-desktop-bridge.js'));
copyFileSync(join(checkout,'LICENSE'),join(out,'LICENSE.txt'));
console.log(`Native daedalOS export: ${out}`);
