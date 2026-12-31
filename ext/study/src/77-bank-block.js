// ═════════════════════════════════════════════════════════════════════
// SECTION 77: PRACTICE PROBLEMS — a block for his pages
// ═════════════════════════════════════════════════════════════════════
//
// A few problems by paper, tag and how they stand, each opened by a press.
// The list keeps up as they are worked. Pages that hold the block an older
// build kept under another id go on with it (formerTypeIds), with the paper
// they were set to: that one is the problems' group, a new one the paper's id.

const ST_BLOCK_SHOWS = [{ value: 'all', label: 'All problems' }, { value: 'new', label: 'Not tried yet' }, { value: 'needsWork', label: 'Needs work (Hard or Medium)' }, { value: 'starred', label: 'Starred' }];
const ST_BLOCK_SIZES = [3, 5, 10, 25];
const ST_BLOCK_NONE = { needsWork: 'Nothing here needs work.', new: 'Every problem here has been tried.', starred: 'No starred problems here.' };

/** PURE. The block's title: "Needs work · Clark · #ldf". */
function stBlockTitle(config, paperName) {
  const show = ST_BLOCK_SHOWS.find((s) => s.value === config.show) || ST_BLOCK_SHOWS[0];
  return [show.value === 'all' ? 'Problems' : show.label.replace(/ \(.*\)$/, ''), paperName, config.tag ? `#${config.tag}` : ''].filter(Boolean).join(' · ');
}

/** PURE. The problems a block shows, in its order: what needs work has the Hard first, longest untouched first. `inPaper` says whether a row is on the paper chosen. Practice exams stay unseen. */
function stBlockPick(rows, config, inPaper = () => true) {
  const tag = stTagName(config.tag);
  const n = Math.round(Number(config.limit));
  let picked = rows.filter((r) => r.kind === 'problem' && !r.exam && inPaper(r) && (!tag || r.tags.some((t) => stTagName(t) === tag)));
  if (config.show === 'new') picked = picked.filter((r) => r.state === 'rest' && !r.started);
  else if (config.show === 'starred') picked = picked.filter((r) => r.starred);
  else if (config.show === 'needsWork') picked = picked.filter((r) => r.state === 'poor' || r.state === 'middling').sort((a, b) => (a.state === 'poor' ? 0 : 1) - (b.state === 'poor' ? 0 : 1) || a.at - b.at);
  return picked.slice(0, n >= 1 ? Math.min(25, n) : 5);
}

/** The paper a block is set to: { name, has(row) }; none chosen has every row. */
async function stBlockPaper(value) {
  const said = String(value || '');
  if (!said) return { name: '', has: () => true };
  if (/^\d+$/.test(said)) {
    const p = await db.get('SELECT name FROM st_papers WHERE id = ?', [Number(said)]);
    return { name: p ? p.name : '', has: (r) => r.paperId === Number(said) };
  }
  const mine = await db.all('SELECT question_id, grp_label FROM st_sheets WHERE lower(grp) = lower(?)', [said]);
  const ids = new Set(mine.map((r) => Number(r.question_id)));
  return { name: (mine[0] && mine[0].grp_label) || said, has: (r) => ids.has(r.id) };
}

