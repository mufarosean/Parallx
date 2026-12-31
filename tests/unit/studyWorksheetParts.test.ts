// @vitest-environment jsdom
// studyWorksheetParts.test.ts — what Study gives the rest of the app of its questions: the chat tools, the Practice
// Problems block (the one his pages already hold included), the quiz left open on Home, and problems written from a document.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';
import { createUiApi } from '../../src/api/bridges/uiBridge';
import { CanvasBlocksBridge, getContributedBlock, type CanvasBlockRegistration } from '../../src/api/bridges/canvasBlocksBridge';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const subs: { dispose(): void }[] = [];
afterEach(() => { for (const s of subs.splice(0)) s.dispose(); document.body.replaceChildren(); });

async function world(more: Any = {}) {
  const h = studyHarness(['__testables']);
  const T: Any = h.S.__testables;
  const tools = new Map<string, Any>(); const commands = new Map<string, Any>(); const ran: Any[] = [];
  const blocks = new CanvasBlocksBridge('parallx-community.study', 'Study', subs);
  let card: Any; let source: Any;
  const api = {
    ...h.api, ui: createUiApi(), icons: { createIconHtml: () => '<svg></svg>' }, places: undefined,
    editors: { openEditor: async (o: Any) => { ran.push(['open', o.instanceId]); }, openEditors: [] },
    commands: { registerCommand: (id: string, fn: Any) => { commands.set(id, fn); return { dispose() {} }; }, executeCommand: async (id: string, ...a: Any[]) => { ran.push([id, ...a]); } },
    chat: { registerTool: (name: string, t: Any) => { tools.set(name, t); return { dispose() {} }; } },
    canvas: { ...h.api.canvas, registerBlock: (r: CanvasBlockRegistration) => blocks.registerBlock(r) },
    home: { registerCardProvider: (p: Any) => { card = p; return { dispose() {} }; }, registerSource: (s: Any) => { source = s; return { dispose() {} }; } },
    ...more,
  };
  T.__setApi(api);
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'Exam 7', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1)");
  h.sql.exec("INSERT INTO st_papers (id, subject_id, name, created_at) VALUES (1, 1, 'Mack', 1), (2, 1, 'Clark', 1)");
  const sheet = (n: number) => JSON.stringify({ sheetOrder: ['a'], sheets: { a: { cellData: Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { 1: { v: i + 1, f: `=A${i + 1}` } }])) } } });
  await T.stAddProblems([
    { title: 'Reserve', question: 'Find the reserve.', workbook: sheet(3), paperId: 1, source: 'rf', tags: ['triangles'], group: 'mack1994', groupLabel: 'Mack (1994)' },
    { title: 'Growth curve', workbook: sheet(600), paperId: 2, source: 'rf', group: 'clark', groupLabel: 'Clark' },
    { title: 'Exam one', workbook: '{}', source: 'exam', group: 'pe1', groupLabel: 'Practice Exam 1' },
  ]);
  h.sql.exec("INSERT INTO st_questions (id, format, stem, answer, bank_id, paper_id, attempts, last_result, last_answered_at, origin, created_at) VALUES (100, 'short', 'Name the three assumptions', 'Independence.', 5, 1, 1, 'Wrong', 5, 'provider', 1)");
  const id = (t: string) => h.one('SELECT id FROM st_questions WHERE stem = ?', t).id as number;
  const context = { subscriptions: { push: (...d: Any[]) => { subs.push(...d); return d.length; } } };
  T.registerBank(context);
  return { h, T, tools, commands, ran, id, home: { get card() { return card; }, get source() { return source; } }, call: (name: string, args: Any = {}) => tools.get(name).handler(args) };
}

