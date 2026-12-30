// Subscriptions, found from the charges themselves. A subscription is one
// payee charging a steady price at a steady gap of about a month, three
// months or a year. A store visited often (varying amounts, uneven gaps) is
// not one; neither is a bill (utilities, a mortgage, insurance), which Plan
// keeps. One payee's spellings ("Netflix.com", "NETFLIX.COM") are one; one
// payee with several plans at their own prices (Apple at $2.15 and $15.14)
// gives one row per plan. A payee the user said is not a subscription is
// never shown again.

const CADENCES = [
  { id: 'monthly', label: 'Monthly', days: 30.4, months: 1, slack: 6, perMonth: 1 },
  { id: 'quarterly', label: 'Every 3 Months', days: 91, months: 3, slack: 12, perMonth: 1 / 3 },
  { id: 'yearly', label: 'Yearly', days: 365, months: 12, slack: 20, perMonth: 1 / 12 },
];
// At the start of a word, so "Rent" is a bill and "Current" or "Parentsquare" is not.
const BILL_CATEGORY = /\b(utilit|mortgage|rent|insurance|housing)/i;
const STEADY_GAPS = 0.75; // share of gaps within the cadence's slack
const STEADY_PRICE = 0.25; // a plan's charges within this of its usual price, except a rise
const MIN_CHARGES = { weekly: 4, biweekly: 3, monthly: 3, quarterly: 3, yearly: 2 };
// Bills also come weekly or every two weeks (a cleaner, a sitter), but only at a steady price.
const BILL_CADENCES = [
  { id: 'weekly', label: 'Weekly', days: 7, months: 0, slack: 2, perMonth: 52 / 12 },
  { id: 'biweekly', label: 'Every 2 weeks', days: 14, months: 0, slack: 3, perMonth: 26 / 12 },
  ...CADENCES,
];

/** The key a payee is grouped and dismissed by: its normalised name without spaces. */
export function payeeKey(merchant) {
  // Letters and short numbers only: a store number (3+ digits) or punctuation never splits a payee.
  const name = String(merchant || '').toLowerCase();
  return name.replace(/\d{3,}/g, '').replace(/[^a-z0-9]+/g, '') || name.trim();
}
/** Whether two keys are one payee: the same, or one the end of the other ("protonprotonag", "protonag"). */
export function samePayee(a, b) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return a === b || (short.length >= 5 && long.endsWith(short));
}