function stBankBlock() {
  return {
    typeId: 'parallx-community.study.problems',
    formerTypeIds: ['parallx.worksheet.practice'],
    label: 'Practice Problems',
    description: 'Problems to work, by paper, tag and how they stand',
    icon: 'graduation-cap',
    aliases: ['problems', 'practice', 'questions'],
    defaultConfig: { show: 'needsWork', paper: '', tag: '', limit: 5 },
    settings: {
      title: 'Practice problems',
      fields: {
        show: { type: 'enum', label: 'Show', options: ST_BLOCK_SHOWS },
        paper: { type: 'enum', label: 'Paper', options: async () => { const { rows, paperName } = await stEveryBankRow(); const ids = new Set(rows.filter((r) => r.kind === 'problem' && r.paperId).map((r) => r.paperId)); return [{ value: '', label: 'Any paper' }, ...[...ids].map((id) => ({ value: String(id), label: paperName(id) })).sort((a, b) => a.label.localeCompare(b.label))]; } },
        tag: { type: 'enum', label: 'Tag', options: async () => { const tags = new Set((await stEveryBankRow()).rows.filter((r) => r.kind === 'problem').flatMap((r) => r.tags)); return [{ value: '', label: 'Any tag' }, ...[...tags].sort().map((t) => ({ value: t, label: t }))]; } },
        limit: { type: 'enum', label: 'How many', options: ST_BLOCK_SIZES.map((n) => ({ value: String(n), label: `Up to ${n}` })) },
      },
    },
    readable: (config) => `[Practice problems: ${stBlockTitle(config, '')}]`,
    render(body, ctx) {
      const ui = _api.ui;
      let config = ctx.config;
      let seq = 0;
      let timer = 0;
      let paper = { name: '' };
      body.classList.add('st-block');
      ctx.setActions([{ label: 'Open Questions', run: () => void _api.commands.executeCommand('study.openQuestions', { kind: 'problem', ...(/^\d+$/.test(String(config.paper || '')) ? { paper: String(config.paper) } : {}), ...(config.tag ? { tag: String(config.tag) } : {}) }) }]);
      const draw = async () => {
        const mine = (seq += 1);
        const token = stActivation();
        const [{ rows, paperName }, chosen] = await Promise.all([stEveryBankRow(), stBlockPaper(config.paper)]);
        if (mine !== seq || !stIsCurrent(token)) return;
        paper = chosen;
        ctx.setTitle(stBlockTitle(config, paper.name));
        const picked = stBlockPick(rows, config, paper.has);
        if (!picked.length) { ctx.showNote(ST_BLOCK_NONE[config.show] || 'No problems match.'); return; }
        const held = document.activeElement && body.contains(document.activeElement) ? document.activeElement.dataset.problem : '';
        body.replaceChildren();
        for (const r of picked) {
          const row = ui.createRecord(body, { id: null, label: r.title, className: 'st-block__row', onOpen: () => void _api.commands.executeCommand('study.openProblem', r.id) });
          row.dataset.problem = String(r.id);
          const name = ui.createBlock(row, 'span', { className: 'st-block__name', text: r.title });
          if (r.starred) { const star = stIconEl(name, 'st-block__star', 'star', 12); star.setAttribute('role', 'img'); star.setAttribute('aria-label', 'Starred'); }
          ui.createBlock(row, 'span', { className: 'st-block__paper', text: paperName(r.paperId) });
          ui.createBlock(row, 'span', { className: `st-block__state st-block__state--${r.state}`, text: r.state === 'rest' && r.started ? 'In progress' : stBankWord(r) });
          if (held === String(r.id)) row.focus({ preventScroll: true });
        }
      };
      const run = () => void draw().catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the problems of a page could not be read:', err && err.message); });
      const off = onDataChanged(() => { clearTimeout(timer); timer = setTimeout(run, 400); });
      run();
      return { update: (next) => { config = next; run(); }, dispose: () => { seq += 1; clearTimeout(timer); stOff(off); } };
    },
  };
}

const ST_CSS_BLOCK = `
.st-block { display: flex; flex-direction: column; }
.st-block__row { display: flex; align-items: center; gap: var(--px-space-2); min-height: 30px; padding: 0 var(--px-space-1); border-radius: var(--px-radius-sm); }
.st-block__name { flex: 1; min-width: 0; overflow: hidden; font-size: var(--px-text-md); text-overflow: ellipsis; white-space: nowrap; }
.st-block__star { margin-left: var(--px-space-1); color: var(--px-warning); }
.st-block__star svg { fill: currentColor; vertical-align: -1px; }
.st-block__paper, .st-block__state { flex: 0 0 auto; color: var(--px-text-muted); font-size: var(--px-text-sm); }
.st-block__state { min-width: 5.5rem; text-align: right; }
.st-block__state--good { color: var(--px-success); }
.st-block__state--middling { color: var(--px-warning); }
.st-block__state--poor { color: var(--px-danger); }
`;

function registerBankBlock(context) {
  if (typeof _api.canvas?.registerBlock !== 'function') return;
  context.subscriptions.push(_api.canvas.registerBlock(stBankBlock()));
}
