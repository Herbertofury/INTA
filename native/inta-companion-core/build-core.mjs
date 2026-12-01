import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const crate = dirname(fileURLToPath(import.meta.url));
const repository = resolve(crate, '../..');
const build = resolve(repository, 'target/companion-build');
const tools = resolve(repository, 'outputs/tools');
const assets = resolve(repository, 'customer/assets/mascots');
const rustc = process.env.RUSTC || 'rustc';
await Promise.all([mkdir(build, { recursive: true }), mkdir(tools, { recursive: true }), mkdir(assets, { recursive: true })]);
function run(command, args) {
  const result = spawnSync(command, args, { cwd: crate, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')}\n${result.error || ''}\n${result.stdout || ''}\n${result.stderr || ''}`);
  return result.stdout.trim();
}
const compiler = run(rustc, ['--version']);
const lib = resolve(build, 'libinta_companion_core.rlib');
const test = resolve(build, process.platform === 'win32' ? 'companion-tests.exe' : 'companion-tests');
const cli = resolve(tools, process.platform === 'win32' ? 'inta-companion.exe' : 'inta-companion');
const wasm = resolve(assets, 'companion-core.wasm');
run(rustc, ['--edition=2021', '--crate-name=inta_companion_core', '--crate-type=rlib', 'src/lib.rs', '-C', 'opt-level=z', '-o', lib]);
run(rustc, ['--edition=2021', '--test', 'src/lib.rs', '-C', 'opt-level=2', '-o', test]);
const tests = run(test, ['--test-threads=1']);
run(rustc, ['--edition=2021', 'src/main.rs', '--extern', `inta_companion_core=${lib}`, '-C', 'opt-level=z', '-C', 'panic=abort', '-C', 'strip=symbols', '-o', cli]);
run(rustc, ['--edition=2021', '--crate-name=inta_companion_core', '--crate-type=cdylib', '--target=wasm32-unknown-unknown', 'src/lib.rs', '-C', 'opt-level=z', '-C', 'panic=abort', '-C', 'lto=fat', '-C', 'codegen-units=1', '-C', 'strip=symbols', '-o', wasm]);
await chmod(wasm, 0o644);
const checks = [ ['abi'], ['animate','15'], ['animate','31'], ['context','2'], ['request','1','2'], ['request','2','3'], ['request','2','4'] ].map(args => ({ args, result: JSON.parse(run(cli, args)) }));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const wasmBytes = await readFile(wasm);
const cliBytes = await readFile(cli);
const proof = {
  compiler,
  sourceSha256: hash(await readFile(resolve(crate, 'src/lib.rs'))),
  wasmSha256: hash(wasmBytes),
  wasmBytes: wasmBytes.length,
  abi: 1,
  dependencies: [],
  nativeTestsPassed: tests.split('\n').filter(line => /^test .+ \.\.\. ok$/.test(line)).map(line => line.split(' ')[1]).sort(),
  cliSha256: hash(cliBytes),
  cliBytes: cliBytes.length,
  cliChecks: checks,
  build: 'node native/inta-companion-core/build-core.mjs',
};
await writeFile(resolve(assets, 'companion-core.build.json'), JSON.stringify(proof, null, 2) + '\n');
console.log(JSON.stringify({ compiler, wasmBytes: wasmBytes.length, wasmSha256: proof.wasmSha256, cli, nativeTests: tests }, null, 2));
