// clip-parts.js — the kept parts of a clip (docs/CLIPS.md): what may happen to
// them, and the time they run for.
//
// A part is { in, out, speed?, ease? }: seconds of the video, its speed (1 when
// absent), and whether its speed glides in from the part before and out to the
// part after. The list is the order they play in. What always holds, whatever
// is dragged, typed or pressed: no moment of the video is in two parts, and no
// part is shorter than a frame or so or outside the video. Every function here
// gives a new list and leaves the one it got alone, so a drag is worked out
// from where it began and Undo has whole steps.
//
// Pure: no page, no editor (tests/unit/moClipParts.test.ts).

/** The shortest part, in seconds. */
export const MO_PART_MIN = 0.05;
const TOUCH = 0.011; // two edges this near are one cut

export const moPartSpeed = (p) => (p && Number(p.speed) > 0 ? Number(p.speed) : 1);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const part = (p, over) => {
  const q = { ...p, ...over }, out = { in: q.in, out: q.out };
  if (Math.abs(moPartSpeed(q) - 1) > 1e-6) out.speed = moPartSpeed(q);
  if (q.ease) out.ease = true;
  return out;
};
/** Where the neighbours in the video stand, for part `i`: { before, after } as indexes, -1 for none. */
function beside(parts, i) {
  let before = -1, after = -1;
  parts.forEach((p, k) => {
    if (k === i) return;
    if (p.in < parts[i].in) { if (before < 0 || p.in > parts[before].in) before = k; } else if (after < 0 || p.in < parts[after].in) after = k;
  });
  return { before, after };
}

/** A list read from storage, made sound: inside the video, nothing twice (the later part gives way). */
export function moPartsSound(list, duration) {
  const parts = (Array.isArray(list) ? list : []).filter((p) => p && Number.isFinite(p.in) && Number.isFinite(p.out))
    .map((p) => part(p, { in: Math.max(0, p.in), out: Math.min(duration, p.out) }));
  const byTime = [...parts].sort((a, b) => a.in - b.in);
  let end = 0;
  for (const p of byTime) { p.in = Math.max(p.in, end); end = Math.max(end, p.out); }
  return parts.filter((p) => p.out - p.in >= MO_PART_MIN - 1e-9);
}

/** The part at a moment of the video, or -1. At a cut it is the part that begins there. */
export function moPartAt(parts, t) {
  let found = parts.findIndex((p) => t >= p.in - 1e-6 && t < p.out - 1e-6);
  if (found < 0) found = parts.findIndex((p) => Math.abs(t - p.out) < 1e-3);
  return found;
}

/** Cut the part under `t` in two; both keep its speed. Null when `t` is in none, or too near its ends. */
export function moPartsSplit(parts, t) {
  const i = parts.findIndex((p) => t > p.in + MO_PART_MIN && t < p.out - MO_PART_MIN);
  if (i < 0) return null;
  const list = [...parts];
  list.splice(i, 1, part(parts[i], { out: t }), part(parts[i], { in: t }));
  return { parts: list, sel: i + 1 };
}

/**
 * Move an edge ('in' or 'out') of part `i` to `t`. Into the part, it is
 * shorter. Out of it, it grows over what was cut, as far as the next part;
 * where that part begins at this very edge, the cut between the two moves and
 * it gives way, so nothing plays twice.
 */
export function moPartsEdge(parts, i, edge, t, duration) {
  const p = parts[i], { before, after } = beside(parts, i), list = [...parts];
  if (edge === 'out') {
    const n = after >= 0 ? parts[after] : null, touching = !!n && n.in - p.out < TOUCH;
    const to = clamp(t, p.in + MO_PART_MIN, !n ? duration : touching ? n.out - MO_PART_MIN : n.in);
    list[i] = part(p, { out: to });
    if (touching && to > n.in) list[after] = part(n, { in: to });
  } else {
    const n = before >= 0 ? parts[before] : null, touching = !!n && p.in - n.out < TOUCH;
    const to = clamp(t, !n ? 0 : touching ? n.in + MO_PART_MIN : n.out, p.out - MO_PART_MIN);
    list[i] = part(p, { in: to });
    if (touching && to < n.out) list[before] = part(n, { out: to });
  }
  return list;
}

/** Slide part `i` along the video by `dt`, its length kept, between its neighbours. */
export function moPartsSlide(parts, i, dt, duration) {
  const p = parts[i], { before, after } = beside(parts, i), len = p.out - p.in;
  const lo = before >= 0 ? parts[before].out : 0, hi = (after >= 0 ? parts[after].in : duration) - len;
  const at = hi < lo ? p.in : clamp(p.in + dt, lo, hi), list = [...parts];
  list[i] = part(p, { in: at, out: at + len });
  return list;
}

