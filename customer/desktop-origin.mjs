export function desktopOrigin(value, site) {
  if (!value) return null;
  try {
    const url = new URL(value), parent = new URL(site);
    const local = origin => ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname);
    const secure = url.protocol === 'https:' || (url.protocol === 'http:' && local(url) && local(parent));
    return secure && url.origin !== parent.origin && !url.username && !url.password &&
      url.href === url.origin + '/' ? url.origin : null;
  } catch { return null; }
}
