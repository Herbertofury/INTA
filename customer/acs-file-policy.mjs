const MAX_ACS_BYTES = 16 * 1024 * 1024;
export function validateAcsFile(file) {
  if (!file || !/\.acs$/i.test(file.name || '')) throw new Error('Choose a Microsoft Agent .ACS character file.');
  if (!Number.isSafeInteger(file.size) || file.size < 36 || file.size > MAX_ACS_BYTES) throw new Error('The .ACS file must be between 36 bytes and 16 MB.');
  return true;
}