/**
 * Set In or Out at a moment of the video. Inside a part, that part begins or
 * ends there; where the video was cut, the part after begins there or the part
 * before ends there. Null when there is no such part.
 */
export function moPartsMark(parts, edge, t, duration) {
  let i = parts.findIndex((p) => t > p.in && t < p.out);
  if (i < 0) {
    parts.forEach((p, k) => {
      if (edge === 'in' ? p.in >= t && (i < 0 || p.in < parts[i].in) : p.out <= t && (i < 0 || p.out > parts[i].out)) i = k;
    });
  }
  return i < 0 ? null : { parts: moPartsEdge(parts, i, edge, t, duration), sel: i };
}

/** Bring back what was cut from g0 to g1: two parts of one speed that it joins are one again, otherwise it goes to one of them. */
export function moPartsRestore(parts, g0, g1) {
  const a = parts.findIndex((p) => Math.abs(p.out - g0) < TOUCH), b = parts.findIndex((p) => Math.abs(p.in - g1) < TOUCH);
  const list = [...parts];
  if (a >= 0 && b === a + 1 && moPartSpeed(parts[a]) === moPartSpeed(parts[b]) && !parts[a].ease === !parts[b].ease) {
    list.splice(a, 2, part(parts[a], { out: parts[b].out }));
    return { parts: list, sel: a };
  }
  if (a >= 0) { list[a] = part(parts[a], { out: g1 }); return { parts: list, sel: a }; }
  if (b >= 0) { list[b] = part(parts[b], { in: g0 }); return { parts: list, sel: b }; }
  const at = parts.findIndex((p) => p.in > g0), i = at < 0 ? parts.length : at;
  list.splice(i, 0, { in: g0, out: g1 });
  return { parts: list, sel: i };
}

/** Of each part, only what is inside one of `keep` ({ in, out }): its speed stays. */
export function moPartsOnly(parts, keep) {
  return parts.flatMap((p) => keep.map((k) => part(p, { in: Math.max(p.in, k.in), out: Math.min(p.out, k.out) })).filter((q) => q.out - q.in >= MO_PART_MIN));
}

// ── The time they run for ──
// A part that eases begins at the speed of the part before it and ends at that
// of the part after, over a third of its length or a second of video, whichever
// is less; its speed is a straight line there. Where both parts ease they meet
// halfway. The video's own first and last moments have nothing to ease from.

const EASE_SHARE = 1 / 3, EASE_MOST = 1;
/** Seconds that `x` of a stretch `d` long takes, its speed going from a to b. */
const ramp = (x, d, a, b) => (Math.abs(b - a) < 1e-6 ? x / a : (d / (b - a)) * Math.log((a + ((b - a) * x) / d) / a));
const unramp = (s, d, a, b) => (Math.abs(b - a) < 1e-6 ? s * a : ((a * Math.exp((s * (b - a)) / d) - a) * d) / (b - a));

/** One part's pace: { len, seconds, slow, fast, eases: [[from, to]], secondsAt(x), at(s), speedAt(x), expr(T) }, x and len in the video's seconds. */
export function moPartPace(parts, i) {
  const p = parts[i], v = moPartSpeed(p), len = Math.max(0, p.out - p.in), d = Math.min(len * EASE_SHARE, EASE_MOST);
  const meet = (q) => (!p.ease || !q || Math.abs(moPartSpeed(q) - v) < 1e-6 ? v : q.ease ? Math.sqrt(moPartSpeed(q) * v) : moPartSpeed(q));
  const a = meet(parts[i - 1]), b = meet(parts[i + 1]), da = a === v ? 0 : d, db = b === v ? 0 : d;
  const sa = da ? ramp(da, da, a, v) : 0, sm = (len - da - db) / v, sb = db ? ramp(db, db, v, b) : 0;
  return {
    len, seconds: sa + sm + sb, slow: Math.min(a, v, b), fast: Math.max(a, v, b),
    eases: [...(da ? [[0, da]] : []), ...(db ? [[len - db, len]] : [])],
    secondsAt(x) {
      if (x < da) return ramp(x, da, a, v);
      if (x <= len - db) return sa + (x - da) / v;
      return sa + sm + ramp(x - (len - db), db, v, b);
    },
    at(s) {
      if (s < sa) return unramp(s, da, a, v);
      if (s <= sa + sm) return da + (s - sa) * v;
      return Math.min(len, len - db + unramp(s - sa - sm, db, v, b));
    },
    speedAt(x) {
      if (x < da) return a + ((v - a) * Math.max(0, x)) / da;
      if (x <= len - db || !db) return v;
      return v + ((b - v) * (Math.min(len, x) - (len - db))) / db;
    },
    /** secondsAt as an ffmpeg expression of `T`. */
    expr(T) {
      const f = (n) => n.toFixed(6);
      const r = (x, dd, from, to) => `${f(dd / (to - from))}*log((${f(from)}+${f((to - from) / dd)}*(${x}))/${f(from)})`;
      const mid = `${f(sa)}+(${T}-${f(da)})/${f(v)}`;
      const end = db ? `if(lt(${T},${f(len - db)}),${mid},${f(sa + sm)}+${r(`${T}-${f(len - db)}`, db, v, b)})` : mid;
      return da ? `if(lt(${T},${f(da)}),${r(`max(0,${T})`, da, a, v)},${end})` : end;
    },
  };
}

