import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {desktopResponse} from './desktop-runtime-worker.mjs';

const [, , directory, port='4198'] = process.argv;
const {files,gzip = []} = JSON.parse(await readFile(join(directory,'desktop-files.json'),'utf8'));
const compressed = new Set(gzip);
const readChunk = async hash => {
  if (!/^[\da-f]{64}$/.test(hash)) throw Error('Invalid chunk digest');
  const bytes = await readFile(join(directory,'chunks',hash));
  if (!compressed.has(hash)) return bytes;
  const body = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(body).arrayBuffer());
};
createServer(async (input, output) => {
  try {
    const url = new URL(input.url, 'http://127.0.0.1');
    const response = await desktopResponse(new Request(url,{method:input.method,headers:input.headers}),files,readChunk);
    output.writeHead(response.status,Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).on('error', () => output.destroy()).pipe(output);
    else output.end();
  } catch { if (!output.headersSent) output.writeHead(500); output.end(); }
}).listen(Number(port),'127.0.0.1',() => console.log('Desktop preview listening on',port));
