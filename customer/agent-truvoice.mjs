const endpoint = 'http://127.0.0.1:5194/tts';
const engine = 'ca141fd0-ac7f-11d1-97a3-0060082730ff';
const modes = /^ca141fd0-ac7f-11d1-97a3-00600827300[0-9]$/u;

export function hasTruVoiceMode(profile) {
  const voice = profile.originalVoice;
  return voice?.engineGuid === engine && modes.test(voice.engineModeId);
}

export function isTruVoiceToken(token) {
  return typeof token === 'string' && /^[a-zA-Z0-9_-]{32}$/u.test(token);
}

// The request/response shape follows Vivify's TruVoiceProvider. The original
// engine runs on the visitor's Windows installation behind the local helper.
export function createTruVoicePreview({onState = () => {}, AudioContext = globalThis.AudioContext, fetchVoice = fetch} = {}) {
  let current;
  let audio;

  function stop() {
    if (!current) return;
    const operation = current;
    current = undefined;
    operation.controller.abort();
    try { operation.source?.stop(); } catch { /* Playback already finished. */ }
    operation.finish?.(false);
  }

  async function speak(text, profile, token, onMouthPlayback) {
    stop();
    if (!hasTruVoiceMode(profile) || !isTruVoiceToken(token) || !AudioContext) return null;
    const operation = {controller: new AbortController()};
    current = operation;
    const voice = profile.originalVoice;
    try {
      audio ??= new AudioContext();
      await audio.resume();
      if (current !== operation) return false;
      onState('Asking your local TruVoice helper…');
      const response = await fetchVoice(endpoint, {
        method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'error',
        signal: AbortSignal.any([operation.controller.signal, AbortSignal.timeout(15000)]),
        headers: {'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`},
        body: JSON.stringify({text, voice: {
          engineModeId: voice.engineModeId, speed: voice.speed, pitch: voice.pitch, raw: {engineGuid: voice.engineGuid},
        }}),
      });
      if (!response.ok) throw new Error('The original voice helper could not speak.');
      const result = await response.json();
      if (result.engine !== 'L&H TruVoice via SAPI4' || result.engineModeId !== voice.engineModeId ||
          typeof result.audioWavBase64 !== 'string' || result.audioWavBase64.length > 2800000 ||
          !Array.isArray(result.mouthTimeline) || result.mouthTimeline.length > 2048) {
        throw new Error('The original voice helper returned an invalid preview.');
      }
      const bytes = Uint8Array.from(atob(result.audioWavBase64), char => char.charCodeAt(0));
      const buffer = await audio.decodeAudioData(bytes.buffer);
      if (current !== operation) return false;
      const source = audio.createBufferSource();
      const gain = audio.createGain();
      operation.source = source;
      source.buffer = buffer;
      gain.gain.value = profile.volume;
      source.connect(gain);
      gain.connect(audio.destination);
      return await new Promise(resolve => {
        operation.finish = completed => {
          source.onended = null;
          source.disconnect();
          gain.disconnect();
          operation.clearMouth?.();
          if (current === operation) current = undefined;
          resolve(completed);
        };
        source.onended = () => operation.finish(true);
        const startAt = audio.currentTime;
        source.start(startAt);
        operation.clearMouth = onMouthPlayback?.(result.mouthTimeline, () => (audio.currentTime - startAt) * 1000);
        onState('Original L&H TruVoice · Local Windows SAPI4');
      });
    } catch {
      if (operation.controller.signal.aborted) return false;
      if (current === operation) current = undefined;
      operation.finish?.(false);
      return null;
    }
  }

  return {
    speak, stop,
    active: () => current !== undefined,
    dispose() { stop(); if (audio) void audio.close().catch(() => {}); },
  };
}