export function dayNum(iso) { return Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000); }
export function isoOf(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
// `day` (default: the date's own) `n` months on, or the month's last day when it is shorter: a plan charged on the 1st next charges on the 1st.
export function addMonthsIso(iso, n, day) {
  const y = Number(iso.slice(0, 4)); const m = Number(iso.slice(5, 7)) - 1 + n; const d = day || Number(iso.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}
function median(xs) { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function cadenceOf(charges, cadences = CADENCES) {
  if (charges.length < 2) return null;
  const gaps = [];
  for (let i = 1; i < charges.length; i++) gaps.push(dayNum(charges[i].date) - dayNum(charges[i - 1].date));
  const med = median(gaps);
  const c = cadences.find((x) => Math.abs(med - x.days) <= x.slack);
  if (!c || charges.length < MIN_CHARGES[c.id]) return null;
  const steady = gaps.filter((g) => Math.abs(g - c.days) <= c.slack).length / gaps.length;
  return steady >= STEADY_GAPS ? { cadence: c, gap: med, steady } : null;
}

// The latest price, and what it rose from: the price that held for two or
// more charges in a row before the latest change, when the latest is higher.
function priceStory(charges) {
  const cents = charges.map((c) => c.cents);
  const last = cents[cents.length - 1];
  let rise = null;
  for (let i = cents.length - 2; i >= 1; i--) {
    if (cents[i] === cents[i - 1] && cents[i] !== last) {
      if (last > cents[i] * 1.05) rise = { fromCents: cents[i], month: MONTHS[Number(charges[i].date.slice(5, 7)) - 1] };
      break;
    }
  }
  const recent = cents.slice(-6);
  const lo = Math.min(...recent); const hi = Math.max(...recent);
  const varies = !rise && lo > 0 && (hi - lo) / lo > 0.2 ? { loCents: lo, hiCents: hi } : null;
  return { last, rise, varies };
}

// The next charge: the plan's usual day, one cadence on from the period the last charge belongs to. A charge posted
// late (the 31st's charge on the 2nd) or early still belongs to its own period.
function nextCharge(lastDate, cadence, day) {
  let next = addMonthsIso(lastDate, cadence.months, day);
  const gap = dayNum(next) - dayNum(lastDate);
  if (gap > cadence.days + cadence.slack) next = addMonthsIso(lastDate, cadence.months - 1, day);
  else if (gap < cadence.days - cadence.slack) next = addMonthsIso(lastDate, cadence.months + 1, day);
  return next;
}

// The day of the month a plan usually charges on, from its last three charges (the most common; on a tie the latest in the month):
// a plan on the 31st that February cut to the 28th is still a plan on the 31st.
function usualDay(charges) {
  const days = charges.slice(-3).map((c) => Number(c.date.slice(8, 10)));
  const count = (d) => days.filter((x) => x === d).length;
  return days.reduce((best, d) => (count(d) > count(best) || (count(d) === count(best) && d > best) ? d : best), days[0]);
}

function steadyPrice(charges) {
  const cents = charges.map((c) => c.cents);
  const usual = median(cents);
  const near = cents.filter((x) => Math.abs(x - usual) <= usual * STEADY_PRICE).length;
  return near / cents.length >= STEADY_GAPS;
}

/**
 * `rows`: confirmed purchases [{ merchant, date, cents, category }], any
 * order. `dismissed`: payee keys the user said are not subscriptions.
 * `today`: ISO date. Returns { active, lessOften, stopped }, each a list of
 * { key, name, spellings, plan, cents, cadence, next, last, rise, varies, perMonthCents }.
 * `plan`: the price of this one when the payee has several, else null.
 */
export function findSubscriptions(rows, { dismissed = new Set(), today }) {
  const byPayee = new Map();
  for (const r of rows || []) {
    if (!r || !r.merchant || !(Number(r.cents) > 0) || !r.date) continue;
    if ((r.category && BILL_CATEGORY.test(r.category)) || BILL_CATEGORY.test(r.merchant)) continue;
    const key = payeeKey(r.merchant);
    if (!key) continue;
    const list = byPayee.get(key) || [];
    list.push({ merchant: String(r.merchant).trim(), date: r.date, cents: Number(r.cents) });
    byPayee.set(key, list);
  }
  // One payee's spellings: a key that ends with another ("protonprotonag", "protonag") is the same payee.
  const keys = [...byPayee.keys()].sort((a, b) => a.length - b.length);
  for (const long of [...keys].reverse()) {
    const short = keys.find((k) => k !== long && k.length >= 5 && long.endsWith(k) && byPayee.has(k));
    if (short && byPayee.has(long)) { byPayee.set(short, [...byPayee.get(short), ...byPayee.get(long)]); byPayee.delete(long); }
  }
  // A dismissed payee stays hidden under any of its spellings, also once the spelling it was dismissed by has aged out.
  const isDismissed = (key) => [...dismissed].some((d) => samePayee(d, key));
  const found = [];
  for (const [key, charges] of byPayee) {
    if (isDismissed(key)) continue;
    charges.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const spellings = [...new Set(charges.map((c) => c.merchant))];
    const name = charges[charges.length - 1].merchant;
    // The payee as one plan, or else one plan per price it charges again and again.
    let plans = [];
    const whole = cadenceOf(charges);
    // Steady price, a price that rose, or a price that varies on a gap that never slips (an audiobook plan).
    const holds = whole && (steadyPrice(charges.slice(-6)) || priceStory(charges).rise || (charges.length >= 4 && whole.steady === 1));
    if (holds) plans = [{ charges, at: whole, price: null }];
    else {
      const byPrice = new Map();
      for (const c of charges) byPrice.set(c.cents, [...(byPrice.get(c.cents) || []), c]);
      for (const [cents, cs] of byPrice) {
        const at = cadenceOf(cs);
        if (at) plans.push({ charges: cs, at, price: cents });
      }
    }
    for (const p of plans) {
      const story = priceStory(p.charges);
      const lastDate = p.charges[p.charges.length - 1].date;
      const next = nextCharge(lastDate, p.at.cadence, usualDay(p.charges));
      const overdue = dayNum(today) - dayNum(next);
      found.push({
        key, name, spellings, plan: p.price, cents: story.last, cadence: p.at.cadence.label, cadenceId: p.at.cadence.id,
        next, last: lastDate, rise: story.rise, varies: story.varies,
        perMonthCents: Math.round(story.last * p.at.cadence.perMonth),
        stopped: overdue > Math.max(p.at.cadence.slack * 2, p.at.cadence.days * 0.5),
      });
    }
  }
  const byCost = (a, b) => b.perMonthCents - a.perMonthCents || (a.name < b.name ? -1 : 1);
  return {
    active: found.filter((s) => !s.stopped && s.cadenceId === 'monthly').sort(byCost),
    lessOften: found.filter((s) => !s.stopped && s.cadenceId !== 'monthly').sort(byCost),
    // Stopped within the last year; older ones are history, not news.
    stopped: found.filter((s) => s.stopped && dayNum(today) - dayNum(s.last) <= STOPPED_SHOWN_DAYS).sort((a, b) => (a.last < b.last ? 1 : -1)),
  };
}

/**
 * Is this payee's run of charges a bill Plan should count? `charges`: one
 * payee's confirmed purchases [{ date, cents }], any order; `billLike`: its
 * category or name says utilities, mortgage, rent or insurance. A bill comes
 * at a steady gap; its price holds too, unless it is bill-like (a power bill
 * varies) and comes monthly or less often. A store visited often, at
 * whatever it costs that day, is never a bill. Returns the cadence id or null.
 */
export function billCadence(charges, opts) { return billOf(charges, opts)?.cadence ?? null; }

/**
 * billCadence with what the bill costs: `cents` null means the payee's own
 * charges; for a payee with several plans, the sum of the plans' prices that
 * share the first plan's cadence (Apple at $2.15 and $15.14 costs $17.29).
 */
export function billOf(charges, { billLike = false } = {}) {
  const cs = [...charges].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const at = cadenceOf(cs, BILL_CADENCES);
  if (at) {
    const often = at.cadence.id === 'weekly' || at.cadence.id === 'biweekly';
    if (steadyPrice(cs.slice(-6)) || priceStory(cs).rise) return { cadence: at.cadence.id, cents: null };
    if (billLike && !often) return { cadence: at.cadence.id, cents: null };
  }
  // One payee, several plans each at its own price: a bill when a plan holds a monthly or slower gap.
  const byPrice = new Map();
  for (const c of cs) byPrice.set(c.cents, [...(byPrice.get(c.cents) || []), c]);
  const plans = [];
  for (const [cents, plan] of byPrice) { const p = cadenceOf(plan); if (p) plans.push({ cents, cadence: p.cadence.id }); }
  if (!plans.length) return null;
  const cadence = plans[0].cadence;
  return { cadence, cents: plans.filter((p) => p.cadence === cadence).reduce((a, p) => a + p.cents, 0) };
}

/** Whether a payee's recent charges hold one price (a fixed rent paid on uneven days). */
export function hasSteadyPrice(charges) {
  const cs = [...charges].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return cs.length >= 3 && steadyPrice(cs.slice(-6));
}

/** Whether a category or payee name marks a bill. */
export function isBillLike(...names) { return names.some((n) => n && BILL_CATEGORY.test(n)); }

/** The monthly and yearly totals of the subscriptions still charging. */
export function subscriptionTotals({ active, lessOften }) {
  const month = [...active, ...lessOften].reduce((a, s) => a + s.perMonthCents, 0);
  return { monthCents: month, yearCents: month * 12 };
}

// Three years, so a yearly plan keeps the two charges it is found by until long after it renews.
const LOOKBACK_DAYS = 1100;
export const STOPPED_SHOWN_DAYS = 400;

/** The confirmed purchases and fees of the last three years, as findSubscriptions reads them. Bank summary lines are left out. */
export async function readSubscriptionRows(db, today) {
  const from = isoOf(dayNum(today) - LOOKBACK_DAYS);
  return db.all(
    `SELECT t.merchant, t.transaction_date AS date, t.amount_cents AS cents, c.name AS category
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
      WHERE t.status = 'confirmed' AND t.tx_type IN ('purchase', 'fee') AND t.transaction_date >= ? AND t.id NOT LIKE 'line:%'`,
    [from],
  );
}

/** The payee keys the user said are not subscriptions. */
export async function readDismissed(db) {
  return new Set((await db.all(`SELECT payee_key FROM subscription_dismissals`)).map((r) => r.payee_key));
}

/** "Not a Subscription": the payee is never shown again, until the user brings it back. */
export async function dismissPayee(db, key, name) {
  await db.run(`INSERT OR REPLACE INTO subscription_dismissals (payee_key, name) VALUES (?, ?)`, [key, name]);
}

/** Brings a dismissed payee back. */
export async function undismissPayee(db, key) {
  await db.run(`DELETE FROM subscription_dismissals WHERE payee_key = ?`, [key]);
}
