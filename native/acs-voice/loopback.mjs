import {spawn} from 'node:child_process';
import {randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';
import {readFile, realpath, stat, unlink} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';

const host = '127.0.0.1';
const port = 5194;
const endpoint = `${host}:${port}`;
const engine = 'ca141fd0-ac7f-11d1-97a3-0060082730ff';
const modes = /^ca141fd0-ac7f-11d1-97a3-00600827300[0-9]$/u;
const maxAudio = 2 * 1024 * 1024;
const allowed = new Set([
  'https://inta-computer-services.workspace-902914.chatgpt.site',
  'https://herbertofury.github.io',
]);

function normalizedGuid(value) {
  return typeof value === 'string' ? value.toLowerCase().replace(/^\{([^{}]+)\}$/u, '$1') : '';
}

function parameters(value) {
  const {text, voice} = value ?? {};
  const mode = normalizedGuid(voice?.engineModeId);
  const {speed = -1, pitch = -1} = voice ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text) ||
      normalizedGuid(voice?.raw?.engineGuid) !== engine || !modes.test(mode) ||
      !Number.isInteger(speed) || speed < -1 || speed > 400 ||
      !Number.isInteger(pitch) || pitch < -1 || pitch > 500) {
    throw new Error('Unsupported original voice or speech request.');
  }
  return {text, mode, speed, pitch};
}

async function body(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 8192) throw new Error('Speech request too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks));
}

function execute(renderer, args, text, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(renderer, args, {windowsHide: true});
    let output = '', failed;
    function abort(reason) { failed ??= reason; child.kill(); }
    const cancelled = () => abort(signal.reason);
    signal.addEventListener('abort', cancelled, {once: true});
    const timer = setTimeout(() => abort(new Error('Speech rendering timed out.')), 15000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      if (output.length > 256 * 1024) abort(new Error('Speech timing exceeded its bounds.'));
    });
    child.stderr.resume();
    child.once('error', error => { failed ??= error; });
    child.once('close', code => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancelled);
      if (failed || code !== 0) { reject(failed ?? new Error('The native renderer exited.')); return; }
      try { resolve(JSON.parse(output)); } catch (error) { reject(error); }
    });
    child.stdin.on('error', error => { failed ??= error; });
    child.stdin.end(text, 'utf8');
  });
}

function responseData(wav, output, mode) {
  if (wav.length < 44 || wav.length > maxAudio || wav.toString('ascii', 0, 4) !== 'RIFF' ||
      wav.readUInt32LE(4) !== wav.length - 8 || wav.toString('ascii', 8, 12) !== 'WAVE' ||
      output?.mode !== mode || !Array.isArray(output.events) || !Number.isSafeInteger(output.startPosition)) {
    throw new Error('The native engine returned an unsupported result.');
  }
  let bytesPerSecond = 0;
  let pcmBytes = 0;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const name = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const content = offset + 8;
    offset = content + size + (size & 1);
    if (offset > wav.length) throw new Error('The native WAV chunk is truncated.');
    if (name === 'fmt ' && size >= 16 && wav.readUInt16LE(content) === 1 && wav.readUInt16LE(content + 2) === 1 &&
        wav.readUInt32LE(content + 4) === 11025 && wav.readUInt16LE(content + 14) === 16) bytesPerSecond = 22050;
    if (name === 'data') pcmBytes += size;
  }
  if (!bytesPerSecond || !pcmBytes || pcmBytes & 1) throw new Error('The native WAV is missing its PCM data.');
  const start = output.startPosition;
  const duration = pcmBytes / bytesPerSecond * 1000;
  let previous = 0;
  const timeline = [];
  for (const [position, height, width, upturn, phoneme] of output.events) {
    const timeMs = Math.max(0, (position - start) / bytesPerSecond * 1000);
    if (!Number.isFinite(timeMs) || timeMs < previous || timeMs > duration) continue;
    timeline.push({timeMs, shape: height, height, width, upturn, phoneme});
    previous = timeMs;
  }
  return {engine: 'L&H TruVoice via SAPI4', engineModeId: mode, audioWavBase64: wav.toString('base64'), mouthTimeline: timeline};
}

async function render(renderer, directory, values, signal) {
  const {mode, speed, pitch, text} = values;
  const wavPath = join(directory, `inta-truvoice-${randomUUID()}.wav`);
  try {
    const output = await execute(renderer, [mode, String(speed), String(pitch), wavPath], text, signal);
    if ((await stat(wavPath)).size > maxAudio) throw new Error('The original voice audio exceeded its bounds.');
    return responseData(await readFile(wavPath), output, mode);
  } finally {
    await unlink(wavPath).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

const {values} = parseArgs({options: {
  renderer: {type: 'string'}, staging: {type: 'string'}, 'development-origin': {type: 'string'},
}});
if (process.platform !== 'win32' || !values.renderer || !values.staging) {
  throw new Error('On Windows, pass --renderer pointing to the x86 program and --staging pointing to an existing private directory.');
}
const renderer = await realpath(resolve(values.renderer));
const staging = await realpath(resolve(values.staging));
if (!(await stat(renderer)).isFile() || !(await stat(staging)).isDirectory()) throw new Error('The local renderer or staging directory is missing.');
if (values['development-origin']) {
  const origin = new URL(values['development-origin']);
  if (origin.protocol !== 'http:' || origin.hostname !== host || !origin.port || origin.origin !== values['development-origin']) {
    throw new Error('Development origin must be an explicit IPv4 loopback HTTP origin.');
  }
  allowed.add(origin.origin);
}
const token = randomBytes(24).toString('base64url');
const expectedAuthorization = Buffer.from(`Bearer ${token}`);
let busy = false;

function reply(response, status, value) {
  response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(value));
}

const server = createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (request.headers.host !== endpoint || request.url !== '/tts' || !allowed.has(origin)) {
    reply(response, 403, {error: 'This origin is unavailable.'});
    return;
  }
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  if (request.method === 'OPTIONS' && request.headers['access-control-request-method'] === 'POST') {
    response.setHeader('Access-Control-Allow-Methods', 'POST');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    if (request.headers['access-control-request-private-network'] === 'true') response.setHeader('Access-Control-Allow-Private-Network', 'true');
    response.writeHead(204).end();
    return;
  }
  const actual = Buffer.from(request.headers.authorization ?? '');
  if (request.method !== 'POST' || actual.length !== expectedAuthorization.length || !timingSafeEqual(actual, expectedAuthorization)) {
    reply(response, 401, {error: 'Original voice pairing is required.'});
    return;
  }
  if (request.headers['content-type'] !== 'application/json') {
    reply(response, 415, {error: 'Speech requests must be JSON.'});
    return;
  }
  if (busy) {
    reply(response, 429, {error: 'The local voice is busy.'});
    return;
  }
  busy = true;
  const controller = new AbortController();
  response.once('close', () => { if (!response.writableEnded) controller.abort(); });
  try {
    let input;
    try { input = parameters(await body(request)); }
    catch { reply(response, 400, {error: 'Unsupported original voice or speech request.'}); return; }
    reply(response, 200, await render(renderer, staging, input, controller.signal));
  } catch {
    if (!response.destroyed) reply(response, 503, {error: 'The installed original voice did not finish.'});
  } finally {
    busy = false;
  }
});
server.requestTimeout = 10000;
server.headersTimeout = 5000;
server.listen(port, host, () => {
  console.log(`Original TruVoice is listening at http://${endpoint}.`);
  console.log(`Pairing token: ${token}`);
});
