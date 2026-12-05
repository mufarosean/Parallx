// address.js: what the Browser makes of text typed in its address bar, and
// the small questions it asks of an address.

export const NEWTAB = 'about:newtab';
export const INTERNAL_PAGES = new Set(['about:newtab', 'about:bookmarks', 'about:history', 'about:shields']);
export const SEARCH_ENGINES = {
  duckduckgo: { label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  brave: { label: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
  startpage: { label: 'Startpage', url: 'https://www.startpage.com/do/search?q=%s' },
  google: { label: 'Google', url: 'https://www.google.com/search?q=%s' },
};

export function isLocalHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '0.0.0.0') return true;
  if (h.includes(':')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  if (!h.includes('.')) return true;
  return false;
}
export function parseOmnibox(text, engineKey) {
  const raw = String(text || '').trim();
  const engine = SEARCH_ENGINES[engineKey] || SEARCH_ENGINES.duckduckgo;
  if (!raw) return { kind: 'url', url: NEWTAB };
  if (INTERNAL_PAGES.has(raw) || raw === 'about:blank') return { kind: 'url', url: raw };
  if (/^view-source:https?:\/\//i.test(raw)) {
    try { return { kind: 'url', url: `view-source:${new URL(raw.slice('view-source:'.length)).toString()}` }; } catch { /* search */ }
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try { return { kind: 'url', url: new URL(raw).toString() }; } catch { /* search */ }
  }
  const hostPart = raw.split(/[/?#]/)[0];
  const looksLikeHost = !/\s/.test(raw) && (
    /^localhost(:\d+)?$/i.test(hostPart)
    || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(hostPart)
    || /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(hostPart)
  );
  if (looksLikeHost) {
    const scheme = isLocalHost(hostPart.replace(/:\d+$/, '')) ? 'http://' : 'https://';
    try { return { kind: 'url', url: new URL(scheme + raw).toString() }; } catch { /* search */ }
  }
  return { kind: 'search', url: engine.url.replace('%s', encodeURIComponent(raw)), query: raw };
}
export function displayUrl(url) {
  if (!url || url === NEWTAB || url === 'about:blank') return '';
  return url;
}
export function hostOf(url) { try { return new URL(url).hostname; } catch { return ''; } }
export function isWebUrl(url) { return /^https?:\/\//i.test(url || ''); }
