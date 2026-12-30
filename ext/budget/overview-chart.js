// The Overview's one chart: a balance as a line, or an amount a month as
// bars, with a scale. The day or month pointed at (or reached with the arrow
// keys) says its amount above itself; pressing it, or Enter, opens it.

const SVG = 'http://www.w3.org/2000/svg';
const LEFT = 56, FOOT = 26, TOP = 28;

function svgEl(parent, tag, attrs, text) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

/** The scale's marks (cents) round these values: whole steps, at most five apart. */
export function scaleMarks(values, fromZero) {
  let lo = Math.min(...values, ...(fromZero ? [0] : []));
  let hi = Math.max(...values, ...(fromZero ? [0] : []));
  if (lo === hi) { lo -= fromZero ? 0 : 10000; hi += 10000; }
  let step = 100;
  for (let k = 0; (hi - lo) / step > 4; k++) step = 100 * [1, 2, 5][k % 3] * 10 ** Math.floor(k / 3);
  const marks = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) { marks.push(v); if (v >= hi) break; }
  return marks;
}

/**
 * `spec`: { name, kind: 'line' | 'bars', points: [{ label, tick, cents }] },
 * set evenly; as many ticks are written as there is room for. `money(cents)`; `open(point)` runs when one is pressed.
 */
export function drawChart(api, host, spec, { money, open }) {
  const { name, kind, points } = spec;
  if (!points.length) { api.ui.createBlock(host, 'p', { className: 'budget-ov-faint', text: `No ${name.toLowerCase()} here.` }); return () => {}; }
  const bars = kind === 'bars';
  const marks = scaleMarks(points.map((p) => p.cents), bars);
  const lo = marks[0], hi = marks[marks.length - 1];
  let pressed = null; // a finger has left the chart by the time its press counts
  const box = api.ui.createRecord(host, { label: `${name} chart`, className: 'budget-ch-plot', onOpen: () => { const i = pressed ?? at; pressed = null; open(points[i]); } });
  for (const [k, v] of Object.entries({ role: 'slider', 'aria-label': `${name} chart`, 'aria-valuemin': '0', 'aria-valuemax': String(points.length - 1) })) box.setAttribute(k, v);
  const plot = api.ui.createBlock(box, 'span', { className: 'budget-ch-draw' });
  const tip = api.ui.createBlock(box, 'span', { className: 'budget-ch-tip budget-num', attrs: { 'aria-hidden': 'true' } });
  tip.hidden = true;
  const words = (i) => `${points[i].label}: ${money(points[i].cents)}`;
  const drawing = api.ui.describeDrawing(box, () => ({ words: [name, ...points.map((_, i) => words(i))], things: [] }));
  let at = points.length - 1;
  let xOf = () => 0, topOf = () => 0, mark = null, every = 1;
  function say(i, shown) {
    at = i;
    box.setAttribute('aria-valuenow', String(i));
    box.setAttribute('aria-valuetext', words(i));
    mark?.(shown ? i : -1);
    tip.hidden = !shown;
    if (!shown) return;
    tip.textContent = every === 1 ? money(points[i].cents) : words(i);
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.round(Math.max(half, Math.min(box.clientWidth - half, xOf(i))))}px`;
    tip.style.top = `${Math.round(topOf(i))}px`;
    // Under a dip in the line, where the line is not.
    const dip = !bars && [points[i - 1], points[i + 1]].every((p) => !p || p.cents > points[i].cents);
    tip.classList.toggle('is-below', dip);
  }
  function draw() {
    const W = Math.max(200, box.clientWidth), H = Math.max(200, box.clientHeight), base = H - FOOT;
    const y = (c) => TOP + ((hi - c) / (hi - lo)) * (base - TOP);
    const span = W - LEFT;
    xOf = (i) => (bars ? LEFT + ((i + 0.5) / points.length) * span : LEFT + 22 + (points.length > 1 ? i / (points.length - 1) : 0.5) * (span - 44));
    every = Math.max(1, Math.ceil((points.length * (Math.max(...points.map((p) => p.tick.length)) * 7 + 12)) / span));
    topOf = (i) => Math.min(y(points[i].cents), bars ? y(0) : Infinity);
    plot.replaceChildren();
    const svg = svgEl(plot, 'svg', { width: W, height: H, 'aria-hidden': 'true' });
    for (const c of marks) {
      svgEl(svg, 'line', { x1: LEFT, x2: W, y1: y(c), y2: y(c), class: c === 0 && bars ? 'budget-ch-zero' : 'budget-ch-line' });
      svgEl(svg, 'text', { x: 0, y: y(c) + 4, class: 'budget-ch-scale' }, money(c));
    }
    points.forEach((p, i) => { if (i % every === 0) svgEl(svg, 'text', { x: xOf(i), y: H - 6, 'text-anchor': 'middle', class: 'budget-ch-tick' }, p.tick); });
    if (bars) {
      const w = Math.min(44, (span / points.length) * 0.55);
      const drawn = points.map((p, i) => svgEl(svg, 'rect', { x: xOf(i) - w / 2, width: w, y: Math.min(y(p.cents), y(0)), height: p.cents ? Math.max(1, Math.abs(y(p.cents) - y(0))) : 0, rx: 4, class: `budget-ch-bar${p.cents < 0 ? ' is-under' : ''}${i === points.length - 1 ? ' is-now' : ''}` }));
      mark = (i) => drawn.forEach((r, k) => { r.classList.toggle('is-at', k === i); r.classList.toggle('is-now', i < 0 && k === points.length - 1); });
    } else {
      svgEl(svg, 'polyline', { points: points.map((p, i) => `${xOf(i)},${y(p.cents)}`).join(' '), class: 'budget-ch-path' });
      const dot = svgEl(svg, 'circle', { r: 4.5, class: 'budget-ch-dot' });
      mark = (i) => { const k = i < 0 ? points.length - 1 : i; dot.setAttribute('cx', xOf(k)); dot.setAttribute('cy', y(points[k].cents)); };
      mark(-1);
    }
  }
  const nearest = (e) => { const x = e.clientX - box.getBoundingClientRect().left; let best = 0; for (let i = 1; i < points.length; i++) if (Math.abs(xOf(i) - x) < Math.abs(xOf(best) - x)) best = i; return best; };
  for (const ev of ['pointerover', 'pointermove']) box.addEventListener(ev, (e) => say(nearest(e), true));
  box.addEventListener('pointerdown', (e) => { pressed = nearest(e); });
  box.addEventListener('pointerleave', () => say(points.length - 1, false));
  box.addEventListener('focus', () => { if (box.matches(':focus-visible')) say(at, true); });
  box.addEventListener('blur', () => say(points.length - 1, false));
  box.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: points.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); pressed = null;
    say(Math.max(0, Math.min(points.length - 1, to)), true);
  });
  let size = '';
  const now = () => `${box.clientWidth} ${box.clientHeight}`;
  const watch = new ResizeObserver(() => { if (now() === size) return; size = now(); draw(); });
  watch.observe(box);
  size = now(); draw(); say(at, false);
  return () => { watch.disconnect(); drawing.dispose(); };
}
