import assert from 'node:assert/strict';
import test from 'node:test';
import {CHARACTERS} from '../mascot.js';
import {characterPerformance,createDeviceSpeech,normalizeVoiceSettings,selectAgentVoice} from '../agent-voice.mjs';

const voice = (name,options={}) => ({name,voiceURI:name,lang:'en-US',localService:true,...options});

test('the roster retains distinct authored browser performances',()=>{
  const impressions = CHARACTERS.map(({id})=>characterPerformance(id));
  assert.equal(new Set(impressions.map(profile=>profile.greeting)).size,20);
  assert.deepEqual([characterPerformance('clippy').rate,characterPerformance('clippy').pitch],[.98,1.12]);
  assert.deepEqual([characterPerformance('merlin').rate,characterPerformance('merlin').pitch],[.88,.92]);
});

test('voice choice follows the character preference order and excludes off-device voices',()=>{
  const zira=voice('Microsoft Zira Desktop');
  const cloudZira=voice('Microsoft Zira',{localService:false});
  const samantha=voice('Samantha');
  const profile=characterPerformance('clippy');
  assert.equal(selectAgentVoice([samantha,cloudZira,zira],profile),zira);
  assert.equal(selectAgentVoice([cloudZira],profile),null);
  assert.equal(selectAgentVoice([zira],{...profile,voiceURI:'Removed voice'}),null);
});

test('ACS locale and tuning feed the profile, while deliberate overrides are bounded',()=>{
  const original=characterPerformance('robby',{languageId:1033,speed:155,pitch:82});
  assert.equal(original.lang,'en-US');
  assert.equal(original.rate,155/170);
  assert.equal(original.pitch,82/120);
  assert.equal(characterPerformance('saeko').lang,'ja-JP');
  assert.equal(selectAgentVoice([voice('English only')],characterPerformance('saeko')),null);
  const custom=normalizeVoiceSettings({rate:2,pitch:0,volume:0,lang:'ja-jp'});
  assert.deepEqual([custom.rate,custom.pitch,custom.volume,custom.lang],[1.5,.5,0,'ja-JP']);
});

test('device playback applies the profile, cancels superseded utterances and can run silently',async()=>{
  const chosen=voice('Microsoft David Desktop');
  const sent=[];
  let stopped=0;
  class Utterance { constructor(text){this.text=text;} }
  const synthesis={getVoices:()=>[chosen],speak:utterance=>sent.push(utterance),cancel:()=>stopped++};
  const speaker=createDeviceSpeech({synthesis,Utterance});
  const profile=characterPerformance('merlin',{}, {volume:.4});
  const first=speaker.speak('First',profile);
  const stale=sent[0].onend;
  const second=speaker.speak('Second',profile);
  stale();
  assert.equal(await first,false);
  assert.equal(stopped,1);
  assert.equal(speaker.active(),true);
  assert.equal(sent[1].voice,chosen);
  assert.deepEqual([sent[1].rate,sent[1].pitch,sent[1].volume],[.88,.92,.4]);
  sent[1].onend();
  assert.equal(await second,true);
  assert.equal(await speaker.speak('Captions',{...profile,provider:'captions'}),true);
  assert.equal(sent.length,2);
});
