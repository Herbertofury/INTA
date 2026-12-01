#!/usr/bin/env node
// Reproducible data-only ACS conversion. Node >=22; no npm dependencies.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { convertAcs } from './acs-convert.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node convert-acs.mjs character.acs output-directory');
const bytes = readFileSync(input), converted = convertAcs(bytes);
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) { crc ^= b; for (let i=0;i<8;i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body)); return Buffer.concat([length,body,crc]);
}
const header = Buffer.alloc(13); header.writeUInt32BE(converted.width,0); header.writeUInt32BE(converted.height,4); header[8]=8;header[9]=6;
const stride = converted.width*4, raw = Buffer.alloc((stride+1)*converted.height);
for(let y=0;y<converted.height;y++)raw.set(converted.rgba.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
mkdirSync(output,{recursive:true});
writeFileSync(join(output,'source.acs'),bytes);
writeFileSync(join(output,'agent.json'),JSON.stringify(converted.data));
writeFileSync(join(output,'map.png'),png);
writeFileSync(join(output,'sounds.json'),JSON.stringify(Object.fromEntries(Object.entries(converted.sounds).map(([key,sound])=>[key,`data:audio/wav;base64,${Buffer.from(sound).toString('base64')}`]))));
console.log(JSON.stringify({input,output,sourceSha256:createHash('sha256').update(bytes).digest('hex'),mapSha256:createHash('sha256').update(png).digest('hex'),...converted.data.acs,animations:Object.keys(converted.data.animations).length,sounds:Object.keys(converted.sounds).length,mapWidth:converted.width,mapHeight:converted.height}));
