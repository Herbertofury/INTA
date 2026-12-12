import { readFileSync, copyFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dependencies = process.argv[2];
if (!dependencies || process.argv.length !== 3) {
  throw Error('Usage: node scripts/build-survivors-renderer.mjs <installed-upstream-node_modules>');
}
const modules = resolve(dependencies);
for (const [name, version] of [['three', '0.187.0'], ['rolldown', '1.2.16']]) {
  if (JSON.parse(readFileSync(join(modules, name, 'package.json'), 'utf8')).version !== version) {
    throw Error(`Expected ${name} ${version} in ${modules}`);
  }
}
const directory = fileURLToPath(new URL('../customer/assets/cyber-survivors/', import.meta.url));
const renderer = fileURLToPath(new URL('../customer/survivors-world.mjs', import.meta.url));
const source = readFileSync(renderer, 'utf8');
const imports = source.match(/import\s*\{([\s\S]*?)\}\s*from '.\/assets\/cyber-survivors\/renderer-vendor\.mjs'/u);
if (!imports) throw Error('Could not find the renderer vendor imports.');
const symbols = imports[1].split(',').map(value => value.trim()).filter(value => value && value !== 'GLTFLoader');
// The pinball deck and the boarding rooms share the existing Three runtime.
// Export the underlying renderer's targets and shader classes once.
for (const name of ['OrthographicCamera', 'WebGLRenderTarget', 'DepthTexture', 'ShaderMaterial', 'NoBlending', 'HalfFloatType']) {
  if (!symbols.includes(name)) symbols.push(name);
}
const { rolldown } = await import(pathToFileURL(join(modules, 'rolldown', 'dist', 'index.mjs')).href);
const entry = '\0inta-survivors-three';
const bundle = await rolldown({
  input: entry,
  plugins: [{
    name: 'inta-survivors-three',
    resolveId(id) { return id === entry ? entry : null; },
    load(id) {
      if (id !== entry) return null;
      return `export { ${symbols.join(', ')} } from ${JSON.stringify(join(modules, 'three', 'build/three.module.js'))};\n`
        + `export { GLTFLoader } from ${JSON.stringify(join(modules, 'three', 'examples/jsm/loaders/GLTFLoader.js'))};`;
    },
  }],
});
try {
  const { output } = await bundle.generate({ format: 'esm', minify: true });
  const [entryChunk] = output;
  if (output.length !== 1 || entryChunk.type !== 'chunk') throw Error('Expected one renderer module.');
  // Normalize insignificant whitespace in the upstream embedded GLSL.
  const code = entryChunk.code.replace(/[ \t]+$/gmu, '').replace(/^ +(\t)/gmu, '$1');
  writeFileSync(join(directory, 'renderer-vendor.mjs'), code);
  copyFileSync(join(modules, 'three', 'LICENSE'), join(directory, 'three-license.txt'));
} finally {
  await bundle.close();
}
