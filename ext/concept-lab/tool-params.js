// tool-params.js: the parameter values the AI asks a module to show, read
// before the module opens. The answer says which values are on screen, so a
// value the sliders cannot take is refused here and never clamped or passed
// over in silence.

/** The widest a parameter goes: its own range and what any worked example gives it. With a preset, that example's range. */
function rangeOf(mod, param, preset) {
  const own = (p) => ({ min: p?.params?.[param.key]?.min ?? param.min, max: p?.params?.[param.key]?.max ?? param.max });
  const ranges = preset ? [own(preset)] : [{ min: param.min, max: param.max }, ...mod.presets.map(own)];
  return { min: Math.min(...ranges.map((r) => r.min)), max: Math.max(...ranges.map((r) => r.max)) };
}

/** `{ values }` as numbers by key (null when none were sent), or `{ problem }` in words naming what is accepted. */
export function readToolParams(mod, preset, sent) {
  if (sent === undefined || sent === null || sent === '') return { values: null };
  if (typeof sent !== 'object' || Array.isArray(sent)) return { problem: 'params must be an object of numbers by key.' };
  const values = {};
  for (const [key, raw] of Object.entries(sent)) {
    if (raw === null || raw === '') continue;
    const param = mod.params.find((p) => p.key === key);
    if (!param) return { problem: `${mod.id} has no parameter "${key}". It has: ${mod.params.map((p) => p.key).join(', ') || 'none'}.` };
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(raw) ? Number(raw) : NaN;
    const { min, max } = rangeOf(mod, param, preset);
    const whole = Number.isInteger(param.step) && Number.isInteger(min);
    if (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isInteger(n))) {
      return { problem: `${key} must be a ${whole ? 'whole ' : ''}number from ${min} to ${max}${preset ? ` at the "${preset.id}" preset` : ''}; got ${JSON.stringify(raw)}.` };
    }
    values[key] = n;
  }
  return { values: Object.keys(values).length ? values : null };
}