describe('the chat reads the bank', () => {
  it('has the three tools, none of which changes anything', async () => {
    const { tools } = await world();
    expect([...tools.keys()]).toEqual(['study_progress', 'study_work', 'study_notes']);
    expect([...tools.values()].every((t) => t.requiresConfirmation === false)).toBe(true);
  });

  it('progress: problems and conceptual questions, by paper and tag, each with how it last went', async () => {
    const { T, id, call } = await world();
    await T.stSaveSheetWork(id('Reserve'), { work: '{}', worked: true, rating: 'hard' });
    const said = (await call('study_progress')).content;
    expect(said).toContain('3 problems: ');
    expect(said).toContain('1 question: 1 wrong');
    expect(said).toContain('- Mack: 1 problem: 1 hard; 1 question: 1 wrong');
    expect(said).toContain('- #triangles: 1 problem: 1 hard');
    expect(said).toContain(`[id ${id('Growth curve')}] "Growth curve": problem · Clark · not tried yet`);
    expect(said).toContain('Practice Exam 1');
  });

  it('a long bank is listed a part at a time and says how to read on', async () => {
    const { T } = await world();
    const rows = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, title: `P${i + 1}`, kind: 'problem', state: 'rest', tags: [], paperId: 0 }));
    expect(T.stBankReport(rows, () => '')).toContain('Call study_progress again with from: 150');
    const rest = T.stBankReport(rows, () => '', { from: 150 });
    expect(rest).toContain('Questions 151 to 200 of 200');
    expect(rest).not.toContain('again with from');
  });

  it('a problem: his cells with their formulas, the solution and his note', async () => {
    const { T, id, call } = await world();
    expect((await call('study_work', { title: 'Reserve' })).content).toContain('HIS WORK: none yet');
    await T.stSaveSheetWork(id('Reserve'), { work: JSON.stringify({ sheets: { a: { cellData: { 4: { 2: { v: 42, f: '=B1*2' } } } } } }), worked: true, rating: 'medium' });
    await T.stSetQuestionNote(id('Reserve'), 'Watch the tail');
    const said = (await call('study_work', { id: id('Reserve') })).content;
    expect(said).toContain('rated medium');
    expect(said).toContain('C5: 42 (=B1*2)');
    expect(said).toContain('B3: 3 (=A3)');
    expect(said).toContain('Find the reserve.');
    expect(said).toContain('Watch the tail');
  });

  it('a sheet too long for one answer is read on from where it stopped', async () => {
    const { call, id } = await world();
    const first = (await call('study_work', { id: id('Growth curve') })).content;
    expect(first).toContain('B500: 500');
    expect(first).not.toContain('B501:');
    expect(first).toContain('cellsFrom: 500');
    const rest = (await call('study_work', { id: String(id('Growth curve')), cellsFrom: 500 })).content;
    expect(rest).toContain('B501: 501');
    expect(rest).toContain('Lines 501 to 600 of 600.');
  });

  it('a conceptual question: the answers he gave, the model answer', async () => {
    const { h, call } = await world();
    h.sql.exec("INSERT INTO st_sessions (id, name, scope_json, mode, answer_format, started_at) VALUES (7, 'S', '{}', 'practice', 'type', 1); INSERT INTO st_session_items (session_id, question_id, draw, ord, format_used, status, typed, answered_at) VALUES (7, 100, 0, 0, 'short', 'wrong', 'Linearity', 86400000)");
    const said = (await call('study_work', { id: 100 })).content;
    expect(said).toContain('Name the three assumptions');
    expect(said).toMatch(/\(wrong\): Linearity/);
    expect(said).toContain('MODEL ANSWER:\nIndependence.');
  });

  it('a wrong id, two of a title or none says what to do', async () => {
    const { call, id } = await world();
    expect(await call('study_work', { id: 'abc' })).toMatchObject({ isError: true, content: expect.stringContaining('must be the number') });
    expect(await call('study_work', { id: 9999 })).toMatchObject({ isError: true });
    expect(await call('study_work', {})).toMatchObject({ isError: true, content: expect.stringContaining('Pass an id or a title') });
    expect((await call('study_work', { title: 'e' })).content).toContain(`[id ${id('Reserve')}]`);
  });

  it('notes: on problems and conceptual questions, newest first', async () => {
    const { h, T, id, call } = await world();
    expect((await call('study_notes')).content).toContain('No notes yet');
    await T.stSetQuestionNote(id('Reserve'), 'Old');
    await T.stSetQuestionNote(100, 'Learn\nthese');
    h.sql.exec('UPDATE st_question_notes SET updated_at = question_id * 1000');
    const said = (await call('study_notes')).content;
    expect(said).toContain('2 of 4 questions carry a note');
    expect(said.indexOf('Learn / these')).toBeLessThan(said.indexOf('Old'));
    expect(said.indexOf('Learn / these')).toBeGreaterThan(0);
  });
});

