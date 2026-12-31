// ═══════════════════════════════════════════════════════════════════════════
// SECTION 67: PROGRESS — how the work on a subject stands
// ═══════════════════════════════════════════════════════════════════════════
//
// A place of a subject: what each week came to (hours, problems, questions),
// what each paper came to (problems, questions, the cards of a tool that
// reports them), what is due again, the level with Cash Out, the rewards and
// the quizzes. Each is a block of its own that a chart's switch or a press
// reads further. What they hold is worked out in 18-progress-model.js and
// read in 67-progress-data.js.

const ST_PROGRESS_MEASURES = [{ value: 'hours', label: 'Hours' }, { value: 'problems', label: 'Problems' }, { value: 'questions', label: 'Questions' }];

/** The Progress place of a subject. */
async function renderProgress(host, route, ctx) {
  let data = null;
  let today = stPlanToday();
  /** Which measure, and which kind of result. */
  let measure = 'hours';
  let kind = 'problem';

  const pane = _api.ui.createBlock(host, 'div', { className: 'st-home st-prog' });
  const inner = _api.ui.createBlock(pane, 'div', { className: 'st-home__in' });
  const p = stPageParts(ctx, pane, inner, () => data);
  const { ui, block, part, run } = p;
  const head = block(inner, 'st-home__head');
  const empty = block(inner, 'st-home__empty');
  const main = block(inner, 'st-prog__main');
  const wide = block(main, 'st-prog__col');
  const side = block(main, 'st-prog__col');
  const section = (parent, title) => {
    const card = block(parent, 'st-prog__card', { tag: 'section', attrs: { 'aria-label': title } });
    const top = block(card, 'st-prog__top');
    const h = block(top, 'st-prog__title', { text: title, attrs: { role: 'heading', 'aria-level': '2' } });
    return { card, top, h, body: block(card, 'st-prog__body') };
  };
  const week = section(wide, 'By Week');
  const paper = section(wide, 'By Paper');
  const due = section(side, 'Due Again');
  const level = section(side, 'Level');
  const quizzes = section(side, 'Past Quizzes');
  const rewards = section(side, 'Rewards');

  ctx.add(ui.createSegmented(week.top, { id: 'study.progress.measure', ariaLabel: 'By week, show', items: ST_PROGRESS_MEASURES, value: measure, onChange: (v) => { measure = v; draw(); } }));
  let kinds = null;

  const drawWeeks = () => {
    week.body.replaceChildren();
    const label = ST_PROGRESS_MEASURES.find((m) => m.value === measure).label;
    const top = Math.max(1, ...data.weeks.map((w) => w[measure]));
    const plot = block(week.body, 'st-prog__plot', { attrs: { 'aria-hidden': 'true' } });
    const tight = data.weeks.length > 9;
    for (const w of data.weeks) {
      const col = block(plot, 'st-prog__week', { attrs: { title: `${w.label}, ${stBreakSpanWords(w.monday, w.sunday)}: ${stHomeNum(w[measure])}` } });
      const rise = block(col, 'st-prog__rise');
      block(rise, 'st-prog__value', { text: stHomeNum(w[measure]) });
      block(rise, 'st-prog__bar').style.height = `${Math.round((w[measure] / top) * 100)}%`;
      block(col, 'st-prog__weekname', { text: tight ? w.short : w.label });
    }
    // The same figures as a table, for a screen reader.
    const table = block(week.body, 'st-sr', { attrs: { role: 'table', 'aria-label': `${label} by week` } });
    const row = (cells, first, rest) => { const r = block(table, '', { attrs: { role: 'row' } }); cells.forEach((c, i) => block(r, '', { tag: 'span', text: String(c), attrs: { role: i ? rest : first } })); };
    row(['Week', 'Dates', label], 'columnheader', 'columnheader');
    for (const w of data.weeks) row([w.label, stBreakSpanWords(w.monday, w.sunday), stHomeNum(w[measure])], 'rowheader', 'cell');
  };

  /** What By Paper can show: the two kinds of question, then each tool that reports cards. */
  const tools = () => [..._stProgressProviders.values()].filter((e) => stProgressHolds(e.provider, 'cards') && (e.groups || []).length);
  const kindItems = () => [{ value: 'problem', label: 'Problems' }, { value: 'question', label: 'Questions' }, ...tools().map((e, i, all) => ({ value: `tool:${e.provider.id}`, label: all.length > 1 ? String(e.provider.displayName || e.provider.id) : 'Cards' }))];
  const paperRows = () => {
    const tool = tools().find((e) => `tool:${e.provider.id}` === kind);
    if (tool) return { rows: stProgressToolPapers(data.papers, tool.groups), words: { ...ST_PROGRESS_PLAIN, ...(tool.provider.words || {}) }, open: (x) => void stProgressOpenItems(tool.provider.id, x.groups, 'poor'), opens: false };
    return { rows: stProgressPapers(data.papers, data.rows, kind), words: ST_BANK_WORDS[kind], open: (x) => run('study.openQuestions', { subjectId: data.subject.id, ...(x.paperId ? { paper: String(x.paperId) } : {}), kind }), opens: true };
  };

  const drawKinds = (items) => {
    if (kinds) kinds.dispose();
    if (!items.some((k) => k.value === kind)) kind = 'problem';
    kinds = ui.createSegmented(paper.top, { id: 'study.progress.kind', ariaLabel: 'By paper, show', items, value: kind, onChange: (v) => { kind = v; draw(); } });
  };

  const drawPapers = ({ rows, words, open, opens }) => {
    paper.body.replaceChildren();
    if (!rows.length) { block(paper.body, 'st-prog__none', { text: 'None yet.' }); return; }
    const legend = block(paper.body, 'st-prog__legend', { attrs: { 'aria-hidden': 'true' } });
    for (const state of ST_PROGRESS_STATES) {
      const key = block(legend, 'st-prog__key', { tag: 'span' });
      block(key, 'px-stacked-bar-key', { tag: 'span', attrs: { 'data-state': state } });
      block(key, '', { tag: 'span', text: String(words[state] || ST_PROGRESS_PLAIN[state]) });
    }
    const ul = block(paper.body, 'st-prog__papers', { tag: 'ul' });
    for (const x of rows) {
      const said = ST_PROGRESS_STATES.map((s, i) => `${x.counts[i]} ${String(words[s] || ST_PROGRESS_PLAIN[s]).toLowerCase()}`).join(', ');
      const cells = (parent) => {
        block(parent, 'st-prog__papername', { tag: 'span', text: x.name });
        ui.createStackedBar(parent, { label: `${x.name}: ${said}`, parts: ST_PROGRESS_STATES.map((state, i) => ({ state, count: x.counts[i], label: `${x.name}: ${x.counts[i]} ${String(words[state] || state).toLowerCase()}` })) });
        block(parent, 'st-prog__figure', { tag: 'span', text: `${x.total - x.counts[3]} of ${x.total}` });
      };
      const li = block(ul, '', { tag: 'li' });
      if (opens) cells(ui.createRecord(li, { id: `study.progress.paper.${x.paperId}`, label: `${x.name}: ${said}. Open its questions`, className: 'st-prog__paper', onOpen: () => open(x) }));
      else cells(block(li, 'st-prog__paper'));
    }
  };

  const drawDue = () => {
    due.body.replaceChildren();
    const line = block(due.body, 'st-prog__due');
    block(line, 'st-prog__big', { text: String(data.due.length) });
    if (data.due.length) ui.createButton(line, { id: 'study.progress.quizDue', label: 'Quiz', title: 'A quiz of what is due again, the weakest first.', command: 'study.quizDue', args: [data.subject.id] });
  };

  const drawLevel = () => {
    const x = data.xp;
    level.h.textContent = `Level ${x ? x.level : 1}`;
    level.card.setAttribute('aria-label', level.h.textContent);
    level.body.replaceChildren();
    const line = (label, figure) => { const l = block(level.body, 'st-home__sofarwords'); block(l, '', { tag: 'span', text: label }); block(l, 'st-home__sofarfig', { tag: 'span', text: figure }); };
    line('XP', `${x ? x.into : 0} of ${ST_XP.level}`);
    const bar = block(level.body, 'st-home__sofarbar', { attrs: { 'aria-hidden': 'true' } });
    block(bar, '', { tag: 'span' }).style.width = `${Math.round(((x ? x.into : 0) / ST_XP.level) * 100)}%`;
    if (!data.rate || !x) return;
    const cents = stXpCents(x.left, data.rate);
    line('To cash out', stXpDollars(cents));
    ui.createButton(level.body, { id: 'study.progress.cashOut', label: 'Cash Out…', title: `${x.left} XP at $${data.rate} per 100.`, disabled: !cents, command: 'study.cashOut' });
  };

  const drawQuizzes = () => {
    quizzes.body.replaceChildren();
    const ul = block(quizzes.body, 'st-prog__list st-prog__list--long', { tag: 'ul' });
    for (const q of data.quizzes) {
      const row = ui.createRecord(block(ul, '', { tag: 'li' }), { id: `study.progress.quiz.${q.id}`, label: `${q.name}, ${q.open ? 'open, ' : ''}${q.figure}`, className: 'st-prog__row', onOpen: () => void stOpenPane({ view: q.open ? 'session' : 'results', sessionId: q.id }) });
      block(row, 'st-prog__rowname', { tag: 'span', text: q.name });
      if (q.open) block(row, 'st-prog__open', { tag: 'span', text: 'Open' });
      block(row, 'st-prog__figure', { tag: 'span', text: q.figure });
    }
  };

  const drawRewards = () => {
    rewards.body.replaceChildren();
    const ul = block(rewards.body, 'st-prog__list', { tag: 'ul' });
    for (const r of data.rewards) {
      const li = block(ul, 'st-prog__row', { tag: 'li' });
      block(li, 'st-prog__rowname', { tag: 'span', text: r.title || r.id });
      block(li, 'st-prog__figure', { tag: 'span', text: `${r.xp} XP` });
    }
  };

  const draw = () => {
    if (!data) return;
    const on = data.state === 'papers';
    main.hidden = !on;
    empty.hidden = on;
    if (!on) { part('head', ['empty'], () => { stStudyHead(head, p, { view: 'progress', title: 'Progress' }); stPageEmpty(empty, p, data.state, 'study.progress'); }); return; }
    part('head', [data.subject.name, data.plan ? [data.plan.id, data.plan.exam, data.plan.start, data.plan.phases] : null, today, data.others],
      () => stStudyHead(head, p, { view: 'progress', plan: data.plan, subject: data.subject, today, title: data.subject.name, more: data.others.map((o) => ({ label: `Show ${o.name}`, icon: 'chart-column', onSelect: () => run('study.openProgress', { subjectId: o.id }) })) }));
    part('weeks', [measure, data.weeks], drawWeeks);
    const items = kindItems();
    part('kinds', items, () => drawKinds(items));
    const shown = paperRows();
    part('papers', [kind, shown.rows, shown.words], () => drawPapers(shown));
    part('due', data.due.length, drawDue);
    part('level', [data.xp, data.rate], drawLevel);
    quizzes.card.hidden = !data.quizzes.length;
    part('quizzes', data.quizzes, drawQuizzes);
    rewards.card.hidden = !data.rewards.length;
    part('rewards', data.rewards, drawRewards);
  };

  ctx.add({ dispose: () => { if (kinds) kinds.dispose(); } });
  stProgressWant();
  const pageOf = stRecordPage(ctx, () => { today = stPlanToday(); return stProgressLoad(route && route.subjectId, today); }, (next) => { data = next; draw(); });
  await pageOf.load();
}
