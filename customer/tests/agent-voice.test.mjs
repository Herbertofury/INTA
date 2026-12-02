import assert from 'node:assert/strict';
import test from 'node:test';
import {CHARACTERS} from '../mascot.js';
import {characterPerformance,createDeviceSpeech,describeAgentVoice,normalizeVoiceSettings,selectAgentVoice} from '../agent-voice.mjs';
import {createTruVoicePreview} from '../agent-truvoice.mjs';
import {truVoiceMouthType} from '../agent-truvoice-mouth.mjs';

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
  const original=characterPerformance('robby',{
    languageId:1033,speed:155,pitch:82,
    engineModeId:'{CA141FD0-AC7F-11D1-97A3-006008273006}',
    raw:{engineGuid:'{CA141FD0-AC7F-11D1-97A3-0060082730FF}'},
  });
  assert.equal(original.lang,'en-US');
  assert.equal(original.rate,155/170);
  assert.equal(original.pitch,82/120);
  assert.deepEqual(original.originalVoice,{
    languageId:1033,speed:155,pitch:82,
    engineGuid:'ca141fd0-ac7f-11d1-97a3-0060082730ff',
    engineModeId:'ca141fd0-ac7f-11d1-97a3-006008273006',
  });
  assert.equal(characterPerformance('saeko').lang,'ja-JP');
  assert.equal(selectAgentVoice([voice('English only')],characterPerformance('saeko')),null);
  const custom=normalizeVoiceSettings({rate:2,pitch:0,volume:0,lang:'ja-jp'});
  assert.deepEqual([custom.rate,custom.pitch,custom.volume,custom.lang],[1.5,.5,0,'ja-JP']);
});

test('an exposed original mode outranks device defaults, and device fallbacks are labeled',()=>{
  const profile=characterPerformance('merlin');
  const mode='ca141fd0-ac7f-11d1-97a3-006008273002';
  assert.deepEqual([profile.originalVoice.engineModeId,profile.originalVoice.speed,profile.originalVoice.pitch],[mode,156,50]);
  assert.equal(characterPerformance('clippy').originalVoice,null);
  const david=voice('Microsoft David Desktop',{default:true});
  const similar=voice('Adult Male #3, American English (TruVoice)');
  const original=voice(similar.name,{voiceURI:`urn:uuid:{${mode.toUpperCase()}}`});
  const cloud={...original,localService:false};
  assert.equal(selectAgentVoice([david,similar,cloud,original],profile),original);
  assert.equal(selectAgentVoice([david,similar,cloud],profile),david);
  assert.equal(selectAgentVoice([david,original],{...profile,voiceURI:david.voiceURI}),david);
  assert.equal(selectAgentVoice([original,voice('Japanese',{lang:'ja-JP'})],{...profile,lang:'ja-JP'}).name,'Japanese');
  assert.match(describeAgentVoice(original,profile),/^On-device ACS voice mode/u);
  assert.match(describeAgentVoice(david,profile),/^Original ACS voice unavailable in this browser\. On-device speech/u);
  assert.match(describeAgentVoice(null,profile),/Original ACS voice unavailable in this browser\. Captions are active/u);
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

test('original preview requires pairing and cancels a pending request locally',async()=>{
  class AudioContext { async resume() {} }
  let captured;
  let requestStarted;
  const started = new Promise(resolve => { requestStarted = resolve; });
  const speaker = createTruVoicePreview({AudioContext, fetchVoice: (url, options) => {
    captured = {url, options};
    requestStarted();
    return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), {once:true}));
  }});
  const profile = characterPerformance('genie', {}, {provider:'truvoice-preview'});
  assert.equal(profile.provider,'truvoice-preview');
  assert.equal(await speaker.speak('Preview', profile, 'unpaired'), null);
  assert.equal(captured, undefined);
  const preview = speaker.speak('Preview', profile, 'D'.repeat(32));
  await started;
  assert.equal(captured.url, 'http://127.0.0.1:5194/tts');
  assert.equal(captured.options.credentials, 'omit');
  assert.equal(JSON.parse(captured.options.body).voice.engineModeId, profile.originalVoice.engineModeId);
  assert.ok(!captured.options.body.includes('D'.repeat(32)));
  speaker.stop();
  assert.equal(await preview, false);
  assert.equal(captured.options.signal.aborted, true);
  assert.equal(speaker.active(), false);
});

test('real SAPI mouth dimensions select the matching authored ACS overlay type',()=>{
  const shapes = [[20,200], [60,100], [40,130], [60,160], [120,60], [91,100], [80,40]];
  assert.deepEqual(shapes.map(([height,width])=>truVoiceMouthType(height,width)),[0,1,2,3,4,5,6]);
});
