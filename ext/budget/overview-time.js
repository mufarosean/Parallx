// The Overview chart's time frame: the days or the weeks of the month shown,
// or every month up to it. A frame is a list of spans, each a bar or a point.

export const FRAMES = [
  { value: 'days', label: 'Days' },
  { value: 'weeks', label: 'Weeks' },
  { value: 'months', label: 'Months' },
];

const utc = (iso) => new Date(`${iso}T00:00:00Z`);
const isoOf = (d) => d.toISOString().slice(0, 10);
const said = (iso, opts) => utc(iso).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
const dayOf = (iso) => said(iso, { month: 'short', day: 'numeric' });
function next(iso, days) { const d = utc(iso); d.setUTCDate(d.getUTCDate() + days); return isoOf(d); }

/**
 * The spans of a frame, first to last: { label, tick, start, end }. `month`:
 * the one shown, { start, end }; `first`: the first day anything is known
 * (months go back to it); `asOf`: nothing after it. A week runs Sunday to
 * Saturday, cut at the month's ends.
 */
export function spansOf(frame, { month, first, asOf }) {
  const out = [];
  if (frame === 'months') {
    const from = (first && first < month.start ? first : month.start).slice(0, 7);
    const many = Number(month.start.slice(0, 4)) !== Number(from.slice(0, 4));
    for (let at = `${from}-01`; at <= month.start;) {
      const after = `${next(at, 32).slice(0, 7)}-01`;
      out.push({ label: said(at, { month: 'short', year: 'numeric' }), tick: said(at, { month: 'short' }) + (many ? ` ’${at.slice(2, 4)}` : ''), start: at, end: next(after, -1), key: at.slice(0, 7) });
      at = after;
    }
    return out;
  }
  const last = month.end < asOf ? month.end : asOf;
  for (let at = month.start; at <= last;) {
    const full = frame === 'weeks' ? next(at, 6 - utc(at).getUTCDay()) : at;
    const end = full < month.end ? full : month.end;
    const till = Number(end.slice(8));
    out.push({ label: end === at ? dayOf(at) : `${dayOf(at)} to ${till}`, tick: end === at ? dayOf(at) : `${dayOf(at)}–${till}`, start: at, end });
    at = next(end, 1);
  }
  return out;
}

/** The first day the ledger or a checking or savings balance knows, or null. */
export async function firstDay(db) {
  const r = await db.get(`SELECT MIN(d) AS d FROM (SELECT MIN(transaction_date) AS d FROM transactions WHERE status = 'confirmed'
    UNION ALL SELECT MIN(s.snapshot_date) FROM balance_snapshots s JOIN accounts a ON a.id = s.account_id WHERE a.kind IN ('checking', 'savings'))`);
  return r?.d ? String(r.d).slice(0, 10) : null;
}

/** What was spent and what was kept (money in less spending; a transfer is neither) in each span. */
export async function readSpans(db, spans) {
  if (!spans.length) return [];
  const rows = await db.all(
    `SELECT transaction_date AS d,
            SUM(CASE WHEN tx_type IN ('purchase', 'fee') THEN amount_cents ELSE 0 END) AS spent,
            SUM(CASE WHEN tx_type = 'deposit' THEN ABS(amount_cents) ELSE 0 END) AS came
       FROM transactions WHERE status = 'confirmed' AND transaction_date >= ? AND transaction_date <= ? GROUP BY transaction_date ORDER BY transaction_date`,
    [spans[0].start, spans[spans.length - 1].end]);
  const out = spans.map((s) => ({ ...s, spentCents: 0, netCents: 0 }));
  let i = 0;
  for (const r of rows) {
    while (i < out.length - 1 && r.d > out[i].end) i++;
    out[i].spentCents += Number(r.spent) || 0;
    out[i].netCents += (Number(r.came) || 0) - (Number(r.spent) || 0);
  }
  return out;
}

/** The balance held as each span ended, from the days it was stated (`line`, in order); a span before the first is left out. */
export function heldAt(line, spans) {
  const out = [];
  let i = -1;
  for (const s of spans) {
    while (i + 1 < line.length && line[i + 1].date <= s.end) i++;
    if (i >= 0) out.push({ ...s, cents: line[i].cents });
  }
  return out;
}
