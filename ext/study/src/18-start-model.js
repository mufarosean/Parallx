// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 18: START, THE PURE PART — what the Study bar says, and when a task is finished
// ═══════════════════════════════════════════════════════════════════════════════
//
// Start on a task opens its material with a Study bar over it (74-start.js):
// the task, a timer, the page reached or the problems done, Pause, Stop and
// Done. What the bar says, and when the task finishes by itself, is worked
// out here with no clock, no screen and no record: the timer's seconds, the
// editor's position and the tools' reports of work are handed in.

/** The bar's timer: m:ss, and h:mm:ss from an hour on. */
function stBarClockWords(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** The kinds of task whose work is counted in items, and what an item is called. */
const ST_BAR_ITEMS = { problems: 'problems', mixed: 'problems', hard: 'problems', new: 'problems', starred: 'problems', due: 'problems', cards: 'cards' };

/**
 * Is a Read task finished by the page in front: its last page (`task.to`)
 * or past it, after a page before the last was seen in this session
 * (`seenBefore`). So opening a reading already at its end ticks nothing, a
 * task of one page is finished by Done, and a task with no last page never
 * finishes by itself.
 */
function stBarReached(task, seenBefore, page) {
  if (!task || task.kind !== 'read') return false;
  const last = Math.floor(Number(task.to) || 0);
  const at = Math.floor(Number(page) || 0);
  return last > 0 && !!seenBefore && at >= last;
}

/** Is this one of a reading's own pages before its last. A file passes its first page on the way to the one it opens at: that one is not read. */
function stBarSeenBefore(task, page) {
  const at = Math.floor(Number(page) || 0);
  return at >= (Math.floor(Number(task.from) || 0) || 1) && at < (Math.floor(Number(task.to) || 0));
}

/**
 * The page a reading opens at: the page reached on its file when it lies
 * within the task's pages (past its first, before its last), so Start again
 * after Stop carries on where he stopped; else the task's first page (`from`,
 * the first page the title names when the task has none, else 1).
 */
function stStartPage(task, reached, named = 0) {
  const from = Math.floor(Number(task && task.from) || 0) || Math.floor(Number(named) || 0) || 1;
  const to = Math.floor(Number(task && task.to) || 0);
  const at = Math.floor(Number(reached) || 0);
  return at > from && (!to || at < to) ? at : from;
}

/** Is a task of items finished by the items done in this session: as many as its count, when it has one. */
function stBarCounted(task, done) {
  const count = Math.floor(Number(task && task.count) || 0);
  return !!task && !!ST_BAR_ITEMS[task.kind] && count > 0 && Math.floor(Number(done) || 0) >= count;
}

/**
 * Items worked on `day` on the task's papers, from the tools' reports of
 * work (api.work): `reports` [{ kind, entries }], each entry { day, groups,
 * items }; `units` the task's papers ([{ name, also }]). Only reports of the
 * task's kind of work count ("Problems" for a problems task, "Cards" for
 * cards), and an entry counts once, for the first of its groups a paper
 * claims (as the work log counts it). Which tool reported it is never asked.
 */
function stBarItems(reports, units, day, kindWord) {
  const want = String(kindWord || '').toLowerCase();
  let n = 0;
  for (const r of reports || []) {
    if (!r || String(r.kind || '').toLowerCase() !== want) continue;
    for (const e of Array.isArray(r.entries) ? r.entries : []) {
      if (!e || e.day !== day) continue;
      if (stWorkUnitIndex(units, e.groups) < 0) continue;
      n += Math.max(0, Math.floor(Number(e.items) || 0));
    }
  }
  return n;
}

/** What the bar says of how far he is: "Page 9" for a reading whose editor reports its page, "1 of 3 problems" (or "1 problem done") for work in items, '' otherwise. */
function stBarProgressWords(task, { page = 0, done = null } = {}) {
  if (!task) return '';
  const noun = ST_BAR_ITEMS[task.kind];
  if (noun) {
    if (done === null || done === undefined) return '';
    const n = Math.max(0, Math.floor(Number(done) || 0));
    const count = Math.floor(Number(task.count) || 0);
    if (count > 0) return `${n} of ${count} ${noun}`;
    return `${n} ${n === 1 ? noun.replace(/s$/, '') : noun} done`;
  }
  const p = Math.floor(Number(page) || 0);
  return p > 0 ? `Page ${p}` : '';
}

/** The words the bar's timer is spoken with, and its planned minutes beside it: "8:42 of 90 min". */
function stBarTimerWords(seconds, minutesPlanned) {
  const planned = Math.round(Number(minutesPlanned) || 0);
  return planned > 0 ? `${stBarClockWords(seconds)} of ${planned} min` : stBarClockWords(seconds);
}
