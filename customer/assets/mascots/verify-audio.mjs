// Optional reference check: FFmpeg must be installed. Does not play audio.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseAcs } from './vendor/vivify/parse.js';
import { CHARACTERS } from '../../mascot.js';
const base=new URL('./',import.meta.url),provenance=JSON.parse(readFileSync(new URL('provenance.json',base)));
const version=spawnSync('ffmpeg',['-version'],{encoding:'utf8'});if(version.status!==0)throw new Error('This optional audio reference test requires FFmpeg.');
const rows=[];let total=0,adpcm=0;
function decode(input){const result=spawnSync('ffmpeg',['-v','error','-i','pipe:0','-f','s16le','-acodec','pcm_s16le','pipe:1'],{input,maxBuffer:32*1024*1024});assert.equal(result.status,0,result.stderr.toString());return result.stdout;}
for(const character of CHARACTERS){
  if(!provenance.characters[character.name]['source.acs'])continue;
  const bytes=readFileSync(new URL(`${character.id}/source.acs`,base));
  const model=parseAcs(Uint8Array.from(bytes));const sounds=JSON.parse(readFileSync(new URL(`${character.id}/sounds.json`,base)));
  let compressed=0;
  for(const [i,sound]of model.sounds.entries()){
    const original=Buffer.from(sound.wav),output=Buffer.from(sounds[String(i+1)].split(',')[1],'base64');
    const expected=decode(original),actual=decode(output);
    // FFmpeg exposes padded final-block samples for some old ADPCM WAV files;
    // the RIFF fact chunk declares the actual number of samples. Honor it.
    let reference=expected;
    if(expected.length!==actual.length) {
      const fact=original.indexOf('fact'),fmt=original.indexOf('fmt ');
      assert.ok(fact>=0&&fmt>=0,`${character.name}: length difference has source fact metadata`);
      const declared=original.readUInt32LE(fact+8)*original.readUInt16LE(fmt+10)*2;
      assert.equal(actual.length,declared);assert.ok(expected.length>=declared);reference=expected.subarray(0,declared);
    }
    assert.ok(reference.equals(actual),`${character.name} sound ${i+1}: decoded samples match`);
    const fmt=original.indexOf('fmt ');if(fmt>=0&&original.readUInt16LE(fmt+8)===2)compressed++;
  }
  total+=model.sounds.length;adpcm+=compressed;rows.push({character:character.name,sounds:model.sounds.length,adpcm:compressed,sourceSha256:createHash('sha256').update(bytes).digest('hex')});
}
const report={passed:true,reference:version.stdout.split('\n')[0],sounds:total,adpcm,characters:rows};
writeFileSync(new URL('audio-verification.json',base),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,sounds:total,adpcm,characters:rows.length}));
