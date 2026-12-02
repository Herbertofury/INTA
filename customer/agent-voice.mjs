// The first ten profiles preserve the previously shipped INTA performances.
// A browser voice is selected from installed, on-device voices only.
const profiles = {
  clippy: ['Oh! Hello. I was just about to suggest a little help. What are we working on?', .98, 1.12, 'zira samantha aria jenny'],
  merlin: ['Ah, welcome. Shall we make a little computer trouble disappear?', .88, .92, 'david daniel guy alex'],
  rover: ['Woof! Ready to sniff out what is going wrong?', .94, 1.08, 'david mark alex'],
  links: ['Well hello there. Shall we have a look around?', .90, 1.16, 'samantha zira aria'],
  peedy: ['Hey there, friend! Let’s get that computer flying again!', 1.08, 1.20, 'zira aria jenny'],
  rocky: ['Good to see you. I am here whenever you need a hand.', .90, .84, 'david guy mark'],
  genie: ['Your wish for a little less computer trouble is my command.', .94, 1.02, 'samantha daniel alex'],
  genius: ['Excellent. Let us investigate this properly, one step at a time.', .92, .96, 'daniel david alex'],
  f1: ['Systems ready! Tell me what needs attention.', 1.04, 1.04, 'guy david aria'],
  bonzi: ['Hey hey! Your friendly purple helper reporting for duty.', 1.02, 1.10, 'david mark alex'],
  robby: ['Ready for your instructions. What should I look into?', .91, .81, 'david guy daniel'],
  dot: ['Hello! Let’s put the pieces together.', 1.07, 1.27, 'zira jenny samantha'],
  'office-logo': ['Welcome. Let’s get to work.', .98, .94, 'daniel alex david'],
  'mother-nature': ['Hello there. Take your time, and we’ll work through it together.', .85, .98, 'jenny samantha zira'],
  earl: ['Hey! Let’s find what you’re looking for.', 1.03, 1.10, 'mark guy david'],
  courtney: ['Hello! What can I help you find today?', 1.02, 1.17, 'aria jenny samantha'],
  einstein: ['Let’s start with what we know. What did you expect to happen?', .86, .88, 'daniel david alex'],
  kairu: ['Hello! Ready to dive in?', 1.13, 1.14, 'guy mark david'],
  saeko: ['Hello. I’m here to guide you through the next step.', .90, 1.05, 'nanami haruka kyoko'],
  'monkey-king': ['Greetings! Let’s put our heads together.', 1.09, .95, 'yunxi yaoyao tingting'],
};
const defaultPerformance = ['Hello! What can I help you with?', .96, 1, ''];
const languageIds = {1033:'en-US',2057:'en-GB',3081:'en-AU',4105:'en-CA',1041:'ja-JP',2052:'zh-CN',1028:'zh-TW',1031:'de-DE',1036:'fr-FR',1034:'es-ES',1040:'it-IT',1046:'pt-BR',1042:'ko-KR',1049:'ru-RU'};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const setting = (value, min, max) => typeof value === 'number' && Number.isFinite(value) ? clamp(value,min,max) : null;
const voiceKey = value => typeof value === 'string' && value.length <= 200 && !/[\u0000-\u001f\u007f]/u.test(value) ? value : '';
function language(value) {
  if (typeof value !== 'string' || value.length > 40) return '';
  try { return new Intl.Locale(value).toString(); } catch { return ''; }
}

export function normalizeVoiceSettings(input = {}) {
  const value = input && typeof input === 'object' ? input : {};
  return {
    provider: value.provider === 'captions' ? 'captions' : 'device',
    voiceURI: voiceKey(value.voiceURI),
    lang: language(value.lang),
    rate: setting(value.rate,.65,1.5),
    pitch: setting(value.pitch,.5,1.8),
    volume: setting(value.volume,0,1),
  };
}

export function characterPerformance(id, metadata = {}, preferences) {
  const [greeting, authoredRate, authoredPitch, hints] = Object.hasOwn(profiles,id) ? profiles[id] : defaultPerformance;
  const settings = normalizeVoiceSettings(preferences);
  const sourceLanguage = Object.hasOwn(languageIds,metadata?.languageId) ? languageIds[metadata.languageId] : '';
  const lang = settings.lang || sourceLanguage || (id === 'saeko' ? 'ja-JP' : id === 'monkey-king' ? 'zh-CN' : 'en-US');
  const originalRate = metadata?.speed > 0 ? clamp(metadata.speed/170,.65,1.5) : authoredRate;
  const originalPitch = metadata?.pitch > 0 ? clamp(metadata.pitch/120,.5,1.8) : authoredPitch;
  return {
    ...settings, greeting, lang, sourceLanguage, hints:hints.split(' ').filter(Boolean),
    rate:settings.rate ?? originalRate, pitch:settings.pitch ?? originalPitch, volume:settings.volume ?? 1,
  };
}

export function localAgentVoices(voices = []) {
  return [...voices].filter(voice => voice?.localService === true && typeof voice.name === 'string' && voiceKey(voice.voiceURI) && language(voice.lang));
}

export function selectAgentVoice(voices, profile) {
  const local = localAgentVoices(voices);
  if (profile.voiceURI) return local.find(voice => voice.voiceURI === profile.voiceURI) ?? null;
  const primary = profile.lang.split('-')[0].toLowerCase();
  const matching = local.filter(voice => language(voice.lang).split('-')[0].toLowerCase() === primary);
  const preferred = matching.filter(voice => language(voice.lang) === profile.lang);
  const choose = candidates => profile.hints.map(hint => candidates.find(voice => voice.name.toLowerCase().split(/[^a-z]+/u).includes(hint))).find(Boolean);
  return choose(preferred) ?? choose(matching) ?? preferred.find(voice => voice.default) ?? preferred[0] ?? matching[0] ?? null;
}

export function createDeviceSpeech({synthesis, Utterance, onState = () => {}}) {
  let current = null;
  const supported = typeof Utterance === 'function' && typeof synthesis?.getVoices === 'function';
  function stop() {
    if (!current) return;
    const operation = current;
    operation.finish(false);
    synthesis.cancel();
  }
  function speak(text,profile) {
    stop();
    if (!text || !supported || profile.provider === 'captions') {
      onState({mode:'captions'});
      return Promise.resolve(true);
    }
    const voice = selectAgentVoice(synthesis.getVoices(),profile);
    if (!voice) {
      onState({mode:'unavailable'});
      return Promise.resolve(true);
    }
    return new Promise(resolve => {
      const utterance = new Utterance(text);
      Object.assign(utterance,{voice,lang:voice.lang,rate:profile.rate,pitch:profile.pitch,volume:profile.volume});
      let timer;
      const operation = {finish(ok){
        if(current !== operation)return;
        current = null;
        clearTimeout(timer);
        utterance.onend = utterance.onerror = null;
        onState({mode:ok?'device':'stopped',voice:voice.name});
        resolve(ok);
      }};
      current = operation;
      utterance.onend = () => operation.finish(true);
      utterance.onerror = () => {
        operation.finish(false);
        onState({mode:'unavailable',voice:voice.name});
      };
      timer = setTimeout(stop,Math.min(45000,5000+text.length*100));
      onState({mode:'speaking',voice:voice.name});
      try { synthesis.speak(utterance); } catch { utterance.onerror?.(); }
    });
  }
  return {speak,stop,active:() => current !== null,voices:() => supported ? localAgentVoices(synthesis.getVoices()) : []};
}
