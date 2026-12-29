// draw.mjs — xvfb-run -a node docs/mockups/canvas-beyond/draw.mjs <work folder> <dark|light> [scene,scene]
import fs from 'node:fs/promises'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { open } from './base.mjs'; import { CSS, SCENES } from './scenes.mjs'; import { repo } from '../../../tests/probes/mockup-app.mjs';
const [root, mode = 'dark', only] = process.argv.slice(2);
await fs.rm(path.resolve(root), { recursive: true, force: true });
const ICONS = JSON.parse(execFileSync('node', [path.join(repo, '.claude/skills/mockups/icons.mjs'), 'x', 'search', 'mic', 'camera', 'code'], { encoding: 'utf8' }));
const { app, page, wait, run, shot } = await open(root);
if (mode === 'light') { await run('settings.openAppearance'); await wait(1200); await page.click('[data-px-id="appearance.mode.light"]'); await wait(900); await page.keyboard.press('Escape'); await wait(500); }
await page.evaluate((css) => { const s = new CSSStyleSheet(); s.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }, CSS);
await page.evaluate((ICONS) => {
  const live = [...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent); const host = live.parentElement; const right = [...document.querySelectorAll('.canvas-top-ribbon-right')].find((e) => e.offsetParent); right.querySelector('.canvas-top-ribbon-save')?.remove(); const ribbon0 = right.innerHTML;
  let ed; const made = [];
  const c = document.createElement('canvas'); c.width = 760; c.height = 500; const g = c.getContext('2d'); // a harbour at dusk, painted: no photo of his is in the project
  let s = g.createLinearGradient(0, 0, 0, 300); s.addColorStop(0, '#3d5a80'); s.addColorStop(.7, '#e0a370'); s.addColorStop(1, '#f4d3a1'); g.fillStyle = s; g.fillRect(0, 0, 760, 300); s = g.createLinearGradient(0, 300, 0, 500); s.addColorStop(0, '#d79b6c'); s.addColorStop(1, '#27405e'); g.fillStyle = s; g.fillRect(0, 300, 760, 200); g.fillStyle = '#fbe9c6'; g.beginPath(); g.arc(520, 262, 30, 0, 7); g.fill(); g.fillStyle = '#25374d'; g.beginPath(); g.moveTo(0, 300); g.lineTo(0, 236); g.lineTo(120, 210); g.lineTo(260, 262); g.lineTo(360, 300); g.fill(); g.fillStyle = '#152131'; for (const [x, y, k] of [[170, 360, 1.4], [420, 330, 1]]) { g.beginPath(); g.moveTo(x - 60 * k, y); g.lineTo(x + 60 * k, y); g.lineTo(x + 42 * k, y + 20 * k); g.lineTo(x - 46 * k, y + 20 * k); g.fill(); g.fillRect(x - 2, y - 96 * k, 4, 96 * k); g.beginPath(); g.moveTo(x + 5, y - 92 * k); g.lineTo(x + 50 * k, y - 10); g.lineTo(x + 5, y - 10); g.fill(); }
  const textNode = (root, t) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes(t)) return n; throw new Error('no text: ' + t); };
  const h = window.__h = {
    photo: c.toDataURL('image/jpeg', .9), ic: (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`,
    reset() { made.splice(0).forEach((e) => e.remove()); right.innerHTML = ribbon0; host.style.maxWidth = ''; ed?.remove(); live.style.display = ''; ed = live.cloneNode(true); ed.removeAttribute('contenteditable'); for (const p of ed.querySelectorAll('p.is-empty')) p.remove(); live.style.display = 'none'; live.after(ed); },
    counts() { const text = [...ed.children].filter((e) => !e.matches('table, .tableWrapper') && !e.querySelector('table, .katex')).flatMap((e) => (e.matches('ul,ol') ? [...e.querySelectorAll('li')] : [e])).map((e) => e.textContent.trim()).filter(Boolean); const all = text.join(' '); const words = all.split(/\s+/).length; return { words, chars: text.join('').length, bare: all.replace(/\s/g, '').length, sentences: (all.match(/[.!?](\s|$)/g) ?? []).length, secs: Math.round(words / 238 * 60) }; },
    find: (t) => textNode(ed, t).parentElement,
    wrap(t, cls) { const n = textNode(ed, t), i = n.data.indexOf(t); const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length); const s = document.createElement('span'); s.className = cls; r.surroundContents(s); return s; },
    replace(a, b) { const n = textNode(ed, a); n.data = n.data.replace(a, b); }, replaceIn(a, b) { h.replace(a, b); },
    swap(a, html) { const n = textNode(ed, a); const s = document.createElement('span'); s.innerHTML = html; n.replaceWith(s); return s; }, cell: (t) => textNode(ed, t).parentElement,
    para(start, text) { const p = h.find(start).closest('p'); p.textContent = text; return p; },
    end(p, html, plain) { const s = document.createElement('span'); s.innerHTML = plain ? html : `<span class="car"></span>${html}`; p.append(s); return s; },
    before(p, html) { p.insertAdjacentHTML('beforebegin', html); }, after(p, html) { p.insertAdjacentHTML('afterend', html); },
    formula(on) { const f = ed.querySelector('.katex-display, .katex')?.closest('.canvas-tiptap-editor > *'); if (on) f.style.background = 'var(--px-surface-selected)', f.style.borderRadius = '6px'; return f; }, mark() {},
    narrow(w) { ed.style.maxWidth = w + 'px'; ed.style.marginLeft = '0'; },
    ribbon(html, on) { const s = document.createElement('span'); s.className = 'rib' + (on ? ' on' : ''); s.innerHTML = html; right.querySelector('.canvas-top-ribbon-favorite').before(s); return s; },
    float(x, y, html) { const d = document.createElement('div'); d.style.cssText = `position:fixed;z-index:60;left:${x}px;top:${y}px`; d.innerHTML = html; document.body.append(d); made.push(d); return d; },
    card(at, o) { const b = at.getBoundingClientRect(); const d = document.createElement('div'); d.className = 'cx'; d.style.width = o.w + 'px'; d.style.top = b.bottom + (o.dy ?? 6) + 'px'; d.style.left = (o.right !== undefined ? b.right - o.w : o.center ? b.left + (b.width - o.w) / 2 : Math.min(Math.max(b.left, 240), host.getBoundingClientRect().right - o.w - 24)) + 'px'; d.innerHTML = o.html; document.body.append(d); made.push(d); return d; },
    under(at, html) { const l = [...at.getClientRects()].pop(); return h.float(at.closest('p').getBoundingClientRect().x, l.bottom + 8, `<div style="font:400 12px/18px var(--px-font-ui);color:var(--px-text-muted)">${html}</div>`); },
    panel(w, html) { const b = host.getBoundingClientRect(); const d = document.createElement('div'); d.className = 'cx'; d.style.cssText = `width:${w}px;left:${b.right - w - 24}px;top:176px;box-shadow:none;background:transparent;border:0;padding:0`; d.innerHTML = html; document.body.append(d); made.push(d); },
    dialog(w, html) { h.float(0, 0, '<div style="position:fixed;inset:0;background:rgb(0 0 0 / .45)"></div>'); const d = document.createElement('div'); d.className = 'cx'; d.style.cssText = `z-index:70;width:${w}px;left:${(innerWidth - w) / 2}px;top:130px;padding:24px`; d.innerHTML = html; d.querySelectorAll('hr').forEach((x) => { x.style.margin = '16px -24px'; }); document.body.append(d); made.push(d); },
  };
}, ICONS);
for (const [name, fn] of Object.entries(SCENES)) {
  if (only && !only.split(',').includes(name)) continue;
  const err = await page.evaluate((src) => { try { window.__h.reset(); (0, eval)(`(${src})`)(window.__h); return null; } catch (e) { return String(e); } }, fn.toString());
  if (err) console.log(name, err); await wait(350); await shot(`${mode}-${name}`);
}
await app.close(); console.log('drawn'); process.exit(0);