describe('Practice Problems on a page', () => {
  const frame = (config: Any) => {
    const body = document.createElement('div'); document.body.appendChild(body);
    const state: Any = { config };
    const ctx: Any = { get config() { return state.config; }, setTitle: (t: string) => { state.title = t; }, setActions: (a: Any) => { state.actions = a; }, showNote: (n: string) => { state.note = n; body.replaceChildren(); } };
    return { body, ctx, state };
  };

  it('a block kept under the older id is this one, while no running tool has that id itself', async () => {
    await world();
    const mine = getContributedBlock('parallx-community.study.problems')!;
    expect(mine.ownerName).toBe('Study');
    expect(getContributedBlock('parallx.worksheet.practice')).toBe(mine);
    const other = new CanvasBlocksBridge('parallx.worksheet', 'Other', subs);
    const theirs = other.registerBlock({ ...mine.registration, typeId: 'parallx.worksheet.practice', formerTypeIds: undefined });
    expect(getContributedBlock('parallx.worksheet.practice')!.ownerName).toBe('Other');
    theirs.dispose();
    expect(getContributedBlock('parallx.worksheet.practice')).toBe(mine);
  });

  it('finds the paper an older block was set to, lists its problems and opens one', async () => {
    const { T, id, ran } = await world();
    const day = Date.now();
    await T.stSaveSheetWork(id('Reserve'), { work: '{}', worked: true, rating: 'hard' });
    await T.stSaveSheetWork(id('Growth curve'), { work: '{}', worked: true, rating: 'medium' });
    expect(day).toBeGreaterThan(0);
    const { body, ctx, state } = frame({ show: 'needsWork', paper: 'mack1994', tag: '', limit: 5 });
    const handle: Any = getContributedBlock('parallx.worksheet.practice')!.registration.render(body, ctx);
    await settle(20);
    expect(state.title).toBe('Needs work · Mack (1994)');
    expect([...body.querySelectorAll('.st-block__name')].map((n) => n.textContent)).toEqual(['Reserve']);
    expect(body.querySelector('.st-block__state')!.textContent).toBe('Hard');
    body.querySelector<HTMLButtonElement>('.st-block__row')!.click();
    expect(ran).toContainEqual(['study.openProblem', id('Reserve')]);
    state.config = { show: 'needsWork', paper: '2', limit: '3' };
    handle.update(state.config);
    await settle(20);
    expect(state.title).toBe('Needs work · Clark');
    expect([...body.querySelectorAll('.st-block__name')].map((n) => n.textContent)).toEqual(['Growth curve']);
    // It follows the work done.
    await T.stSaveSheetWork(id('Growth curve'), { work: '{}', worked: true, rating: 'easy' });
    await settle(460);
    expect(state.note).toBe('Nothing here needs work.');
    handle.dispose();
  });

  it('chooses: Hard first, longest untouched first; tried ones are not new; a practice exam is never shown', async () => {
    const { T } = await world();
    const r = (id: number, more: Any) => ({ id, kind: 'problem', state: 'rest', started: false, starred: false, tags: [], exam: '', at: 0, ...more });
    const rows = [r(1, { state: 'poor', at: 300, tags: ['LDF'] }), r(2, { state: 'middling', at: 100 }), r(3, { state: 'poor', at: 50 }), r(4, { state: 'good', starred: true }), r(5, { started: true }), r(6, {}), r(7, { exam: 'PE1' }), r(8, { kind: 'question', state: 'poor' })];
    const ids = (c: Any) => T.stBlockPick(rows, c).map((x: Any) => x.id);
    expect(ids({ show: 'needsWork' })).toEqual([3, 1, 2]);
    expect(ids({ show: 'new' })).toEqual([6]);
    expect(ids({ show: 'starred' })).toEqual([4]);
    expect(ids({ show: 'all', tag: 'ldf' })).toEqual([1]);
    expect(ids({ show: 'all' })).toEqual([1, 2, 3, 4, 5]);
    expect(ids({ show: 'all', limit: 100 })).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('his quizzes on Home', () => {
  it('the one left open is a card that resumes it; one never begun is neither a card nor in the list', async () => {
    const { T, h, id, home, commands, ran } = await world();
    const ids = [id('Reserve'), id('Growth curve')];
    const s = await T.stStartQuiz({ questionIds: ids, name: 'Mack quiz', paperId: 1, key: 'task:3' }, { open: false });
    expect(await home.card.read()).toBeNull();
    expect(await home.source.listRecent(10)).toEqual([]);
    h.sql.prepare('UPDATE st_session_items SET answered_at = 9 WHERE session_id = ? AND question_id = ?').run(s.id, ids[0]);
    expect(await home.card.read()).toMatchObject({ number: '2 of 2', line: 'Mack quiz, the quiz you left open.', action: { label: 'Resume', command: 'study.openQuiz', args: [s.id] } });
    expect((await home.source.listRecent(10))[0]).toMatchObject({ title: 'Mack quiz', kind: 'Quiz', where: 'Mack', summary: 'Left open on question 2 of 2.', stat: { value: '2', unit: 'questions' } });
    await commands.get('study.openQuiz')(s.id);
    expect(ran.some((r) => r[0] === 'open' && String(r[1]).includes(String(s.id)))).toBe(true);
    h.sql.prepare('UPDATE st_sessions SET finished_at = 99 WHERE id = ?').run(s.id);
    expect(await home.card.read()).toBeNull();
    expect((await home.source.find([String(s.id)]))[0]).toMatchObject({ summary: 'Completed.', touchedAt: 99 });
  });
});

describe('problems written from a document', () => {
  const answer = { problems: [
    { title: 'Loss ratio', tags: ['Loss Ratio'], solution_notes: 'Divide.', page: 2, parts: [
      { name: 'a', question: 'Find the ratio.', givens: [{ cell: 'B6', value: 'Premium', bold: true }, { cell: 'C6', value: 100 }, { cell: 'A1', value: 'over the question' }, { cell: 'ZZ9', value: 1 }], solution: [{ cell: 'C8', formula: '=80/C6' }] },
      { name: 'b', question: 'No work', givens: [], solution: [] }] },
    { title: '', parts: [] },
  ] };

  it('takes what can be used: cells on the grid below the question, parts with work, a page that exists', async () => {
    const { T } = await world();
    const [p, ...rest] = T.stWrittenProblems(answer.problems, { pages: 3 });
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ title: 'Loss ratio', tags: ['loss-ratio'], page: 2 });
    expect(p.parts).toHaveLength(1);
    expect(p.parts[0].givens.map((c: Any) => [c.row, c.col])).toEqual([[5, 1], [5, 2]]);
    expect(T.stWrittenProblems(answer.problems, { pages: 1 })[0].page).toBe(0);
    const givens = JSON.parse(T.stWrittenWorkbook(p, false)); const solved = JSON.parse(T.stWrittenWorkbook(p, true));
    expect(givens.sheets.p0.cellData[0][0].v).toBe('Find the ratio.');
    expect(givens.sheets.p0.cellData[7]).toBeUndefined();
    expect(solved.sheets.p0.cellData[7][2].f).toBe('=80/C6');
    expect(solved.sheets.p0.cellData[5][2].v).toBe(100);
  });

  it('marks the pages of the material and keeps to its room', async () => {
    const { T } = await world();
    expect(T.stWriteMaterial({ pageTexts: ['one', '', 'three'] })).toEqual({ text: '[Page 1]\none\n\n[Page 3]\nthree', pages: 3 });
    expect(T.stWriteMaterial({ pageTexts: ['one', 'x'.repeat(100)] }, 30).text).toBe('[Page 1]\none');
    expect(T.stWriteMaterial({ text: 'plain' })).toEqual({ text: 'plain', pages: 0 });
  });

  it('asks which document, how many and what on, and adds them on the document\'s paper through Study\'s own model route', async () => {
    const send = vi.fn((_m: string, _msgs: Any[], _o: Any) => (async function* () { yield { content: JSON.stringify(answer) }; })());
    const said: string[] = [];
    const { T, h } = await world({
      lm: { getModels: async () => [{ id: 'mine' }], getActiveModel: async () => 'mine', getModelInfo: async () => ({ contextLength: 32768 }), sendChatRequest: send },
      window: { showQuickPick: async (items: Any[]) => items[0], showInputBox: async () => '2 on loss ratios', showInformationMessage: async (m: string) => { said.push(m); }, showErrorMessage: async (m: string) => { said.push(m); } },
      workspace: { getConfiguration: () => ({ get: (_k: string, f: unknown) => f }), workspaceFolders: [{ uri: 'file:///ws', name: 'ws' }], fs: { readdir: async () => [], exists: async () => true, stat: async () => ({ mtime: 1, size: 9 }), readFile: async () => ({ content: 'Loss ratios divide losses by premium. '.repeat(20), encoding: 'utf8' }) } },
    });
    h.sql.exec("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, label) VALUES (1, 2, 'guide', 'Clark.md', 'Clark guide')");
    expect(await T.stWriteProblemsAsk({ subjectId: 1 })).toBe(1);
    expect(said).toEqual(['1 problem written from Clark guide.']);
    const user = send.mock.calls[0][1][1].content;
    expect(user).toContain('Create 2 problem(s)');
    expect(user).toContain('loss ratios');
    const row = h.one("SELECT q.stem, q.paper_id, s.source, s.givens, s.solution, s.workbook FROM st_questions q JOIN st_sheets s ON s.question_id = q.id WHERE s.source = 'written'");
    expect(row).toMatchObject({ stem: 'Loss ratio', paper_id: 2, workbook: '' });
    expect(JSON.parse(row.solution).sheets.p0.cellData[7][2].f).toBe('=80/C6');
  });
});
