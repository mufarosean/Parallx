// browserPolicy.cjs — the pure rules of the private browser.
//
// Everything here is a function of its arguments: no Electron, no disk, no
// clock. The bridge (browserBridge.cjs) applies these to live sessions; the
// unit tests (tests/unit/browserPolicy.test.ts) pin them down. Brave is the
// reference for what a rule should do.
'use strict';

const { getDomain, getHostname } = require('tldts');

/** Search engines the address bar can use. `%s` is the encoded query. */
const SEARCH_ENGINES = {
  duckduckgo: { label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s', home: 'https://duckduckgo.com/' },
  brave: { label: 'Brave Search', url: 'https://search.brave.com/search?q=%s', home: 'https://search.brave.com/' },
  startpage: { label: 'Startpage', url: 'https://www.startpage.com/do/search?q=%s', home: 'https://www.startpage.com/' },
  google: { label: 'Google', url: 'https://www.google.com/search?q=%s', home: 'https://www.google.com/' },
};
const DEFAULT_ENGINE = 'duckduckgo';

/** Registrable domain ("example.co.uk" for "a.b.example.co.uk"), or the host
 *  itself for names without a public suffix (localhost, intranet), or null. */
function siteKey(url) {
  try {
    const host = getHostname(String(url || ''));
    if (!host) return null;
    return (getDomain(host) || host).toLowerCase();
  } catch {
    return null;
  }
}

/** A request is third-party when its registrable domain differs from the
 *  document's. With no document URL (a top-level navigation) it is first-party. */
function isThirdParty(requestUrl, documentUrl) {
  const req = siteKey(requestUrl);
  const doc = siteKey(documentUrl);
  if (!req || !doc) return false;
  return req !== doc;
}

/** Hosts that never get an HTTPS upgrade: loopback, link-local, private, IP literals, single-label names. */
function isLocalHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '0.0.0.0') return true;
  if (h.includes(':')) return true; // IPv6 literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true; // any IPv4 literal
  if (!h.includes('.')) return true; // intranet name
  return false;
}

/** The https:// form of an http:// URL that should be upgraded, or null. */
function httpsUpgradeTarget(url) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  if (u.protocol !== 'http:') return null;
  if (isLocalHost(u.hostname)) return null;
  u.protocol = 'https:';
  if (u.port === '80') u.port = '';
  return u.toString();
}