/** How long the parts run for, in seconds. */
export const moPartsSeconds = (parts) => parts.reduce((sum, p, i) => sum + moPartPace(parts, i).seconds, 0);

/** When a moment of the video plays, in seconds into the clip; null when it was cut. */
export function moPartsPlayAt(parts, t) {
  let sum = 0;
  for (let i = 0; i < parts.length; i++) {
    const pace = moPartPace(parts, i);
    if (t >= parts[i].in && t <= parts[i].out) return sum + pace.secondsAt(t - parts[i].in);
    sum += pace.seconds;
  }
  return null;
}

/**
 * The moment of the video that plays `s` seconds into the clip (its last one
 * after the end). Where one part is over and the next begins, it is the next
 * one's first moment; asked for what ends there (`ending`), the last of the one before.
 */
export function moPartsMomentAt(parts, s, ending = false) {
  let sum = 0;
  for (let i = 0; i < parts.length; i++) {
    const pace = moPartPace(parts, i);
    if (ending ? s <= sum + pace.seconds + 1e-6 : s < sum + pace.seconds - 1e-6) return parts[i].in + pace.at(Math.min(pace.seconds, Math.max(0, s - sum)));
    sum += pace.seconds;
  }
  return parts.length ? parts[parts.length - 1].out : 0;
}

/** Where something put at a moment of the video stays in the clip: when that moment was cut, at the cut. */
export function moPartsStayAt(parts, t) {
  const at = moPartsPlayAt(parts, t);
  if (at != null) return at;
  const next = parts.filter((p) => p.in > t).sort((a, b) => a.in - b.in)[0];
  return next ? moPartsPlayAt(parts, next.in) : moPartsSeconds(parts);
}

/** The parts that play for about `seconds` from `s` seconds into the clip, or its last ones when it ends before; a part that eases is taken whole. */
export function moPartsFrom(parts, s, seconds) {
  const from = clamp(s, 0, Math.max(0, moPartsSeconds(parts) - seconds)), out = [];
  let sum = 0;
  parts.forEach((p, i) => {
    const pace = moPartPace(parts, i), a = Math.max(0, from - sum), b = Math.min(pace.seconds, from + seconds - sum);
    sum += pace.seconds;
    if (b - a < 0.02) return;
    out.push(p.ease ? p : part(p, { in: p.in + pace.at(a), out: p.in + pace.at(b) }));
  });
  return out;
}

// ── A speed, as a slider and as words ──
export const MO_SPEED_MIN = 0.1, MO_SPEED_MAX = 1000;
const SLIDE_MAX = 64;
/** Where a speed stands on the slider, 0 to 1: each doubling the same way along. */
export const moSpeedPos = (v) => clamp(Math.log(v / MO_SPEED_MIN) / Math.log(SLIDE_MAX / MO_SPEED_MIN), 0, 1);
/** The speed at a place on the slider, a number one would say; 1 is easy to hit. */
export function moSpeedFrom(pos) {
  const v = MO_SPEED_MIN * Math.pow(SLIDE_MAX / MO_SPEED_MIN, clamp(pos, 0, 1));
  if (Math.abs(Math.log(v)) < 0.06) return 1;
  const step = v < 2 ? 0.05 : v < 5 ? 0.25 : v < 10 ? 0.5 : 1;
  return +(Math.round(v / step) * step).toFixed(2);
}
/** The next speed up (1) or down (-1) from `v`, as the slider goes: what an arrow key does. */
export function moSpeedStep(v, way) {
  let pos = moSpeedPos(v);
  for (let n = 0; n < 60; n++) { pos += way * 0.004; const to = moSpeedFrom(pos); if (way > 0 ? to > v + 1e-6 : to < v - 1e-6) return to; }
  return v;
}
export const moSpeedText = (v) => `${+Number(v).toFixed(v < 10 ? 2 : 1)}×`;
/** A typed speed ("0.75", "3x", "50%"), or null. */
export function moSpeedParse(text) {
  const m = /^\s*([\d.,]+)\s*(%|x|×)?\s*$/i.exec(String(text)), n = m ? Number(m[1].replace(',', '.')) : NaN;
  return n > 0 ? clamp(m[2] === '%' ? n / 100 : n, MO_SPEED_MIN, MO_SPEED_MAX) : null;
}
