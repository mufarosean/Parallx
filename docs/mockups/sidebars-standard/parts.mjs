// parts.mjs — the standard's parts, drawn with the app's own tokens, and its three looks (sx-a, sx-b, sx-c).
export const CSS = `
.sx { flex: 1 1 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; font-family: var(--px-font-ui); font-size: 13px; line-height: 20px; color: var(--px-text-secondary); font-feature-settings: 'tnum' 1; }
.sx * { box-sizing: border-box; }
.sx-body { flex: 1 1 auto; min-height: 0; overflow: hidden; }
.sx-row { position: relative; display: flex; align-items: center; height: 28px; margin: 0 8px 1px calc(32px + var(--d, 0) * 20px); padding: 0 8px; border-radius: var(--px-radius-md); }
.sx-row > svg.sx-ic, .sx-slot { flex: none; width: 16px; height: 16px; margin-right: 6px; color: var(--px-text-muted); display: inline-flex; align-items: center; justify-content: center; }
.sx-row.is-words { --slot: 0; }
.sx-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sx-count { flex: none; margin-left: 8px; font-size: 12px; color: var(--px-text-muted); }
.sx-chev { position: absolute; left: -14px; width: 14px; height: 14px; color: var(--px-text-muted); }
.sx-row.cur { background: var(--px-surface-selected); color: var(--px-text); font-weight: 600; }
.sx-row.cur .sx-ic { color: var(--px-accent-text, var(--px-accent)); }
.sx-row.cur .sx-count { color: var(--px-text-secondary); font-weight: 400; }
.sx-row.make { color: var(--px-text); } .sx-row.make .sx-ic { color: var(--px-text); }
.sx-row.warn .sx-count { color: var(--px-danger); } .sx-row.hot .sx-count { color: var(--px-accent-text, var(--px-accent)); font-weight: 600; }
.sx-row.zero { color: var(--px-text-muted); }
.sx-mark { flex: none; width: 14px; height: 14px; margin: 0 -3px 0 15px; color: var(--px-text-muted); } .sx-row .sx-mark:last-child { margin-right: 5px; }
.sx-row.two { height: 44px; } .sx-row.two .sx-name small { display: block; font-size: 12px; line-height: 16px; font-weight: 400; color: var(--px-text-muted); overflow: hidden; text-overflow: ellipsis; } .sx-row.two .sx-name { line-height: 18px; }
.sx-prog { position: absolute; left: 30px; right: 8px; bottom: 2px; height: 2px; border-radius: 2px; background: var(--px-border); } .sx-prog i { display: block; height: 100%; border-radius: 2px; background: var(--px-accent); }
.sx-bar { flex: none; width: 36px; height: 4px; border-radius: 2px; margin-left: 8px; background: var(--px-border); display: flex; overflow: hidden; } .sx-bar i { height: 100%; }
.sx-g { background: var(--px-success); } .sx-m { background: var(--px-warning); } .sx-h { background: var(--px-danger); }
.sx-dot { width: 8px; height: 8px; border-radius: 50%; } .sx-dot.none { border: 1.5px solid var(--px-text-faint); } .sx-dot.live { background: var(--px-accent); box-shadow: 0 0 0 3px var(--px-accent-soft); }
.sx-box { width: 14px; height: 14px; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; color: var(--px-text-on-accent); } .sx-box svg { width: 10px; height: 10px; stroke-width: 3.5; }
.sx-tag { flex: none; font-size: 12px; color: var(--px-text-muted); margin-left: 8px; }
.sx-label { display: flex; align-items: center; height: 24px; margin: 18px 0 4px 16px; font-size: 12px; font-weight: 600; color: var(--px-text-muted); }
.sx-label > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .sx-label b { font-weight: 400; margin-left: 8px; flex: none; }
.sx-label .sx-sp { flex: 1; } .sx-label svg { flex: none; width: 14px; height: 14px; margin-right: 13px; } .sx-label svg + svg { margin-left: -1px; }
.sx-find { display: flex; align-items: center; height: 28px; margin: 0 8px 9px 32px; padding: 0 8px; border-radius: var(--px-radius-md); background: var(--px-surface-hover); color: var(--px-text-muted); } .sx-find svg { width: 14px; height: 14px; margin: 0 7px 0 1px; }
.sx-foot { flex: none; padding: 8px 0 6px; }
.sx-head { flex: none; } .sx-head h2 { margin: 0; font: inherit; color: var(--px-text); }
.sx-line { font-size: 12px; line-height: 16px; color: var(--px-text-muted); }
.sx-lead strong { font-variant-numeric: lining-nums tabular-nums; }
.sx-lead { display: flex; align-items: baseline; flex-wrap: wrap; } .sx-lead .sx-lbar { flex: 1 0 100%; height: 4px; border-radius: 2px; background: var(--px-border); overflow: hidden; } .sx-lbar i { display: block; height: 100%; border-radius: 2px; background: var(--px-accent); }
.sx-btn { margin-left: auto; align-self: center; height: 24px; padding: 0 10px; border-radius: var(--px-radius-md); font-size: 12px; font-weight: 600; line-height: 24px; background: var(--px-accent); color: var(--px-text-on-accent); }
.sx-tiles { display: flex; gap: 8px; margin: 0 8px 10px 32px; } .sx-tiles i { flex: 1; height: 32px; border-radius: var(--px-radius-md); background: var(--px-surface-hover); display: flex; align-items: center; justify-content: center; font-style: normal; font-weight: 600; font-size: 13px; color: var(--px-text-secondary); }
.sx-seg { display: flex; height: 28px; margin: 0 8px 1px 32px; padding: 2px; border-radius: var(--px-radius-md); background: var(--px-surface-hover); } .sx-seg span { flex: 1; text-align: center; line-height: 24px; border-radius: 4px; font-size: 12px; color: var(--px-text-muted); } .sx-seg span:first-child { background: var(--px-surface-selected); color: var(--px-text); font-weight: 600; }
.sx-month { margin: 18px 12px 0 12px; font-size: 12px; } .sx-month header { display: flex; align-items: center; height: 24px; margin: 0 0 4px 4px; font-weight: 600; color: var(--px-text-muted); } .sx-month header svg { width: 14px; height: 14px; margin-left: 12px; } .sx-month header span { flex: 1; }
.sx-month div { display: grid; grid-template-columns: repeat(7, 1fr); text-align: center; line-height: 24px; } .sx-month u { text-decoration: none; color: var(--px-text-muted); } .sx-month s { text-decoration: none; color: var(--px-text-faint); } .sx-month em { font-style: normal; justify-self: center; width: 24px; border-radius: 50%; background: var(--px-accent); color: var(--px-text-on-accent); font-weight: 600; }
/* A: one voice. The app's text face for everything; the name a step larger than the rows. */
.sx-a .sx-head { padding: 10px 16px 12px; } .sx-a h2 { font-size: 16px; line-height: 22px; font-weight: 600; } .sx-a .sx-line { margin-top: 1px; }
.sx-a .sx-lead { margin-top: 8px; gap: 0 6px; font-size: 13px; } .sx-a .sx-lead strong { font-size: 16px; font-weight: 600; color: var(--px-text); } .sx-a .sx-lbar { margin-top: 8px; }
/* B: the masthead. The name in the app's display face, with the one figure that matters today set in it too. */
.sx-b .sx-head { padding: 12px 16px 16px; } .sx-b h2 { font-family: var(--px-font-display); font-size: 26px; line-height: 30px; font-weight: 400; letter-spacing: -.01em; } .sx-b .sx-line { margin-top: 3px; }
.sx-b .sx-lead { margin-top: 12px; gap: 0 8px; font-size: 13px; } .sx-b .sx-lead strong { font-family: var(--px-font-display); font-size: 26px; line-height: 26px; font-weight: 400; color: var(--px-text); } .sx-b .sx-lbar { margin-top: 10px; }
/* C: sections lead. No name (it stands lit in the tool list above); the sections are the headings. */
.sx-c .sx-head { padding: 12px 16px 12px; } .sx-c h2 { display: none; } .sx-c .sx-line { font-size: 13px; line-height: 20px; }
.sx-c .sx-lead { margin-top: 4px; gap: 0 6px; } .sx-c .sx-lead strong { font-size: 16px; font-weight: 600; color: var(--px-text); } .sx-c .sx-lbar { margin-top: 8px; }
.sx-c .sx-label { height: 28px; margin-top: 20px; font-size: 16px; color: var(--px-text); } .sx-c .sx-label b { font-size: 12px; color: var(--px-text-muted); } .sx-c .sx-label svg { color: var(--px-text-muted); } .sx-c .sx-month header { font-size: 16px; color: var(--px-text); height: 28px; }
`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function html(name, t, look, ICONS) {
  const svg = (n, c = '') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${n === 'ai' ? '<path d="M8 5h13l-3 14H5z" fill="currentColor" stroke="none"/><path d="M5 7 2.5 19" stroke-width="1.5"/>' : ICONS[n] ?? ''}</svg>`;
  const row = (p) => {
    const cls = ['sx-row', p.cur && 'cur', p.make && 'make', p.warn && 'warn', p.hot && 'hot', p.count === 0 && 'zero', p.two && 'two'].filter(Boolean).join(' ');
    const lead = p.icon ? svg(p.icon, 'sx-ic') : p.box ? `<span class="sx-slot"><span class="sx-box" style="background:${p.box}">${svg('check')}</span></span>` : p.dot ? `<span class="sx-slot"><span class="sx-dot ${p.dot} ${{ good: 'sx-g', mid: 'sx-m' }[p.dot] ?? ''}"></span></span>` : p.d ? '<span class="sx-slot"></span>' : '';
    const d = p.icon || p.box || p.dot || !p.d ? p.d ?? 0 : p.d - 1; // words alone stand under their parent's name
    return `<div class="${cls}" style="--d:${d}">${p.chev ? svg(p.chev === 'open' ? 'chevron-down' : 'chevron-right', 'sx-chev') : ''}${lead}<span class="sx-name">${esc(p.name)}${p.two ? `<small>${esc(p.two)}</small>` : ''}</span>${p.bar ? `<span class="sx-bar"><i class="sx-g" style="width:${p.bar[0]}%"></i><i class="sx-m" style="width:${p.bar[1]}%"></i><i class="sx-h" style="width:${p.bar[2]}%"></i></span>` : ''}${p.tag ? `<span class="sx-tag">${p.tag}</span>` : ''}${p.count !== undefined ? `<span class="sx-count">${p.count}</span>` : ''}${(p.marks ?? []).map((m) => svg(m, 'sx-mark')).join('')}${p.dots ? svg('ellipsis', 'sx-mark') : ''}${p.prog ? `<span class="sx-prog"><i style="width:${p.prog}%"></i></span>` : ''}</div>`;
  };
  const month = () => { const days = [29, 30, ...Array.from({ length: 31 }, (_, i) => i + 1), 1, 2]; return `<div class="sx-month"><header><span>December 2026</span>${svg('chevron-left')}${svg('chevron-right')}</header><div>${'SMTWTFS'.split('').map((c) => `<u>${c}</u>`).join('')}${days.map((n, i) => (i < 2 || i > 32 ? `<s>${n}</s>` : n === 27 ? `<em>${n}</em>` : `<span>${n}</span>`)).join('')}</div></div>`; };
  const part = (p) => p.k === 'row' ? row(p) : p.k === 'find' ? `<div class="sx-find">${svg('search')}${esc(p.name)}</div>` : p.k === 'label' ? `<div class="sx-label"><span>${esc(p.name)}</span>${p.count !== undefined ? `<b>${p.count}</b>` : ''}<span class="sx-sp"></span>${(p.marks ?? []).map((m) => svg(m)).join('')}${p.plus ? svg('plus') : ''}${p.fold ? svg(p.fold === 'closed' ? 'chevron-right' : 'chevron-down') : ''}</div>` : p.k === 'month' ? month() : p.k === 'seg' ? `<div class="sx-seg"><span>${p.a}</span><span>${p.b}</span></div>` : '';
  const lead = t.lead ? `<div class="sx-lead"><strong>${t.lead.big}</strong><span>${t.lead.words}</span>${t.lead.btn ? `<span class="sx-btn">${t.lead.btn}</span>` : ''}${t.lead.bar ? `<span class="sx-lbar"><i style="width:${t.lead.bar}%"></i></span>` : ''}</div>` : '';
  return `<div class="sx sx-${look}"><div class="sx-head"><h2>${esc(name)}</h2><div class="sx-line">${esc(t.line)}</div>${lead}</div><div class="sx-body">${t.tiles ? `<div class="sx-tiles">${t.tiles.map((x) => `<i>${x}</i>`).join('')}</div>` : ''}${t.parts.map(part).join('')}</div>${t.foot ? `<div class="sx-foot">${t.foot.map(row).join('')}</div>` : ''}</div>`;
}
export const iconsUsed = () => ['chevron-left', 'chevron-right', 'chevron-down', 'search', 'plus', 'check', 'ellipsis', 'square-check'];