/** What the address bar does with typed text: a URL, or a search. */
function parseOmnibox(text, engineKey) {
  const raw = String(text || '').trim();
  const engine = SEARCH_ENGINES[engineKey] || SEARCH_ENGINES[DEFAULT_ENGINE];
  if (!raw) return { kind: 'url', url: 'about:newtab' };
  if (raw === 'about:newtab' || raw === 'about:blank') return { kind: 'url', url: raw };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) || /^(mailto|data|file):/i.test(raw)) {
    try { return { kind: 'url', url: new URL(raw).toString() }; } catch { /* fall through to search */ }
  }
  const noSpaces = !/\s/.test(raw);
  const hostPart = raw.split(/[/?#]/)[0];
  const looksLikeHost = noSpaces && (
    /^localhost(:\d+)?$/i.test(hostPart)
    || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(hostPart)
    || /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(hostPart)
  );
  if (looksLikeHost) {
    const scheme = isLocalHost(hostPart.replace(/:\d+$/, '')) ? 'http://' : 'https://';
    try { return { kind: 'url', url: new URL(scheme + raw).toString() }; } catch { /* fall through */ }
  }
  return { kind: 'search', url: engine.url.replace('%s', encodeURIComponent(raw)), query: raw };
}

/** Permission handling by name: 'allow' silently, 'ask' the user, or 'deny' outright. */
const PERMISSION_POLICY = {
  'media': 'ask',
  'geolocation': 'ask',
  'notifications': 'ask',
  'clipboard-read': 'ask',
  'pointerLock': 'ask',
  'clipboard-sanitized-write': 'allow',
  'fullscreen': 'allow',
  'display-capture': 'deny',
  'midi': 'deny',
  'midiSysex': 'deny',
  'openExternal': 'deny',
  'window-management': 'deny',
  'idle-detection': 'deny',
  'keyboardLock': 'deny',
  'storage-access': 'deny',
  'top-level-storage-access': 'deny',
  'speaker-selection': 'deny',
  'hid': 'deny',
  'serial': 'deny',
  'usb': 'deny',
  'background-sync': 'deny',
  'unknown': 'deny',
};
function permissionPolicy(name) {
  return PERMISSION_POLICY[name] || 'deny';
}

/** What the assistant's profile never gets, even where the user's tabs are
 *  allowed silently: a page going fullscreen over the app, or writing the
 *  user's clipboard, on a click the model made. */
const AGENT_DENIED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write']);
/** The assistant's profile asks nobody: a permission is granted only when it
 *  is silent for everyone and not one of AGENT_DENIED_PERMISSIONS. */
function agentPermission(name) {
  return permissionPolicy(name) === 'allow' && !AGENT_DENIED_PERMISSIONS.has(name);
}

// ── Private addresses ──
// The assistant's pages never reach this machine or the local network. These
// rules know a private destination by its form alone: the loopback, private,
// link-local and other reserved ranges webFetch refuses (webFetchBridge.cjs),
// and the names reserved for local use. A public-looking name that resolves
// to a private address is the broker's check at browserOpen: a request
// filter cannot wait on DNS.
const PRIVATE_V4_RANGES = [
  ['0.0.0.0', 8],        // "this host on this network"
  ['10.0.0.0', 8],       // private
  ['100.64.0.0', 10],    // carrier-grade NAT
  ['127.0.0.0', 8],      // loopback
  ['169.254.0.0', 16],   // link-local, cloud metadata
  ['172.16.0.0', 12],    // private
  ['192.0.0.0', 24],     // IETF protocol assignments
  ['192.0.2.0', 24],     // TEST-NET-1
  ['192.168.0.0', 16],   // private
  ['198.18.0.0', 15],    // benchmarking
  ['198.51.100.0', 24],  // TEST-NET-2
  ['203.0.113.0', 24],   // TEST-NET-3
  ['224.0.0.0', 4],      // multicast
  ['240.0.0.0', 4],      // reserved, broadcast
];
/** Names reserved for local use, alone or as a suffix: never a public site. */
const PRIVATE_NAME_SUFFIXES = ['localhost', 'local', 'home.arpa', 'internal'];

function ipv4Number(text) {
  const parts = String(text).split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = n * 256 + Number(p);
  }
  return n;
}
function isPrivateV4(n) {
  return PRIVATE_V4_RANGES.some(([base, prefix]) => {
    const size = 2 ** (32 - prefix);
    return Math.floor(n / size) === Math.floor(ipv4Number(base) / size);
  });
}
/** The eight 16-bit words of an IPv6 literal (an IPv4 tail allowed), or null. */
function ipv6Words(text) {
  let s = String(text).split('%')[0];
  const tail = /(^|:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (tail) {
    const n = ipv4Number(tail[2]);
    if (n === null) return null;
    s = `${s.slice(0, s.length - tail[2].length)}${Math.floor(n / 65536).toString(16)}:${(n % 65536).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const split = (h) => (h ? h.split(':') : []);
  const head = split(halves[0]);
  const rest = halves.length === 2 ? split(halves[1]) : [];
  const gap = 8 - head.length - rest.length;
  if (halves.length === 2 ? gap < 1 : gap !== 0) return null;
  const all = [...head, ...new Array(halves.length === 2 ? gap : 0).fill('0'), ...rest];
  if (!all.every((w) => /^[0-9a-f]{1,4}$/i.test(w))) return null;
  return all.map((w) => parseInt(w, 16));
}
function isPrivateV6(w) {
  const zeros = (from, to) => w.slice(from, to).every((x) => x === 0);
  if (zeros(0, 8)) return true;                     // :: unspecified
  if (zeros(0, 7) && w[7] === 1) return true;       // ::1 loopback
  if ((w[0] & 0xff80) === 0xfe80) return true;      // fe80::/10 link-local, fec0::/10 site-local
  if ((w[0] & 0xfe00) === 0xfc00) return true;      // fc00::/7 unique local
  if ((w[0] & 0xff00) === 0xff00) return true;      // ff00::/8 multicast
  // An IPv4 address carried in IPv6: mapped (::ffff:a.b.c.d), compatible (::a.b.c.d), NAT64 (64:ff9b::a.b.c.d).
  const carried = (zeros(0, 5) && (w[5] === 0xffff || w[5] === 0)) || (w[0] === 0x64 && w[1] === 0xff9b && zeros(2, 6));
  return carried ? isPrivateV4(w[6] * 65536 + w[7]) : false;
}
/** A hostname the way Chromium writes it: lower case, IPv4 in dotted
 *  decimal (so 2130706433 and 0x7f.1 are 127.0.0.1), IPv6 without brackets,
 *  no trailing dot. */
function canonicalHost(hostname) {
  let h = String(hostname || '').trim().toLowerCase();
  if (!h) return '';
  if (h.includes(':') && !h.startsWith('[')) h = `[${h}]`;
  try { h = new URL(`http://${h}/`).hostname; } catch { /* leave it as written */ }
  return h.replace(/^\[|\]$/g, '').replace(/\.$/, '');
}
/** Is this hostname private by its form alone: a loopback, private,
 *  link-local or reserved IP literal, or a name reserved for local use
 *  (localhost, *.localhost, *.local, *.home.arpa, *.internal)? */
function isPrivateHostLiteral(hostname) {
  const h = canonicalHost(hostname);
  if (!h) return false;
  if (PRIVATE_NAME_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`))) return true;
  if (h.includes(':')) { const w = ipv6Words(h); return !!w && isPrivateV6(w); }
  const n = ipv4Number(h);
  return n !== null && isPrivateV4(n);
}
/** The hostnames in a comma-separated list, canonical, as a Set
 *  (PARALLX_BROWSER_AGENT_ALLOW_LOCAL: "127.0.0.1,localhost"). */
function parseHostList(value) {
  const out = new Set();
  for (const part of String(value || '').split(',')) { const h = canonicalHost(part); if (h) out.add(h); }
  return out;
}
/** Does the assistant's profile refuse this URL? Yes when its host is a
 *  private literal (isPrivateHostLiteral) not named in `allowed`, a Set from
 *  parseHostList. A URL with no host (data:, about:) is not an address. */
function privateAddressRefused(url, allowed) {
  let host = '';
  try { host = new URL(String(url)).hostname; } catch { return false; }
  const h = canonicalHost(host);
  if (!h || !isPrivateHostLiteral(h)) return false;
  return !(allowed && typeof allowed.has === 'function' && allowed.has(h));
}

/** Per-site settings, the shield's switches. `redirects` true lets the site
 *  send the tab to another site on its own (navigationDecision). */
const COOKIE_MODES = ['block-third-party', 'block-all', 'allow'];
function defaultSite() {
  return { shields: true, cookies: 'block-third-party', https: true, redirects: false };
}
function normalizeSite(raw) {
  const d = defaultSite();
  if (!raw || typeof raw !== 'object') return d;
  return {
    shields: typeof raw.shields === 'boolean' ? raw.shields : d.shields,
    cookies: COOKIE_MODES.includes(raw.cookies) ? raw.cookies : d.cookies,
    https: typeof raw.https === 'boolean' ? raw.https : d.https,
    redirects: typeof raw.redirects === 'boolean' ? raw.redirects : d.redirects,
  };
}

// ── Cookies in a third-party context ──
// Chromium's third-party cookie blocking is not in Electron, so it is done
// on the wire: Cookie stripped from third-party requests, Set-Cookie from
// third-party responses. One exception, the one Chrome and Brave make: a
// cookie the response marks Partitioned (CHIPS) belongs to this embedding
// site alone and cannot follow the user anywhere else, so it may be set;
// Chromium stores it under the top-level site. On the way out the wire
// cannot tell a partitioned cookie from an unpartitioned one, so the bridge
// remembers, per (third party, top-level site), the names it let in and
// sends only those (filterCookieHeader).
/** The Set-Cookie values that carry Partitioned (and Secure, which Chromium requires of them). */
function partitionedSetCookies(values) {
  const out = [];
  for (const v of Array.isArray(values) ? values : [values]) {
    if (typeof v !== 'string') continue;
    if (/;\s*partitioned\s*(;|$)/i.test(v) && /;\s*secure\s*(;|$)/i.test(v)) out.push(v);
  }
  return out;
}
/** The name a Set-Cookie value sets, or ''. */
function cookieNameOf(setCookie) {
  const m = /^\s*([^=;\s]+)=/.exec(String(setCookie || ''));
  return m ? m[1] : '';
}
/** A Cookie header reduced to the named cookies; '' when none remain. */
function filterCookieHeader(header, keepNames) {
  if (!keepNames || typeof keepNames.has !== 'function' || !keepNames.size) return '';
  const kept = [];
  for (const part of String(header || '').split(';')) {
    const p = part.trim();
    if (!p) continue;
    const eq = p.indexOf('=');
    if (keepNames.has(eq > 0 ? p.slice(0, eq) : p)) kept.push(p);
  }
  return kept.join('; ');
}

// ── Tracking links ──
// Brave's debouncing and query filtering, in short form. A link that exists
// to log the click before sending the user on (google.com/url?q=...,
// l.facebook.com/l.php?u=...) is taken straight to where it was going, before
// any connection to the logger. A link carrying a click identifier meant to
// tie this visit to an ad or a mailing (fbclid, gclid, mc_eid...) loses it.
// Campaign labels (utm_*) stay: they name a campaign, not a person, and
// Brave and Firefox both leave them. Neither touches a same-site navigation.
const DEBOUNCE_RULES = [
  { host: /(^|\.)google\.[a-z.]+$/i, path: /^\/url$/, params: ['q', 'url'] },
  { host: /^(l|lm)\.facebook\.com$|^l\.messenger\.com$/i, path: /^\/l\.php$/, params: ['u'] },
  { host: /^l\.instagram\.com$/i, path: /^\/?$/, params: ['u'] },
  { host: /(^|\.)youtube\.com$/i, path: /^\/redirect$/, params: ['q'] },
  { host: /^out\.reddit\.com$/i, path: /.*/, params: ['url'] },
  { host: /^duckduckgo\.com$/i, path: /^\/l\/?$/, params: ['uddg'] },
  { host: /^steamcommunity\.com$/i, path: /^\/linkfilter\/?$/, params: ['url', 'u'] },
  { host: /^t\.umblr\.com$/i, path: /^\/redirect$/, params: ['z'] },
  { host: /^redirect\.viglink\.com$/i, path: /.*/, params: ['u'] },
  { host: /^exit\.sc$/i, path: /.*/, params: ['url'] },
  { host: /(^|\.)linkedin\.com$/i, path: /^\/safety\/go$/, params: ['url'] },
  { host: /^slack-redir\.net$/i, path: /^\/link$/, params: ['url'] },
  { host: /^l\.wl\.co$/i, path: /.*/, params: ['u'] },
  { host: /^href\.li$/i, path: /^\/?$/, raw: true },
  { host: /^r\.search\.yahoo\.com$/i, pathParam: /\/RU=([^/]+)\// },
  { host: /(^|\.)bing\.com$/i, path: /^\/ck\/a$/, params: ['u'], base64: 'a1' },
];
/** Where a click-logging link was sending the user, or null when the URL is not one. */
function debounceTarget(url) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  for (const r of DEBOUNCE_RULES) {
    if (!r.host.test(u.hostname)) continue;
    let target = null;
    if (r.raw) target = u.search.slice(1);
    else if (r.pathParam) {
      const m = r.pathParam.exec(u.pathname);
      if (m) { try { target = decodeURIComponent(m[1]); } catch { target = null; } }
    } else if (r.path.test(u.pathname)) {
      for (const p of r.params) { const v = u.searchParams.get(p); if (v) { target = v; break; } }
      if (target && r.base64) {
        if (!target.startsWith(r.base64)) return null;
        try { target = Buffer.from(target.slice(r.base64.length).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch { return null; }
      }
    }
    if (!target) continue;
    let t;
    try { t = new URL(target); } catch { return null; }
    if (t.protocol !== 'http:' && t.protocol !== 'https:') return null;
    if (t.hostname === u.hostname) return null;
    return t.toString();
  }
  return null;
}
const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'twclid', 'ttclid', 'yclid', 'igshid', 'igsh',
  'mc_eid', 'mkt_tok', '_openstat', 'oly_anon_id', 'oly_enc_id', 'vero_conv', 'vero_id', 'wickedid', 'rb_clickid', 's_cid',
  'ml_subscriber', 'ml_subscriber_hash', '_hsenc', '__hssc', '__hstc', '__hsfp', 'hsctatracking', '__s', 'srsltid',
  'ss_email_id', 'bsft_uid', 'bsft_clkid', 'vgo_ee', 'guce_referrer', 'guce_referrer_sig', '_branch_match_id',
]);
/** The URL without its click identifiers, or null when there were none (or the navigation stays on the site). */
function stripTrackingParams(url, referrer) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.search) return null;
  const from = referrer ? siteKey(referrer) : null;
  if (from && from === siteKey(url)) return null;
  let changed = false;
  for (const k of [...u.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(k.toLowerCase())) { u.searchParams.delete(k); changed = true; }
  }
  return changed ? u.toString() : null;
}

/** 'allow' the cookie header through or 'strip' it, for one request under one site's settings. */
function cookieDecision(site, requestUrl, documentUrl) {
  const s = normalizeSite(site);
  if (s.cookies === 'allow') return 'allow';
  if (s.cookies === 'block-all') return 'strip';
  return isThirdParty(requestUrl, documentUrl) ? 'strip' : 'allow';
}

/** A safe file name for a download: no path separators, no control characters, bounded length. */
function sanitizeFilename(name) {
  // Last path segment only, then no separators, reserved or control characters.
  let n = String(name || 'download').split(/[\\/]/).pop().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  if (!n) n = 'download';
  if (n.length > 150) {
    const dot = n.lastIndexOf('.');
    const ext = dot > 0 ? n.slice(dot) : '';
    n = n.slice(0, 150 - ext.length) + ext;
  }
  return n;
}

/** The file name an address suggests for Save As: its last path segment, made safe; "download" when it has none. */
function downloadName(url) {
  let seg = '';
  try { const u = new URL(String(url)); if (/^https?:$/.test(u.protocol)) seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || ''); } catch { seg = ''; }
  return sanitizeFilename(seg || 'download');
}

// ── A picture's real type, for Save Image As ──
// Many pictures come from addresses with no extension (/photo/123, /img?id=7),
// so the name and the dialog's file type follow what the picture is: the
// response's Content-Type, or failing that the file's first bytes.
const IMAGE_TYPES = [
  { mime: 'image/png', name: 'PNG Image', extensions: ['png'] },
  { mime: 'image/jpeg', name: 'JPEG Image', extensions: ['jpg', 'jpeg', 'jpe', 'jfif'] },
  { mime: 'image/gif', name: 'GIF Image', extensions: ['gif'] },
  { mime: 'image/webp', name: 'WebP Image', extensions: ['webp'] },
  { mime: 'image/avif', name: 'AVIF Image', extensions: ['avif'] },
  { mime: 'image/svg+xml', name: 'SVG Image', extensions: ['svg'] },
  { mime: 'image/bmp', name: 'BMP Image', extensions: ['bmp'] },
  { mime: 'image/x-icon', name: 'Icon', extensions: ['ico'] },
  { mime: 'image/tiff', name: 'TIFF Image', extensions: ['tif', 'tiff'] },
  { mime: 'image/heic', name: 'HEIC Image', extensions: ['heic'] },
  { mime: 'image/jxl', name: 'JPEG XL Image', extensions: ['jxl'] },
];
const IMAGE_MIME_ALIASES = { 'image/jpg': 'image/jpeg', 'image/pjpeg': 'image/jpeg', 'image/x-png': 'image/png', 'image/vnd.microsoft.icon': 'image/x-icon', 'image/x-ms-bmp': 'image/bmp', 'image/heif': 'image/heic' };

/** The picture type a Content-Type names ("image/webp; charset=x" too), or null when it names none we know. */
function imageTypeFromMime(contentType) {
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  const key = IMAGE_MIME_ALIASES[mime] || mime;
  return IMAGE_TYPES.find((t) => t.mime === key) || null;
}

/** The picture type a file's first bytes show, or null. `bytes` is a Buffer or Uint8Array; 32 bytes are enough (SVG wants more). */
function sniffImageType(bytes) {
  const b = bytes && bytes.length ? Buffer.from(bytes) : null;
  if (!b || b.length < 4) return null;
  const at = (i, str) => b.length >= i + str.length && b.toString('latin1', i, i + str.length) === str;
  const is = (mime) => IMAGE_TYPES.find((t) => t.mime === mime);
  if (b[0] === 0x89 && at(1, 'PNG')) return is('image/png');
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return is('image/jpeg');
  if (at(0, 'GIF87a') || at(0, 'GIF89a')) return is('image/gif');
  if (at(0, 'RIFF') && at(8, 'WEBP')) return is('image/webp');
  if (at(4, 'ftyp')) {
    const brand = b.toString('latin1', 8, 12);
    if (brand === 'avif' || brand === 'avis') return is('image/avif');
    if (['heic', 'heix', 'hevc', 'hevx'].includes(brand)) return is('image/heic');
    // A general brand first (mif1, msf1): the compatible brands that follow say which.
    const rest = b.toString('latin1', 16, Math.min(b.length, 64));
    if (/avif|avis/.test(rest)) return is('image/avif');
    if (/heic|heix/.test(rest)) return is('image/heic');
    return null;
  }
  if (at(0, 'BM') && b.length >= 14 && b.readUInt32LE(6) === 0) return is('image/bmp');
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return is('image/x-icon');
  if (at(0, 'II*\u0000') || at(0, 'MM\u0000*')) return is('image/tiff');
  if ((b[0] === 0xff && b[1] === 0x0a) || at(0, '\u0000\u0000\u0000\u000cJXL ')) return is('image/jxl');
  if (startsAsSvg(b.toString('utf8', 0, Math.min(b.length, 1024)))) return is('image/svg+xml');
  return null;
}

/** Whether text opens as an SVG document: `<svg` after an optional XML declaration, comments and doctype. One pass, no backtracking. */
function startsAsSvg(text) {
  let t = String(text).replace(/^\ufeff/, '').trimStart();
  for (let n = 0; n < 32; n++) {
    const close = t.startsWith('<?xml') ? '?>' : t.startsWith('<!--') ? '-->' : /^<!doctype\s/i.test(t) ? '>' : null;
    if (!close) break;
    const end = t.indexOf(close, 2);
    if (end < 0) return false;
    t = t.slice(end + close.length).trimStart();
  }
  return /^<svg[\s>]/i.test(t);
}

/**
 * The Referer a request for `targetUrl` made for the page at `pageUrl` may
 * carry, as the page's own request would under the default referrer policy:
 * the whole address to the page's own origin, the origin alone elsewhere,
 * none from https down to http. '' when there is none.
 */
function refererFor(pageUrl, targetUrl) {
  try {
    const page = new URL(String(pageUrl));
    const target = new URL(String(targetUrl));
    if (!/^https?:$/.test(page.protocol) || !/^https?:$/.test(target.protocol)) return '';
    if (page.origin === target.origin) { page.hash = ''; page.username = ''; page.password = ''; return page.href; }
    if (page.protocol === 'https:' && target.protocol === 'http:') return '';
    return `${page.origin}/`;
  } catch { return ''; }
}

/** The picture type of a response: what its Content-Type names, else what its first bytes show. */
function imageTypeOf(contentType, bytes) {
  return imageTypeFromMime(contentType) || sniffImageType(bytes);
}

/**
 * The name to propose for a picture of `type`: `name` with the type's
 * extension. A name that already ends in one of the type's extensions is
 * kept; another picture's extension (pic.jpg that is really WebP) is replaced;
 * anything else (photo, v1.2-thumb, image.php) gets the extension added.
 * A lone "download" becomes "image".
 */
function imageSaveName(name, type) {
  const base = sanitizeFilename(name);
  if (!type) return base;
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
  if (ext && type.extensions.includes(ext)) return base;
  const other = ext && IMAGE_TYPES.some((t) => t.extensions.includes(ext));
  const stem = (other ? base.slice(0, dot) : (base === 'download' ? 'image' : base)).slice(0, 140).replace(/[. ]+$/, '') || 'image';
  return sanitizeFilename(`${stem}.${type.extensions[0]}`);
}

/** The save dialog's file types for a picture of `type`: its own first, so the dialog adds its extension, then all files. */
function imageSaveFilters(type) {
  return type ? [{ name: type.name, extensions: [...type.extensions] }, { name: 'All Files', extensions: ['*'] }] : undefined;
}

/** A path in `dir` for `filename` that does not exist yet, adding " (n)" before the extension. */
function downloadTarget(dir, filename, exists, sep) {
  const s = sep || (String(dir).includes('\\') ? '\\' : '/');
  const base = sanitizeFilename(filename);
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : '';
  const root = String(dir).replace(/[\\/]+$/, '');
  let candidate = `${root}${s}${base}`;
  for (let n = 2; exists(candidate) && n < 1000; n++) candidate = `${root}${s}${stem} (${n})${ext}`;
  return candidate;
}

// ── User activation ──
// Chromium's popup blocker and its navigation throttles are not part of
// Electron, so the notion they rest on is rebuilt here: transient user
// activation. The page has it for a few seconds after the user pressed a
// mouse button or a key in it, and window.open consumes it. Everything that
// follows (popups, tab-unders, redirects) asks one question: did the user
// just act in this page, and has that act already been spent?
const ACTIVATION_MS = 5000;
const POPUP_GESTURE_MS = ACTIVATION_MS;
const NON_ACTIVATING_KEYS = new Set(['Escape', 'Esc', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'FnLock', 'Hyper', 'Super', 'Symbol', 'SymbolLock']);
/**
 * Does this input event (webContents 'input-event') grant activation? The
 * HTML rules: mousedown (not the context-menu button) and keydown (not
 * Escape, not a lone modifier). mouseup and the char event that follows a
 * keydown are the same act, not a second one: counting them doubled what a
 * click could open.
 */
function activationInput(input) {
  if (!input || typeof input !== 'object') return false;
  const t = input.type;
  if (t === 'mouseDown') return input.button !== 'right';
  if (t === 'keyDown' || t === 'rawKeyDown') return !NON_ACTIVATING_KEYS.has(String(input.key || ''));
  return false;
}

// ── Popups ──
// A page may open one new window per activation, only while the activation
// lasts, and never to a destination the filter lists would not let the page
// embed (the popunder ad networks). 'drop' is for schemes a popup may never
// carry (javascript:, data:, blob:, about:blank that the opener could only
// fill by scripting it).
function popupDecision({ url, gestureAgeMs, popupsSinceGesture, listed }) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return 'drop';
  if (listed) return 'block';
  if (!Number.isFinite(gestureAgeMs) || gestureAgeMs < 0 || gestureAgeMs > POPUP_GESTURE_MS) return 'block';
  if ((popupsSinceGesture || 0) >= 1) return 'block';
  return 'allow';
}

// ── Redirects ──
// A top-level navigation the page itself starts (a link, a script setting
// location, a meta refresh; never the address bar, Back, or a server
// redirect, which are not the page's doing) that leaves the site is judged
// by what the user did:
//   - the user just acted here and nothing has spent it: a click on a link.
//     Allowed.
//   - the user just acted here but the page already opened a window on it:
//     the tab-under, the popunder's other half (the link opens in the new
//     window and this tab slides to an ad). Blocked outright.
//   - no activation, and the document is only moments old: a redirect page
//     doing its job (sign-in, a link shortener, a consent hop). Allowed.
//   - no activation on a document the user has been sitting on: nobody
//     asked for this. Held for the user to say Continue.
// Staying on the same site is never questioned, nor is a site the user has
// marked (site.redirects), nor a page that is not web content to begin with.
const REDIRECT_GRACE_MS = 3000;
const isWebUrl = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
function navigationDecision({ fromUrl, toUrl, activationAgeMs, popupsSinceActivation, documentAgeMs, site }) {
  if (!isWebUrl(toUrl) || !isWebUrl(fromUrl)) return 'allow';
  if (!isThirdParty(toUrl, fromUrl)) return 'allow';
  if (site && site.redirects === true) return 'allow';
  const active = Number.isFinite(activationAgeMs) && activationAgeMs >= 0 && activationAgeMs <= ACTIVATION_MS;
  if (active) return (popupsSinceActivation || 0) >= 1 ? 'tab-under' : 'allow';
  if (!Number.isFinite(documentAgeMs) || documentAgeMs < REDIRECT_GRACE_MS) return 'allow';
  return 'hold';
}

/**
 * A colour the page view may be painted with between documents: a hex
 * colour or an rgb()/rgba() triple, nothing that could carry CSS or script.
 */
function isViewColor(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v) || /^#[0-9a-f]{3,4}$/i.test(v) || /^rgba?\(\s*[\d.]+%?(\s*,\s*[\d.]+%?){2}(\s*,\s*[\d.]+%?)?\s*\)$/i.test(v);
}

/**
 * Does a link clicked in the app open in a browser tab here? Only when the
 * extension has claimed links, the caller did not ask for the system browser
 * outright, and the URL is a plain http(s) address. mailto and the rest
 * always go to the system.
 */
function inAppLinkDecision(url, enabled, system) {
  if (!enabled || system) return false;
  if (typeof url !== 'string') return false;
  const u = url.trim();
  return /^https?:\/\/[^\s/?#]+/i.test(u) && !/\s/.test(u);
}

/**
 * The answer onBeforeRequest may give: a redirect of a CORS preflight
 * (OPTIONS) becomes a cancel. Electron 40 dereferences a null client when a
 * preflight is redirected and the whole main process dies (electron#52592,
 * fixed in 43+ by #53294; reproduced on 40.2.1; the stack of the owner's
 * YouTube crash in the Browser). The ad blocker's $redirect rules match by URL
 * whatever the method. The real request after a cancelled preflight fails,
 * which is what blocking it means.
 */
function beforeRequestAnswer(details, answer) {
  if (answer && answer.redirectURL && details && String(details.method).toUpperCase() === 'OPTIONS') return { cancel: true };
  return answer;
}

module.exports = {
  beforeRequestAnswer,
  SEARCH_ENGINES,
  DEFAULT_ENGINE,
  POPUP_GESTURE_MS,
  popupDecision,
  activationInput,
  navigationDecision,
  ACTIVATION_MS,
  REDIRECT_GRACE_MS,
  isViewColor,
  inAppLinkDecision,
  PERMISSION_POLICY,
  COOKIE_MODES,
  siteKey,
  isThirdParty,
  isLocalHost,
  httpsUpgradeTarget,
  parseOmnibox,
  permissionPolicy,
  AGENT_DENIED_PERMISSIONS,
  agentPermission,
  isPrivateHostLiteral,
  parseHostList,
  privateAddressRefused,
  defaultSite,
  normalizeSite,
  cookieDecision,
  partitionedSetCookies,
  cookieNameOf,
  filterCookieHeader,
  debounceTarget,
  stripTrackingParams,
  TRACKING_PARAMS,
  sanitizeFilename,
  downloadName,
  imageTypeFromMime,
  sniffImageType,
  imageTypeOf,
  imageSaveName,
  imageSaveFilters,
  refererFor,
  downloadTarget,
};
