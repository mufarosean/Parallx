// ai-tools.js: what Budget's AI tools do to the ledger. ai-tool-defs.js
// describes them to the model; tool-values.js reads what it sent.
//
// Every tool reads all its arguments before it writes anything, changes only
// what the call names, and answers with what changed (before and after) and
// the row as the database now holds it. A call that changes nothing says so.

import {
  ToolInputError, checkNames, checkRulePattern, checkSpan, dollars, needText, pageText, readCents, readChoice,
  readClear, readCount, readDay, readFlag, readMonth, readText, storedCents, txForModel,
} from './tool-values.js';

export const RULE_MATCH_TYPES = ['contains', 'exact', 'regex'];
export const TX_STATUSES = ['confirmed', 'review', 'hidden'];
const TRASH_DAYS = 30;

const ok = (payload) => ({ content: typeof payload === 'string' ? payload : JSON.stringify(payload), isError: false });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const likeText = (text) => `%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/** A failure, always marked as one, and saying the ledger is as it was. */
const guarded = (fn, { writes = false } = {}) => async (args = {}, room = 0) => {
  try { return await fn(args || {}, room); } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    const kept = writes && err instanceof ToolInputError ? ' Nothing was changed.' : '';
    return { content: `${why}${kept}`, isError: true };
  }
};

/**
 * The tools over one ledger. `deps`: db; txTypes; today() and monthKey() in
 * the app's zone; splitNotes and noFromTag (the import's own marks in a
 * note); loadRules, matchRule and learnRule (the rules the sync uses);
 * cursor { read, normal, set }.
 */
export function createBudgetTools(deps) {
  const { db } = deps;
  const now = () => new Date().toISOString();
  const count = async (sql, params = []) => Number((await db.get(sql, params))?.n) || 0;

  // ── Finding what a call names ─────────────────────────────────────────

  async function categoryNamed(name, { archivedToo = false } = {}) {
    const cat = await db.get(
      `SELECT id, name, kind, archived FROM categories WHERE LOWER(name) = LOWER(?) ORDER BY (name = ?) DESC, archived ASC LIMIT 1`,
      [name, name],
    );
    if (!cat) {
      const all = await db.all('SELECT name FROM categories WHERE archived = 0 ORDER BY kind, sort_order, name');
      throw new ToolInputError(`Unknown category: "${name}".${all.length ? ` The categories are: ${all.map((c) => c.name).join(', ')}.` : ''}`);
    }
    if (cat.archived && !archivedToo) throw new ToolInputError(`The category "${cat.name}" is archived, so nothing is filed there. budget.createCategory with that name brings it back, or choose another.`);
    return cat;
  }

  const txById = (id) => db.get(
    'SELECT t.*, c.name AS category_name FROM transactions t LEFT JOIN categories c ON c.id = t.category_id WHERE t.id = ? LIMIT 1', [id]);

  async function needTx(id) {
    const row = await txById(id);
    if (!row) throw new ToolInputError(`Transaction not found: ${id}. budget.queryTransactions lists them with their ids.`);
    return row;
  }

  const leftInReview = async () => await count(`SELECT COUNT(*) AS n FROM transactions WHERE status = 'review'`)
    + await count('SELECT COUNT(*) AS n FROM pending_review WHERE resolved_at IS NULL');

  // ── Reading ───────────────────────────────────────────────────────────

  async function listTransactions(q, room) {
    const where = [];
    const params = [];
    if (q.merchant) { where.push(`LOWER(merchant) LIKE LOWER(?) ESCAPE '\\'`); params.push(likeText(q.merchant)); }
    if (q.from) { where.push('transaction_date >= ?'); params.push(q.from); }
    if (q.to) { where.push('transaction_date <= ?'); params.push(q.to); }
    if (q.categoryId) { where.push('category_id = ?'); params.push(q.categoryId); }
    if (q.accountId) { where.push('(account_id = ? OR counter_account_id = ?)'); params.push(q.accountId, q.accountId); }
    if (q.status && q.status !== 'all') { where.push('status = ?'); params.push(q.status); }
    if (q.txType === 'refund') where.push(`tx_type = 'purchase' AND amount_cents < 0`);
    else if (q.txType) { where.push('tx_type = ?'); params.push(q.txType); }
    const from = `FROM transactions t LEFT JOIN categories c ON c.id = t.category_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
    const spent = `SUM(CASE WHEN t.status = 'confirmed' AND t.tx_type IN ('purchase','fee') THEN t.amount_cents ELSE 0 END)`;
    // The counts come with the page, over every matching row and not only the ones listed.
    const rows = await db.all(
      `SELECT t.*, c.name AS category_name, COUNT(*) OVER () AS all_rows, ${spent} OVER () AS all_spent
         ${from} ORDER BY t.transaction_date DESC, t.id DESC LIMIT ?${q.offset ? ` OFFSET ${q.offset}` : ''}`,
      [...params, q.limit],
    );
    const totals = rows[0] || (q.offset ? await db.get(`SELECT COUNT(*) AS all_rows, ${spent} AS all_spent ${from}`, params) : null);
    return ok(pageText({
      head: { net_spend_of_all_matches: dollars(totals?.all_spent) },
      key: 'transactions', rows: rows.map((r) => txForModel(r)), total: Number(totals?.all_rows) || 0, offset: q.offset, room,
    }));
  }

  async function queryTransactions(args, room) {
    checkNames(args, ['from', 'to', 'merchant', 'category', 'status', 'txType', 'limit', 'offset', 'merchantContains', 'startDate', 'endDate', 'categoryId', 'accountId']);
    const q = {
      merchant: readText(args.merchant ?? args.merchantContains, 'merchant'),
      from: readDay(args.from ?? args.startDate, 'from'),
      to: readDay(args.to ?? args.endDate, 'to'),
      status: readChoice(args.status, 'status', [...TX_STATUSES, 'all']),
      txType: readChoice(args.txType, 'txType', [...deps.txTypes, 'other', 'refund']),
      accountId: readText(args.accountId, 'accountId'),
      limit: readCount(args.limit, 'limit', { fallback: 100, max: 500 }),
      offset: readCount(args.offset, 'offset', { fallback: 0, min: 0 }),
    };
    checkSpan(q.from, q.to);
    const name = readText(args.category, 'category');
    q.categoryId = name ? (await categoryNamed(name, { archivedToo: true })).id : readText(args.categoryId, 'categoryId');
    return listTransactions(q, room);
  }

  async function search(args, room) {
    checkNames(args, ['query', 'category', 'from', 'to', 'limit', 'offset']);
    return queryTransactions({ ...args, query: undefined, merchant: args.query, status: 'confirmed', limit: readCount(args.limit, 'limit', { fallback: 50, max: 200 }) }, room);
  }

  async function getTransaction(args) {
    checkNames(args, ['id']);
    return ok({ transaction: txForModel(await needTx(needText(args.id, 'id')), { full: true }) });
  }

  async function listPendingReview(args, room) {
    checkNames(args, ['limit', 'offset']);
    const limit = readCount(args.limit, 'limit', { fallback: 50, max: 200 });
    const offset = readCount(args.offset, 'offset', { fallback: 0, min: 0 });
    const txTotal = await count(`SELECT COUNT(*) AS n FROM transactions WHERE status = 'review'`);
    const total = await leftInReview();
    const rows = await db.all(
      `SELECT t.*, c.name AS category_name, e.raw_subject, e.raw_snippet FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id LEFT JOIN email_imports e ON e.gmail_message_id = t.gmail_message_id
        WHERE t.status = 'review' ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC LIMIT ? OFFSET ?`, [limit, offset]);
    // The emails with no transaction follow the transactions, as one list.
    const emails = rows.length < limit ? await db.all(
      'SELECT * FROM pending_review WHERE resolved_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?',
      [limit - rows.length, Math.max(0, offset - txTotal)]) : [];
    const pending = [
      ...rows.map((r) => ({
        kind: 'transaction_review', id: r.id, reason: r.notes || r.ai_confidence || 'needs review', transaction: txForModel(r),
        ...(r.raw_subject || r.raw_snippet ? { email: { subject: r.raw_subject || null, snippet: r.raw_snippet || null } } : {}),
      })),
      ...emails.map((r) => {
        let read = null;
        try { read = r.partial_data_json ? JSON.parse(r.partial_data_json) : null; } catch { /* shown without it */ }
        return { kind: 'email_review', id: String(r.id), reason: r.reason, read_from_email: read, created_at: r.created_at };
      }),
    ];
    return ok(pageText({ key: 'pending', rows: pending, total, offset, room }));
  }

  async function listTrash(args, room) {
    checkNames(args, ['limit', 'offset']);
    const limit = readCount(args.limit, 'limit', { fallback: 50, max: 200 });
    const offset = readCount(args.offset, 'offset', { fallback: 0, min: 0 });
    const names = new Map((await db.all('SELECT id, name FROM categories')).map((c) => [c.id, c.name]));
    const rows = await db.all('SELECT id, deleted_at, delete_reason, row_json FROM transactions_trash ORDER BY deleted_at DESC, id DESC LIMIT ? OFFSET ?', [limit, offset]);
    const trash = rows.map((r) => {
      let row = null;
      try { row = JSON.parse(r.row_json); } catch { /* listed without its fields */ }
      return { id: r.id, deleted_at: r.deleted_at, reason: r.delete_reason, transaction: row ? txForModel({ ...row, category_name: names.get(row.category_id) }) : null };
    });
    return ok(pageText({ key: 'trash', rows: trash, total: await count('SELECT COUNT(*) AS n FROM transactions_trash'), offset, room }));
  }

  async function listCategories() {
    const rows = await db.all('SELECT id, name, kind, sort_order FROM categories WHERE archived = 0 ORDER BY kind, sort_order, name');
    const archived = await db.all('SELECT name FROM categories WHERE archived = 1 ORDER BY name');
    return ok({ categories: rows, ...(archived.length ? { archived: archived.map((c) => c.name) } : {}) });
  }

  async function listRules(args, room) {
    checkNames(args, ['merchant', 'turnedOff', 'limit', 'offset']);
    const merchant = readText(args.merchant, 'merchant');
    const off = readFlag(args.turnedOff, 'turnedOff') === true;
    const limit = readCount(args.limit, 'limit', { fallback: 100, max: 500 });
    const offset = readCount(args.offset, 'offset', { fallback: 0, min: 0 });
    const where = `${off ? 'r.active = 0' : 'r.active = 1'}${merchant ? ` AND LOWER(r.pattern) LIKE LOWER(?) ESCAPE '\\'` : ''}`;
    const params = merchant ? [likeText(merchant)] : [];
    const rows = await db.all(
      `SELECT r.id, r.pattern, r.match_type, r.auto_created, r.hits, c.name AS category_name, c.archived
         FROM categorization_rules r LEFT JOIN categories c ON c.id = r.category_id WHERE ${where}
        ORDER BY r.priority DESC, length(r.pattern) DESC, r.created_at ASC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const rules = rows.map((r) => ({
      id: r.id, merchant: r.pattern, matchType: r.match_type, category: r.category_name, made_by: r.auto_created ? 'learned' : 'the user', used: Number(r.hits) || 0,
      ...(r.archived ? { resting: 'its category is archived' } : {}),
    }));
    return ok(pageText({ head: { note: 'The first rule that matches a merchant files it.' }, key: 'rules', rows: rules, total: await count(`SELECT COUNT(*) AS n FROM categorization_rules r WHERE ${where}`, params), offset, room }));
  }

  /** The month's spending as numbers: the summary tool's answer and the dashboard widget's data. */
  async function readSummary(args = {}) {
    checkNames(args, ['from', 'to', 'category']);
    const from = readDay(args.from, 'from') ?? `${deps.monthKey()}-01`;
    const to = readDay(args.to, 'to') ?? deps.today();
    checkSpan(from, to);
    const name = readText(args.category, 'category');
    const cat = name ? await categoryNamed(name, { archivedToo: true }) : null;
    const where = `t.status = 'confirmed' AND t.transaction_date >= ? AND t.transaction_date <= ?${cat ? ' AND t.category_id = ?' : ''}`;
    const params = cat ? [from, to, cat.id] : [from, to];
    // Refunds are purchases with a negative amount, so the plain sum is what was spent in the end.
    const totals = await db.get(
      `SELECT SUM(t.amount_cents) AS net, SUM(MAX(t.amount_cents, 0)) AS spend, SUM(MAX(-t.amount_cents, 0)) AS refunds, COUNT(*) AS n
         FROM transactions t WHERE ${where} AND t.tx_type IN ('purchase','fee')`, params) || {};
    const income = await db.get(`SELECT -SUM(MIN(t.amount_cents, 0)) AS cents, SUM(t.amount_cents > 0) AS odd, SUM(MAX(t.amount_cents, 0)) AS odd_cents
         FROM transactions t WHERE ${where} AND t.tx_type = 'deposit'`, params);
    // Income is stored negative. A positive one is either income with the
    // wrong sign or money out with the wrong type: named, and in no total.
    const odd = Number(income?.odd) || 0;
    const oddIds = odd ? await db.all(`SELECT t.id FROM transactions t WHERE ${where} AND t.tx_type = 'deposit' AND t.amount_cents > 0 ORDER BY t.transaction_date DESC, t.id LIMIT 20`, params) : [];
    const groups = await db.all(
      `SELECT COALESCE(c.name, 'Uncategorized') AS category, SUM(t.amount_cents) AS net, COUNT(*) AS n
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
        WHERE ${where} AND t.tx_type IN ('purchase','fee') GROUP BY t.category_id ORDER BY net DESC`, params);
    return {
      ok: true, from, to, category: cat ? cat.name : null,
      spend: dollars(totals.spend), refunds: dollars(totals.refunds), net: dollars(totals.net), transactionCount: Number(totals.n) || 0,
      income: dollars(income?.cents),
      ...(odd ? { needs_checking: {
        count: odd, amount: dollars(income.odd_cents), ids: oddIds.map((r) => r.id),
        why: 'Typed as income but stored as money out, so not counted in any total here. Ask the user which it is: budget.updateTransaction with tx_type deposit puts the sign right, tx_type purchase makes it spending.',
      } } : {}),
      byCategory: groups.map((g) => ({ category: g.category, spend: dollars(g.net), count: Number(g.n) || 0 })),
    };
  }

  // ── Changing a transaction ────────────────────────────────────────────

  const TX_FIELDS = ['merchant', 'amount', 'category', 'notes', 'tx_type', 'clear'];

  /** What a call changes on a row: the statement's parts, and each field before and after. A field already as asked is not a change. */
  async function editOf(row, args, { confirming = false } = {}) {
    const sets = [];
    const params = [];
    const changed = {};
    const put = (name, column, value, before, after) => {
      if (before === after) return false;
      sets.push(`${column} = ?`); params.push(value); changed[name] = { from: before, to: after };
      return true;
    };
    const clear = readClear(args.clear, ['merchant', 'category', 'notes']);
    for (const f of clear) if (readText(args[f], f) !== undefined) throw new ToolInputError(`${f} is both given and in clear: send one of the two.`);

    const merchant = clear.includes('merchant') ? null : readText(args.merchant, 'merchant');
    if (merchant !== undefined) put('merchant', 'merchant', merchant, row.merchant ?? null, merchant);

    const type = readChoice(args.tx_type, 'tx_type', [...deps.txTypes, 'other'], 'A refund is a purchase with a negative amount.');
    const typeChanged = type !== undefined && put('tx_type', 'tx_type', type, row.tx_type ?? null, type);
    if (typeChanged) sets.push(`tx_type_source = 'manual'`);
    const txType = type ?? row.tx_type;

    const sent = readCents(args.amount);
    const cents = Number(row.amount_cents) || 0;
    // Confirming a row, or naming its type, also settles its sign: an import
    // can leave income positive until someone says what the row is.
    let signFixed = {};
    if (sent !== undefined || type !== undefined || confirming) {
      const next = storedCents(sent ?? cents, txType, cents);
      put('amount', 'amount_cents', next, dollars(cents), dollars(next));
      if (next === -(sent ?? cents) && next !== 0) signFixed = { sign: `The sign was put right: ${txType === 'deposit' ? 'income is money in, stored negative' : 'a transfer keeps the side it is on'}, so the amount is ${dollars(next)}.` };
    }

    let category = null;
    if (clear.includes('category')) {
      if (put('category', 'category_id', null, row.category_name ?? null, null)) sets.push(`categorization_source = 'manual'`, 'matched_rule_id = NULL');
    } else {
      const name = readText(args.category, 'category');
      const cat = name ? await categoryNamed(name) : null;
      if (cat && cat.id !== row.category_id) {
        put('category', 'category_id', cat.id, row.category_name ?? null, cat.name);
        sets.push(`categorization_source = 'manual'`, 'matched_rule_id = NULL');
        category = cat;
      }
    }

    // The import's own marks in a note stay beside the user's words, as in the
    // editor; the one asking where a transfer came from ends with the transfer.
    const { note, tags } = deps.splitNotes(row.notes);
    const leftTransfer = typeChanged && row.tx_type === 'transfer';
    const kept = leftTransfer ? tags.filter((t) => t !== deps.noFromTag) : tags;
    const sentNote = readText(args.notes, 'notes');
    const nextNote = clear.includes('notes') ? '' : sentNote === undefined ? note : deps.splitNotes(sentNote).tags.length ? deps.splitNotes(sentNote).note : sentNote;
    if (nextNote !== note || kept.length !== tags.length) {
      sets.push('notes = ?'); params.push([nextNote, ...kept].filter(Boolean).join(' ') || null);
      if (nextNote !== note) changed.notes = { from: note || null, to: nextNote || null };
    }
    if (leftTransfer && row.counter_account_id) sets.push('counter_account_id = NULL');
    return { sets, params, changed, category, signFixed };
  }

  const saveTx = (id, sets, params) => db.run(`UPDATE transactions SET ${[...sets, 'user_overridden = 1', 'updated_at = ?'].join(', ')} WHERE id = ?`, [...params, now(), id]);

  /** The rule that would file a merchant now. */
  async function filingRule(merchant) {
    const hit = deps.matchRule(await deps.loadRules(), merchant);
    return hit ? db.get(
      'SELECT r.id, r.pattern, r.match_type, r.category_id, r.auto_created, c.name AS category_name FROM categorization_rules r JOIN categories c ON c.id = r.category_id WHERE r.id = ?', [hit.id]) : null;
  }

  /** Teach the merchant's category as the editor does, and say where the next import really goes. */
  async function rememberChoice(merchant, category) {
    if (!merchant) return { future_imports: 'No rule was made: the transaction has no merchant.' };
    if (category.kind !== 'expense') return { future_imports: `No rule was made: rules file expenses, and ${category.name} is ${category.kind}.` };
    const before = await filingRule(merchant);
    if (before && before.category_id === category.id) return { future_imports: `Already filed under ${category.name} by a rule.`, rule_id: before.id };
    if (before && !before.auto_created) {
      return { future_imports: `The user's own rule "${before.pattern}" still files "${merchant}" under ${before.category_name}; it was not changed. budget.createCategorizationRule changes it.`, rule_id: before.id };
    }
    const resting = await db.get(`SELECT r.id, c.name AS category_name FROM categorization_rules r JOIN categories c ON c.id = r.category_id
      WHERE LOWER(r.pattern) = LOWER(?) AND r.match_type = 'exact' AND r.active = 1 AND r.auto_created = 0 AND c.archived = 1`, [merchant]);
    if (resting) return { future_imports: `No rule was made: the user's own rule for "${merchant}" files into ${resting.category_name}, which is archived. budget.createCategorizationRule changes it.`, rule_id: resting.id };
    try { await deps.learnRule(merchant, category.id); } catch (err) { return { future_imports: `No rule was saved: ${err?.message || err}` }; }
    const after = await filingRule(merchant);
    if (!after || after.category_id !== category.id) return { future_imports: after ? `Still filed under ${after.category_name} by the rule "${after.pattern}".` : `No rule was made for "${merchant}".`, ...(after ? { rule_id: after.id } : {}) };
    return {
      future_imports: `A rule now files every future import from "${merchant}" under ${category.name}${before ? ` (it was ${before.category_name})` : ''}. budget.deleteCategorizationRule turns it off.`,
      rule_id: after.id,
    };
  }

  async function updateTransaction(args) {
    checkNames(args, ['id', ...TX_FIELDS, 'status', 'transaction_date', 'remember']);
    const row = await needTx(needText(args.id, 'id'));
    const remember = readFlag(args.remember, 'remember');
    const day = readDay(args.transaction_date, 'transaction_date');
    const status = readChoice(args.status, 'status', TX_STATUSES);
    const edit = await editOf(row, args, { confirming: status === 'confirmed' });
    if (day && day !== row.transaction_date) { edit.sets.push('transaction_date = ?'); edit.params.push(day); edit.changed.transaction_date = { from: row.transaction_date, to: day }; }
    if (status && status !== row.status) { edit.sets.push('status = ?'); edit.params.push(status); edit.changed.status = { from: row.status, to: status }; }
    if (!edit.sets.length) {
      if (![...TX_FIELDS, 'status', 'transaction_date'].some((k) => (k === 'clear' ? readClear(args.clear, ['merchant', 'category', 'notes']).length : readText(args[k], k) !== undefined))) {
        throw new ToolInputError('no fields to update: give one of merchant, amount, category, status, notes, tx_type, transaction_date, or clear.');
      }
      return ok({ id: row.id, changed: {}, message: 'Nothing changed: the transaction already is so.', transaction: txForModel(row) });
    }
    await saveTx(row.id, edit.sets, edit.params);
    const after = await needTx(row.id);
    const learned = !edit.category ? {} : remember === false
      ? { future_imports: 'Not remembered: only this transaction was filed.' }
      : await rememberChoice(after.merchant, edit.category);
    return ok({ id: row.id, changed: edit.changed, ...edit.signFixed, ...learned, transaction: txForModel(after) });
  }

  async function resolveReview(args) {
    checkNames(args, ['id', ...TX_FIELDS]);
    const id = needText(args.id, 'id');
    const row = await txById(id);
    if (row) {
      if (row.status !== 'review') throw new ToolInputError(`Transaction ${id} is not waiting for review (its status is ${row.status}). budget.updateTransaction changes it.`);
      const edit = await editOf(row, args, { confirming: true });
      await saveTx(id, [...edit.sets, `status = 'confirmed'`], edit.params);
      return ok({ id, resolved: true, kind: 'transaction_review', changed: { ...edit.changed, status: { from: 'review', to: 'confirmed' } }, ...edit.signFixed, transaction: txForModel(await needTx(id)), left_in_review: await leftInReview() });
    }
    const email = await db.get('SELECT id, resolved_at FROM pending_review WHERE id = ?', [id]);
    if (!email) throw new ToolInputError(`Nothing in review has the id ${id}. budget.listPendingReview lists what is waiting.`);
    if (email.resolved_at) throw new ToolInputError(`${id} was already resolved.`);
    const given = TX_FIELDS.filter((f) => (Array.isArray(args[f]) ? args[f].length : readText(args[f], f) !== undefined));
    if (given.length) throw new ToolInputError(`${id} is an email with no transaction in the ledger, so ${given.join(', ')} cannot be set on it. Call again with only the id to clear it from review.`);
    await db.run('UPDATE pending_review SET resolved_at = ?, resolution = ? WHERE id = ?', [now(), 'resolved', email.id]);
    return ok({ id, resolved: true, kind: 'email_review', message: 'The email is cleared from review. No transaction was made from it.', left_in_review: await leftInReview() });
  }

  async function deleteTransaction(args) {
    checkNames(args, ['id', 'reason']);
    const id = needText(args.id, 'id');
    const reason = readText(args.reason, 'reason') ?? null;
    const row = await db.get('SELECT * FROM transactions WHERE id = ?', [id]);
    if (!row) throw new ToolInputError(`Transaction not found: ${id}. budget.queryTransactions lists them with their ids.`);
    const shown = txForModel(await needTx(id));
    await db.run('INSERT OR REPLACE INTO transactions_trash (id, row_json, deleted_at, delete_reason) VALUES (?,?,?,?)', [id, JSON.stringify(row), now(), reason]);
    await db.run('DELETE FROM transactions WHERE id = ?', [id]);
    return ok({ id, trashed: true, deleted: shown, message: `Only this one was deleted. budget.restoreTransaction puts it back for ${TRASH_DAYS} days.` });
  }

  async function restoreTransaction(args) {
    checkNames(args, ['id']);
    const id = needText(args.id, 'id');
    const kept = await db.get('SELECT row_json FROM transactions_trash WHERE id = ?', [id]);
    if (!kept) throw new ToolInputError(`Not in trash: ${id}. budget.listTrash lists what can be restored.`);
    if (await db.get('SELECT id FROM transactions WHERE id = ?', [id])) throw new ToolInputError(`Transaction ${id} is already in the ledger.`);
    let row;
    try { row = JSON.parse(kept.row_json); } catch { throw new ToolInputError(`The trash holds ${id} in a form that cannot be read.`); }
    const cols = Object.keys(row);
    await db.run(`INSERT INTO transactions (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((k) => row[k]));
    await db.run('DELETE FROM transactions_trash WHERE id = ?', [id]);
    return ok({ id, restored: true, transaction: txForModel(await needTx(id)) });
  }

  // ── Limits, categories, rules, the sync's start ───────────────────────

  async function setBudget(args) {
    checkNames(args, ['category', 'amount', 'month']);
    const cat = await categoryNamed(needText(args.category, 'category'));
    const cents = readCents(args.amount);
    if (cents === undefined || cents < 0) throw new ToolInputError('amount is required: the monthly limit in dollars, 0 or more, such as 400.');
    const month = readMonth(args.month, 'month') ?? deps.monthKey();
    const was = await db.get('SELECT limit_cents FROM budgets WHERE category_id = ? AND month_key = ?', [cat.id, month]);
    const usual = await db.get('SELECT monthly_limit_cents AS cents FROM categories WHERE id = ?', [cat.id]);
    const before = was ? dollars(was.limit_cents) : usual?.cents ? dollars(usual.cents) : null;
    const answer = { category: cat.name, month, limit: dollars(cents), before };
    if (was && Number(was.limit_cents) === cents) return ok({ ...answer, message: `Nothing changed: the ${cat.name} limit for ${month} already is $${dollars(cents).toFixed(2)}.` });
    const at = now();
    await db.run(
      `INSERT INTO budgets (id, category_id, month_key, limit_cents, rollover_cents, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)
       ON CONFLICT(category_id, month_key) DO UPDATE SET limit_cents = excluded.limit_cents, updated_at = excluded.updated_at`,
      [crypto.randomUUID(), cat.id, month, cents, at, at]);
    return ok({ ...answer, message: `Set ${cat.name} budget to $${dollars(cents).toFixed(2)} for ${month}${before === null ? ' (it had none)' : ` (it was $${before.toFixed(2)})`}. Other months and categories are as they were.` });
  }

  async function createCategory(args) {
    checkNames(args, ['name', 'kind']);
    const name = needText(args.name, 'name');
    const kind = readChoice(args.kind, 'kind', ['expense', 'income']);
    const found = await db.get('SELECT id, name, kind, archived FROM categories WHERE LOWER(name) = LOWER(?) ORDER BY (name = ?) DESC, archived ASC LIMIT 1', [name, name]);
    if (found) {
      if (kind && kind !== found.kind) throw new ToolInputError(`"${found.name}" already exists as an ${found.kind} category. Choose another name.`);
      if (!found.archived) return ok({ id: found.id, name: found.name, kind: found.kind, alreadyExisted: true, message: `Nothing changed: the category "${found.name}" is already there. Use it.` });
      await db.run('UPDATE categories SET archived = 0 WHERE id = ?', [found.id]);
      const resting = await count('SELECT COUNT(*) AS n FROM categorization_rules WHERE category_id = ? AND active = 1', [found.id]);
      return ok({ id: found.id, name: found.name, kind: found.kind, unarchived: true, message: `"${found.name}" was archived and is back, with its past transactions${resting ? ` and ${plural(resting, 'rule')} filing into it` : ''}.` });
    }
    const id = crypto.randomUUID();
    const last = await db.get('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories WHERE kind = ?', [kind ?? 'expense']);
    await db.run('INSERT INTO categories (id, name, kind, sort_order, archived) VALUES (?,?,?,?,0)', [id, name, kind ?? 'expense', (Number(last?.m) || 0) + 1]);
    return ok({ id, name, kind: kind ?? 'expense', created: true });
  }

  async function renameCategory(args) {
    checkNames(args, ['from', 'to']);
    const cat = await categoryNamed(needText(args.from, 'from', 'the current name of the category'), { archivedToo: true });
    const to = needText(args.to, 'to', 'the new name');
    if (to === cat.name) return ok({ id: cat.id, name: to, message: 'Nothing changed: that is its name already.' });
    const taken = await db.get('SELECT name FROM categories WHERE LOWER(name) = LOWER(?) AND id != ?', [to, cat.id]);
    if (taken) throw new ToolInputError(`There is already a category named "${taken.name}". Two cannot share a name, and renaming does not merge them.`);
    await db.run('UPDATE categories SET name=? WHERE id=?', [to, cat.id]);
    return ok({ id: cat.id, name: { from: cat.name, to }, message: 'Its transactions, limits and rules follow the new name.' });
  }

  async function deleteCategory(args) {
    checkNames(args, ['name']);
    const cat = await categoryNamed(needText(args.name, 'name', 'the category to archive'), { archivedToo: true });
    if (cat.archived) return ok({ id: cat.id, name: cat.name, archived: true, message: 'Nothing changed: it is archived already.' });
    await db.run('UPDATE categories SET archived=1 WHERE id=?', [cat.id]);
    const kept = await count('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?', [cat.id]);
    const resting = await count('SELECT COUNT(*) AS n FROM categorization_rules WHERE category_id = ? AND active = 1', [cat.id]);
    return ok({ id: cat.id, name: cat.name, archived: true, message: `Archived, not erased: ${plural(kept, 'transaction')} keep${kept === 1 ? 's' : ''} it${resting ? `, and ${plural(resting, 'rule')} filing into it rest${resting === 1 ? 's' : ''}` : ''}. budget.createCategory with this name brings it back.` });
  }

  async function saveRule(args) {
    checkNames(args, ['merchant', 'category', 'matchType']);
    const pattern = needText(args.merchant, 'merchant', 'the text the rule matches');
    const matchType = readChoice(args.matchType, 'matchType', RULE_MATCH_TYPES) ?? 'contains';
    checkRulePattern(pattern, matchType);
    const cat = await categoryNamed(needText(args.category, 'category', 'the name of the category'));
    // One rule for one merchant text and match type: the one there is changed
    // in place, and a second left from before is turned off. An off rule is
    // turned back on, and a learned one becomes the user's.
    const same = await db.all(
      `SELECT r.id, r.active, r.auto_created, r.category_id, c.name AS category_name FROM categorization_rules r LEFT JOIN categories c ON c.id = r.category_id
        WHERE LOWER(r.pattern) = LOWER(?) AND r.match_type = ? ORDER BY r.active DESC, r.priority DESC, r.created_at ASC`, [pattern, matchType]);
    const [mine, ...rest] = same;
    const spare = rest.filter((r) => r.active);
    const at = now();
    const answer = { merchant: pattern, matchType, category: cat.name };
    const past = 'Past transactions keep their category.';
    if (!mine) {
      const id = crypto.randomUUID();
      await db.run(
        `INSERT INTO categorization_rules (id, pattern, match_type, category_id, priority, auto_created, active, created_at, updated_at) VALUES (?,?,?,?,100,0,1,?,?)`,
        [id, pattern, matchType, cat.id, at, at]);
      return ok({ id, action: 'created', ...answer, message: `Future imports that match "${pattern}" (${matchType}) go to ${cat.name}. ${past}` });
    }
    if (mine.active && !mine.auto_created && mine.category_id === cat.id && !spare.length) return ok({ id: mine.id, action: 'none', ...answer, message: 'Nothing changed: that rule is already there.' });
    await db.run('UPDATE categorization_rules SET category_id = ?, priority = 100, auto_created = 0, active = 1, updated_at = ? WHERE id = ?', [cat.id, at, mine.id]);
    for (const r of spare) await db.run('UPDATE categorization_rules SET active = 0, updated_at = ? WHERE id = ?', [at, r.id]);
    return ok({
      id: mine.id, action: mine.active ? 'updated' : 'turned back on', ...answer, category_before: mine.category_name,
      message: `Future imports that match "${pattern}" (${matchType}) go to ${cat.name}.${spare.length ? ` ${plural(spare.length, 'other rule')} for the same text turned off.` : ''} ${past}`,
    });
  }

  async function turnOffRule(args) {
    checkNames(args, ['id']);
    const id = needText(args.id, 'id');
    const rule = await db.get('SELECT r.id, r.pattern, r.match_type, r.active, c.name AS category_name FROM categorization_rules r LEFT JOIN categories c ON c.id = r.category_id WHERE r.id = ?', [id]);
    if (!rule) throw new ToolInputError(`No rule has the id ${id}. budget.listRules lists them with their ids.`);
    const answer = { id, merchant: rule.pattern, matchType: rule.match_type, category: rule.category_name };
    if (!rule.active) return ok({ ...answer, message: 'Nothing changed: the rule is off already.' });
    await db.run('UPDATE categorization_rules SET active = 0, updated_at = ? WHERE id = ?', [now(), id]);
    return ok({ ...answer, deactivated: true, message: 'The rule is off: it files nothing from now on. Past transactions keep their category. budget.createCategorizationRule with the same merchant turns it back on.' });
  }

  async function setSyncCursor(args) {
    checkNames(args, ['date', 'reason', 'last_gmail_message_id']);
    const next = deps.cursor.normal(needText(args.date, 'date', 'the day the next sync starts from, as YYYY-MM-DD'));
    if (!next) throw new ToolInputError('date must be a real date as YYYY-MM-DD, or an ISO timestamp.');
    if (Date.parse(next) > Date.now()) throw new ToolInputError(`${next.slice(0, 10)} is in the future: the sync would then pass over every email until that day.`);
    const messageId = readText(args.last_gmail_message_id, 'last_gmail_message_id') ?? null;
    const before = await deps.cursor.read();
    await deps.cursor.set(next, messageId, readText(args.reason, 'reason') ?? '', before);
    const forward = typeof before === 'string' && before && Date.parse(next) > Date.parse(before);
    return ok({
      previousLastSyncedAt: typeof before === 'string' ? before : null, lastSyncedAt: next,
      message: forward ? 'Moved forward: emails between the two dates that were not synced yet will be passed over.' : 'The next budget.runSync starts from here. Emails already recorded are not recorded twice.',
    });
  }

  const write = (fn) => guarded(fn, { writes: true });
  return {
    readSummary,
    summary: guarded(async (args) => ok(await readSummary(args))),
    search: guarded(search),
    queryTransactions: guarded(queryTransactions),
    getTransaction: guarded(getTransaction),
    listPendingReview: guarded(listPendingReview),
    listTrash: guarded(listTrash),
    listCategories: guarded(listCategories),
    listRules: guarded(listRules),
    updateTransaction: write(updateTransaction),
    resolveReview: write(resolveReview),
    deleteTransaction: write(deleteTransaction),
    restoreTransaction: write(restoreTransaction),
    setBudget: write(setBudget),
    createCategory: write(createCategory),
    renameCategory: write(renameCategory),
    deleteCategory: write(deleteCategory),
    saveRule: write(saveRule),
    turnOffRule: write(turnOffRule),
    setSyncCursor: write(setSyncCursor),
  };
}
