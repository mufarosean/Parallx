// browserSiteIcon.cjs — a site's own icon, for its tab in the Browser's list.
//
// The icon is fetched in the tab's own session, so it goes through that
// session's blocking, HTTPS upgrade and cookie rules and never through the
// app's. It is handed to the page as a data URL: the workbench never loads
// anything from the site itself. Small icons only; anything else is dropped.
'use strict';

const MAX_BYTES = 64 * 1024;
const IMAGE_TYPE = /^image\/(png|x-icon|vnd\.microsoft\.icon|svg\+xml|gif|jpeg|webp|avif|bmp)\b/i;

/** The first icon of `urls` that loads, as a data URL; null when none does. */
async function siteIcon(wc, urls) {
  if (!wc || wc.isDestroyed() || !Array.isArray(urls)) return null;
  for (const url of urls.slice(0, 3)) {
    if (typeof url !== 'string') continue;
    if (/^data:image\//i.test(url)) return url.length <= MAX_BYTES * 1.4 ? url : null;
    if (!/^https?:\/\//i.test(url)) continue;
    try {
      const res = await wc.session.fetch(url, { credentials: 'omit' });
      if (!res.ok) continue;
      const type = (res.headers.get('content-type') || '').split(';')[0].trim();
      if (!IMAGE_TYPE.test(type)) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > MAX_BYTES) continue;
      return `data:${type};base64,${buf.toString('base64')}`;
    } catch { /* blocked, offline or refused: try the next */ }
  }
  return null;
}

module.exports = { siteIcon };
