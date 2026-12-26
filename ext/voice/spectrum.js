// spectrum.js — sound as the streaming listener hears it: 128 mel bands every
// hundredth of a second, worked out as the sound arrives (NeMo's log-mel: 25 ms
// Hann window, 512-point transform, Slaney bands, no normalising).

const RATE = 16_000, N = 512, WINDOW = 400, HOP = 160, BANDS = 128, FLOOR = 2 ** -24;

const mel = (f) => (f < 1000 ? f / (200 / 3) : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27));
const hz = (m) => (m < 15 ? m * (200 / 3) : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)));
/** Each band's weights over the transform's bins: [first bin, weights]. */
const filtersOf = (BANDS, N) => {
  const top = mel(RATE / 2), at = Array.from({ length: BANDS + 2 }, (_, i) => hz(top * i / (BANDS + 1)));
  return Array.from({ length: BANDS }, (_, b) => {
    const [lo, mid, hi] = at.slice(b, b + 3), scale = 2 / (hi - lo); let first = -1; const w = [];
    for (let k = 0; k <= N / 2; k++) { const f = k * RATE / N, v = Math.max(0, Math.min((f - lo) / (mid - lo), (hi - f) / (hi - mid))) * scale; if (v > 0) { if (first < 0) first = k; w.push(v); } else if (first >= 0) break; }
    return [Math.max(first, 0), Float64Array.from(w)];
  });
};
const FILTERS = filtersOf(BANDS, N);
const HANN = Float64Array.from({ length: WINDOW }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (WINDOW - 1)));
const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), SIN = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));

function transform(re, im) {
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let len = 2; len <= N; len <<= 1) for (let i = 0, half = len >> 1, step = N / len; i < N; i += len) for (let k = 0; k < half; k++) {
    const c = COS[k * step], s = SIN[k * step], a = i + k, b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}

/** Fed sound as it comes; `take()` gives the frames ready since, each 128 numbers. */
export function createSpectrum() {
  let held = new Float32Array(N / 2), before = 0; // the first window is centred on the first sample
  const re = new Float64Array(N), im = new Float64Array(N);
  return (sound) => {
    const all = new Float32Array(held.length + sound.length); all.set(held);
    for (let i = 0; i < sound.length; i++) { all[held.length + i] = sound[i] - .97 * before; before = sound[i]; }
    const frames = []; let at = 0;
    for (; at + N <= all.length; at += HOP) {
      re.fill(0); im.fill(0); const pad = (N - WINDOW) / 2; for (let i = 0; i < WINDOW; i++) re[pad + i] = all[at + pad + i] * HANN[i];
      transform(re, im);
      const out = new Float32Array(BANDS); for (let b = 0; b < BANDS; b++) { const [first, w] = FILTERS[b]; let s = 0; for (let k = 0; k < w.length; k++) { const j = first + k; s += w[k] * (re[j] * re[j] + im[j] * im[j]); } out[b] = Math.log(s + FLOOR); }
      frames.push(out);
    }
    held = all.slice(at); return frames;
  };
}

/**
 * Whisper's mel bands, of one 400-sample window at a time (a plain transform
 * of 400 points: few windows are asked for, so it need not be the fast one).
 */
export function createMel(bands) {
  const n = 400, filters = filtersOf(bands, n), hann = Float64Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n)), cos = Float64Array.from({ length: n }, (_, i) => Math.cos(2 * Math.PI * i / n));
  // 400 = 16 × 25: sixteen short transforms joined by one of sixteen.
  const A = 16, B = 25, c = (k) => cos[k % n], s = (k) => cos[(k + 300) % n], re = new Float64Array(n), im = new Float64Array(n), power = new Float64Array(n / 2 + 1);
  return (sound, at) => {
    for (let a = 0; a < A; a++) for (let k = 0; k < B; k++) { let r = 0, q = 0; for (let b = 0; b < B; b++) { const v = sound[at + b * A + a] * hann[b * A + a], w = (b * k % B) * A; r += v * c(w); q += v * s(w); } re[a * B + k] = r; im[a * B + k] = q; }
    for (let f = 0; f <= n / 2; f++) { let r = 0, q = 0; const k = f % B; for (let a = 0; a < A; a++) { const w = a * f % n, x = re[a * B + k], y = im[a * B + k], cw = c(w), sw = s(w); r += x * cw - y * sw; q += x * sw + y * cw; } power[f] = r * r + q * q; }
    return filters.map(([first, w]) => { let v = 0; for (let k = 0; k < w.length; k++) v += w[k] * power[first + k]; return v; });
  };
}
