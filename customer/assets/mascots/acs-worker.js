import { convertAcs } from './acs-convert.js';
self.onmessage = event => {
  try {
    const result = convertAcs(event.data);
    self.postMessage({ result }, [result.rgba.buffer, ...Object.values(result.sounds).map(bytes => bytes.buffer)]);
  } catch (error) { self.postMessage({ error: error.message || 'This ACS character could not be read.' }); }
};
