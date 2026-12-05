// reader-article.js: Reader mode's article, read out of a page's HTML with
// Mozilla's Readability (vendored as ./readability.js) and reduced to an
// allowlist of tags and attributes. The pane renders the result in a
// scriptless sandbox on top of that.

import { Readability } from './readability.js';

/** Readability over the page's HTML. Returns { title, byline, content, length } or null. */
export function readerArticle(html, url) {
  if (typeof Readability !== 'function') return null;
  let doc;
  try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); } catch { return null; }
  try { const base = doc.createElement('base'); base.href = url; doc.head.insertBefore(base, doc.head.firstChild); } catch { /* ignore */ }
  let article = null;
  try { article = new Readability(doc, { keepClasses: false }).parse(); } catch { article = null; }
  if (!article || !article.content || (article.length || 0) < 200) return null;
  return { title: article.title || '', byline: article.byline || '', content: sanitizeReaderHtml(article.content, url), length: article.length || 0 };
}
const READER_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'A', 'IMG', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'EM', 'STRONG', 'B', 'I', 'U', 'S', 'BR', 'HR', 'FIGURE', 'FIGCAPTION', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'DIV', 'SPAN', 'SECTION', 'ARTICLE', 'ASIDE', 'SUP', 'SUB', 'SMALL', 'CITE', 'Q', 'DL', 'DT', 'DD', 'TIME', 'ABBR', 'MARK', 'PICTURE', 'SOURCE']);
/** Allowlist tags and attributes; drop scripts, forms, embeds, handlers and javascript: URLs. Rendered in a scriptless sandbox on top of that. */
function sanitizeReaderHtml(html, baseUrl) {
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = doc.getElementById('root');
  const walk = (node) => {
    for (const child of [...node.children]) {
      if (!READER_TAGS.has(child.tagName)) { child.replaceWith(...child.childNodes); walk(node); return; }
      for (const attr of [...child.attributes]) {
        const n = attr.name.toLowerCase();
        const v = attr.value;
        const keep = (n === 'href' && child.tagName === 'A') || (n === 'src' && (child.tagName === 'IMG' || child.tagName === 'SOURCE')) || n === 'alt' || n === 'title' || (n === 'srcset' && child.tagName === 'IMG') || n === 'colspan' || n === 'rowspan' || n === 'datetime';
        if (!keep) { child.removeAttribute(attr.name); continue; }
        if (n === 'href' || n === 'src') {
          let abs = '';
          try { abs = new URL(v, baseUrl).toString(); } catch { abs = ''; }
          if (!/^https?:/i.test(abs)) child.removeAttribute(attr.name); else child.setAttribute(attr.name, abs);
        }
      }
      if (child.tagName === 'A') { child.setAttribute('target', '_blank'); child.setAttribute('rel', 'noopener noreferrer'); }
      if (child.tagName === 'IMG') child.setAttribute('loading', 'lazy');
      walk(child);
    }
  };
  walk(root);
  return root.innerHTML;
}
