// What a tool's page block says to readers (custom blocks piece 6): search and
// the index find it by its readable line, export and the AI's read show it,
// and what it keeps for itself (privateConfig) stays out of the AI's read but
// survives the AI's rewrites and a Markdown round trip.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { CanvasBlocksBridge, type CanvasBlockRegistration } from '../../src/api/bridges/canvasBlocksBridge';
import { toolBlockReadable, privateConfigKeys, publicConfig, READABLE_MAX, keepPrivateConfig, withoutPrivateConfig } from '../../src/api/bridges/toolBlockReading';
import { tiptapJsonToMarkdown } from '../../src/built-in/canvas/markdownExport';
import { markdownToTiptapJson } from '../../src/built-in/canvas/markdownImport';
import { extractTextContent } from '../../src/built-in/chat/tools/builtInTools';
import { ChunkingService } from '../../src/services/chunkingService';
import { miniAppReadable } from '../../src/ui/answerFormApp';
import { createReadPageTool } from '../../src/built-in/canvas/ai/pageTools';
import { createEditPageTool } from '../../src/built-in/canvas/ai/editPageTool';
import { createEditBlockTool, createInsertBlockAfterTool, createReadBlockTool } from '../../src/built-in/canvas/ai/blockTools';
import { encodeCanvasContentFromDoc, decodeCanvasContent } from '../../src/built-in/canvas/contentSchema';
import { _resetResourceRegistryForTest, markResourceSeen, pageResourceKey } from '../../src/services/toolResourceRegistry';

const subs: Array<{ dispose(): void }> = [];
afterEach(() => { for (const s of subs.splice(0)) s.dispose(); });
beforeEach(() => _resetResourceRegistryForTest());

const TYPE = 'acme.tool.app';
function register(over: Partial<CanvasBlockRegistration> = {}): void {
  const b = new CanvasBlocksBridge('acme.tool', 'Acme', subs);
  b.registerBlock({
    typeId: TYPE, label: 'Acme App', description: 'd', icon: 'square', defaultConfig: {},
    render() { /* nothing drawn */ },
    readable: (c) => `Acme app: ${String(c.word ?? '')}`,
    privateConfig: ['state'],
    ...over,
  });
}
const block = (config: Record<string, unknown>, id = 'tb1') => ({ type: 'toolBlock', attrs: { id, blockType: TYPE, config, from: 'Acme' } });
const doc = (...content: unknown[]) => ({ type: 'doc', content });
const SECRET = 'MARMOSET-4417';
const outside = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '');

describe('the readable line', () => {
  it('comes from the running tool, as one line without comment marks, capped', () => {
    register({ readable: (c) => `Line one\n  two <!-- x --> ${'y'.repeat(3000)}${String(c.n ?? '')}` });
    const said = toolBlockReadable(TYPE, { n: 1 });
    expect(said.startsWith('Line one two <! -- x -- > ')).toBe(true);
    expect(said).not.toContain('\n');
    expect(said.length).toBe(READABLE_MAX);
    expect(said.endsWith('…')).toBe(true);
  });
  it('is empty when the tool is off or its readable throws', () => {
    expect(toolBlockReadable(TYPE, {})).toBe('');
    register({ readable: () => { throw new Error('no'); } });
    expect(toolBlockReadable(TYPE, {})).toBe('');
  });
  it('private keys come from the running tool only', () => {
    expect(privateConfigKeys(TYPE)).toEqual([]);
    register();
    expect(privateConfigKeys(TYPE)).toEqual(['state']);
    expect(publicConfig(TYPE, { word: 'a', state: { s: SECRET } })).toEqual({ word: 'a' });
  });
});

describe('search reads it', () => {
  it('the model\'s page search text and the index chunks hold the readable line, not what the block keeps', async () => {
    register();
    const content = JSON.stringify(doc({ type: 'paragraph', content: [{ type: 'text', text: 'Before.' }] }, block({ word: 'Heronsgate', state: SECRET })));
    const text = extractTextContent(content);
    expect(text).toContain('Acme app: Heronsgate');
    expect(text).not.toContain(SECRET);
    const chunks = await new ChunkingService().chunkPage('P', 'Title', content);
    const all = chunks.map((c) => c.text).join('\n');
    expect(all).toContain('Acme app: Heronsgate');
    expect(all).not.toContain(SECRET);
  });
  it('with the tool off the block adds nothing to search', async () => {
    const content = JSON.stringify(doc(block({ word: 'Heronsgate' })));
    expect(extractTextContent(content)).toBe('');
    expect(await new ChunkingService().chunkPage('P', 'T', content)).toEqual([]);
  });
});

describe('export and the AI\'s read', () => {
  it('export shows the readable line outside the comments and round-trips the whole block, kept values included', () => {
    register();
    const d = doc(block({ word: 'Heronsgate', state: { s: SECRET } }));
    const md = tiptapJsonToMarkdown(d);
    expect(outside(md)).toContain('Acme app: Heronsgate');
    expect(md).toContain(SECRET);
    const back = markdownToTiptapJson(md) as any;
    expect(back.content[0].type).toBe('toolBlock');
    expect(back.content[0].attrs.config).toEqual({ word: 'Heronsgate', state: { s: SECRET } });
    expect(back.content).toHaveLength(1);
  });
  it('the AI\'s read leaves out what the block keeps, nested blocks too', () => {
    register();
    const d = doc({ type: 'columnList', attrs: { id: 'cl' }, content: [
      { type: 'column', attrs: { id: 'c1' }, content: [block({ word: 'A', state: SECRET }, 'in')] },
      { type: 'column', attrs: { id: 'c2' }, content: [{ type: 'paragraph' }] },
    ] }, block({ word: 'B', state: SECRET }));
    const md = tiptapJsonToMarkdown(d, undefined, { withBlockIds: true, withoutPrivate: true });
    expect(md).not.toContain(SECRET);
    expect(outside(md)).toContain('Acme app: A');
    expect(outside(md)).toContain('Acme app: B');
    // The option ends with the call.
    expect(tiptapJsonToMarkdown(d)).toContain(SECRET);
  });
  it('a block whose tool is off reads and round-trips as before', () => {
    const d = doc(block({ word: 'K', state: SECRET }));
    const md = tiptapJsonToMarkdown(d, undefined, { withoutPrivate: true });
    expect(outside(md)).toContain('\\[Block from Acme\\]'); // escaped: a Markdown reader shows [Block from Acme]
    expect((markdownToTiptapJson(md) as any).content[0].attrs.config).toEqual({ word: 'K', state: SECRET });
    expect(tiptapJsonToMarkdown(d, undefined, { forReading: true }).trim()).toBe('[Block from Acme]');
  });
  it('an old export carrying the block as an atom still imports', () => {
    const md = `<!-- parallx:atom {"type":"toolBlock","attrs":{"blockType":"${TYPE}","config":{"word":"K"},"from":"Acme"}} -->`;
    expect((markdownToTiptapJson(md) as any).content[0].attrs.config).toEqual({ word: 'K' });
  });
});

describe('a rewrite keeps what the read left out', () => {
  it('keepPrivateConfig gives each kept block its private keys back, by id and type only', () => {
    register();
    const existing = [block({ word: 'a', state: SECRET }, 'x'), { ...block({ state: 'other' }, 'y'), attrs: { id: 'y', blockType: 'other.type', config: { state: 'o' } } }];
    const incoming: any[] = [block({ word: 'changed' }, 'x'), { type: 'toolBlock', attrs: { id: 'y', blockType: 'other.type', config: {} } }, block({ word: 'new' }, 'z')];
    keepPrivateConfig(incoming, existing);
    expect(incoming[0].attrs.config).toEqual({ word: 'changed', state: SECRET });
    expect(incoming[1].attrs.config).toEqual({});
    expect(incoming[2].attrs.config).toEqual({ word: 'new' });
  });
  it('a value the rewrite sets itself is not overwritten', () => {
    register();
    const incoming: any[] = [block({ state: null }, 'x')];
    keepPrivateConfig(incoming, [block({ state: SECRET }, 'x')]);
    expect(incoming[0].attrs.config).toEqual({ state: null });
  });
  it('withoutPrivateConfig copies, leaving the original whole', () => {
    register();
    const node = block({ word: 'a', state: SECRET });
    expect(withoutPrivateConfig(node).attrs.config).toEqual({ word: 'a' });
    expect(node.attrs.config).toEqual({ word: 'a', state: SECRET });
  });
});

describe('the page and block tools', () => {
  const token = () => ({ isCancellationRequested: false, onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) }) as any;
  const S1 = { sessionId: 's1' };
  function makeDb(rows: any[]) {
    return {
      isOpen: true,
      async get(sql: string, params: unknown[] = []) {
        if (/COUNT\(\*\)/.test(sql)) return { cnt: 0 };
        if (/FROM pages WHERE id = \?/.test(sql)) return rows.find((r) => r.id === params[0]);
        return undefined;
      },
      async all() { return []; },
      async run(sql: string, params: unknown[] = []) {
        if (/UPDATE pages SET content/.test(sql)) {
          const row = rows.find((r) => r.id === params.at(-1));
          if (row) { row.content = params[0]; row.revision += 1; }
          return { changes: row ? 1 : 0 };
        }
        return { changes: 0 };
      },
    } as any;
  }
  const rowsWith = () => [{ id: 'P', title: 'T', icon: null, is_archived: 0, created_at: '2026-10-04 00:00:00', updated_at: '2026-10-04 00:00:00', revision: 1,
    content: encodeCanvasContentFromDoc(doc({ type: 'paragraph', attrs: { id: 'p1' }, content: [{ type: 'text', text: 'Hi' }] }, block({ word: 'Heronsgate', state: { s: SECRET } })) as any).storedContent }];
  const stored = (row: any) => (decodeCanvasContent(row.content).doc as any).content[1].attrs.config;

  it('canvas_read_page says the line and not the kept value; a replace from that read keeps it', async () => {
    register();
    const rows = rowsWith();
    const read = await createReadPageTool(makeDb(rows)).handler({ pageId: 'P' }, token(), S1);
    expect(read.content).not.toContain(SECRET);
    expect(outside(String(read.content))).toContain('Acme app: Heronsgate');
    const body = String(read.content).slice(String(read.content).indexOf('<!-- block:'));
    markResourceSeen('s1', pageResourceKey('P'));
    const res = await createEditPageTool(makeDb(rows)).handler({ pageId: 'P', markdown: body.replace('Hi', 'Hello'), mode: 'replace' }, token(), S1);
    expect(res.isError).toBeFalsy();
    expect(stored(rows[0])).toEqual({ word: 'Heronsgate', state: { s: SECRET } });
  });
  it('canvas_read_block leaves the kept value out; canvas_edit_block from it keeps it', async () => {
    register();
    const rows = rowsWith();
    const read = await createReadBlockTool(makeDb(rows)).handler({ pageId: 'P', blockId: 'tb1' }, token(), S1);
    expect(read.content).not.toContain(SECRET);
    expect(read.content).toContain('Acme app: Heronsgate');
    const md = tiptapJsonToMarkdown(doc(block({ word: 'Kestrel' })));
    const res = await createEditBlockTool(makeDb(rows)).handler({ pageId: 'P', blockId: 'tb1', newContent: md }, token(), S1);
    expect(res.isError).toBeFalsy();
    expect(stored(rows[0])).toEqual({ word: 'Kestrel', state: { s: SECRET } });
  });
});

describe('a rewrite keeps what the read left out, nested too', () => {
  const nests: Array<[string, (b: unknown) => unknown]> = [
    ['a column', (b) => ({ type: 'columnList', attrs: { id: 'cl' }, content: [
      { type: 'column', attrs: { id: 'c1' }, content: [b] },
      { type: 'column', attrs: { id: 'c2' }, content: [{ type: 'paragraph', attrs: { id: 'q' }, content: [{ type: 'text', text: 'Side' }] }] }] })],
    ['a callout', (b) => ({ type: 'callout', attrs: { id: 'co', emoji: 'warning' }, content: [b] })],
    ['a quote', (b) => ({ type: 'blockquote', attrs: { id: 'bq' }, content: [b] })],
    ['a list', (b) => ({ type: 'bulletList', attrs: { id: 'ul' }, content: [{ type: 'listItem', attrs: { id: 'li' }, content: [{ type: 'paragraph', attrs: { id: 'lp' }, content: [{ type: 'text', text: 'Item' }] }, b] }] })],
    ['a toggle', (b) => ({ type: 'details', attrs: { id: 'dt', open: true }, content: [
      { type: 'detailsSummary', content: [{ type: 'text', text: 'More' }] },
      { type: 'detailsContent', content: [b] }] })],
  ];
  for (const [where, wrap] of nests) {
    it(`a tool block in ${where}: the AI's read leaves its kept value out, and a rewrite from it keeps the value`, () => {
      register();
      const existing = [{ type: 'paragraph', attrs: { id: 'p1' }, content: [{ type: 'text', text: 'Hi' }] }, wrap(block({ word: 'Nested', state: SECRET }, 'inner'))];
      const read = tiptapJsonToMarkdown(doc(...existing), undefined, { withBlockIds: true, withoutPrivate: true });
      expect(read).not.toContain(SECRET);
      const incoming = (markdownToTiptapJson(read.replace('Hi', 'Hello')) as any).content;
      keepPrivateConfig(incoming, existing);
      const found: any[] = [];
      const walk = (n: any) => { if (n?.type === 'toolBlock') found.push(n.attrs.config); (n?.content ?? []).forEach(walk); };
      incoming.forEach(walk);
      expect(found).toEqual([{ word: 'Nested', state: SECRET }]);
    });
  }
  it('values follow ids, not order: the AI drops, moves or copies one of several nested apps', () => {
    register();
    const col = (...blocks: unknown[]) => ({ type: 'columnList', attrs: { id: 'cl' }, content: [
      { type: 'column', attrs: { id: 'c1' }, content: blocks },
      { type: 'column', attrs: { id: 'c2' }, content: [{ type: 'paragraph', attrs: { id: 'q' }, content: [{ type: 'text', text: 'Side' }] }] }] });
    const existing = [block({ word: 'top', state: 'T' }, 'top'), col(block({ word: 'a', state: 'A' }, 'a'), block({ word: 'b', state: 'B' }, 'b'), block({ word: 'c', state: 'C' }, 'c'))];
    const read = tiptapJsonToMarkdown(doc(...existing), undefined, { withBlockIds: true, withoutPrivate: true });
    const lines = read.split('\n');
    const lineOf = (w: string) => lines.findIndex((l) => l.includes(`"word":"${w}"`));
    const states = (md: string) => {
      const incoming = (markdownToTiptapJson(md) as any).content;
      keepPrivateConfig(incoming, existing);
      const out: Record<string, unknown> = {};
      const walk = (n: any) => { if (n?.type === 'toolBlock') out[n.attrs.config.word + (out[n.attrs.config.word] !== undefined ? '+copy' : '')] = n.attrs.config.state; (n?.content ?? []).forEach(walk); };
      incoming.forEach(walk);
      return out;
    };
    // Each carrier and its line: three lines from its comment.
    const without = (w: string) => { const l = [...lines]; l.splice(lineOf(w), 3); return l.join('\n'); };
    expect(states(read)).toEqual({ top: 'T', a: 'A', b: 'B', c: 'C' });
    expect(states(without('a'))).toEqual({ top: 'T', b: 'B', c: 'C' });
    expect(states(without('top'))).toEqual({ a: 'A', b: 'B', c: 'C' });
    // b moved after c.
    const moved = [...lines]; const bLines = moved.splice(lineOf('b'), 3); moved.splice(lineOf('c'), 0, ...bLines);
    expect(states(moved.join('\n'))).toEqual({ top: 'T', a: 'A', c: 'C', b: 'B' });
    // a's lines copied after c: the copy is new and gets nothing.
    const copied = [...lines]; copied.splice(lineOf('c') + 3, 0, ...lines.slice(lineOf('a'), lineOf('a') + 3));
    expect(states(copied.join('\n'))).toEqual({ top: 'T', a: 'A', b: 'B', c: 'C', 'a+copy': undefined });
  });
  it('a block with no match by id gets nothing, even of the same type', () => {
    register();
    const incoming: any[] = [block({}, 'new1'), block({}, 'b')];
    keepPrivateConfig(incoming, [block({ state: 'A' }, 'a'), block({ state: 'B' }, 'b')]);
    expect(incoming.map((n) => n.attrs.config.state)).toEqual([undefined, 'B']);
  });
  it('the exported file carries no block ids; only the AI\'s read does', () => {
    register();
    const d = doc({ type: 'callout', attrs: { id: 'co' }, content: [block({ word: 'x' }, 'inner')] });
    expect(tiptapJsonToMarkdown(d)).not.toContain('"id":"inner"');
    expect(tiptapJsonToMarkdown(d, undefined, { withoutPrivate: true })).toContain('"id":"inner"');
  });
});

describe('the index takes in pages with tool blocks once', () => {
  it('marks the pages holding a tool block as never indexed, once', async () => {
    const { refreshPageIndexOnce } = await import('../../src/services/pageIndexRefresh');
    const { DatabaseSync } = await import('node:sqlite');
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(`CREATE TABLE pages (id TEXT, content TEXT); CREATE TABLE indexing_metadata (source_type TEXT, source_id TEXT);
      INSERT INTO pages VALUES ('P1', '{"doc":{"content":[{"type":"toolBlock"}]}}'), ('P2', '{"doc":{"content":[{"type":"paragraph"}]}}');
      INSERT INTO indexing_metadata VALUES ('page_block', 'P1'), ('page_block', 'P2'), ('file_chunk', 'P1');`);
    const db = { run: async (sql: string) => sqlite.prepare(sql).run() };
    const hashes = new Map<string, string>();
    const store = {
      getContentHash: async (t: string, id: string) => hashes.get(`${t}/${id}`) ?? null,
      upsert: async (t: string, id: string, _c: [], h: string) => { hashes.set(`${t}/${id}`, h); },
    };
    const left = () => sqlite.prepare('SELECT source_type || \'/\' || source_id AS k FROM indexing_metadata ORDER BY k').all().map((r: any) => r.k);
    expect(await refreshPageIndexOnce(db, store)).toBe(true);
    expect(left()).toEqual(['file_chunk/P1', 'page_block/P2']);
    sqlite.exec(`INSERT INTO indexing_metadata VALUES ('page_block', 'P1')`);
    expect(await refreshPageIndexOnce(db, store)).toBe(false);
    expect(left()).toEqual(['file_chunk/P1', 'page_block/P1', 'page_block/P2']);
  });
});

describe('the block tools never write an id twice', () => {
  const token = () => ({ isCancellationRequested: false, onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) }) as any;
  const S1 = { sessionId: 's1' };
  function setup() {
    const rows = [{ id: 'P', title: 'T', revision: 1, content: encodeCanvasContentFromDoc(doc(
      { type: 'paragraph', attrs: { id: 'p1' }, content: [{ type: 'text', text: 'Hi' }] },
      { type: 'callout', attrs: { id: 'co', emoji: 'warning' }, content: [block({ word: 'In', state: SECRET }, 'app')] },
    ) as any).storedContent }];
    const db = {
      isOpen: true,
      async get(sql: string, params: unknown[] = []) { return /FROM pages WHERE id = \?/.test(sql) ? rows.find((r) => r.id === params[0]) : undefined; },
      async all() { return []; },
      async run(sql: string, params: unknown[] = []) { if (/UPDATE pages SET content/.test(sql)) { rows[0].content = params[0] as string; rows[0].revision++; return { changes: 1 }; } return { changes: 0 }; },
    } as any;
    const ids = () => { const out: string[] = []; const walk = (n: any) => { if (typeof n?.attrs?.id === 'string') out.push(n.attrs.id); (n?.content ?? []).forEach(walk); }; walk(decodeCanvasContent(rows[0].content).doc); return out; };
    const apps = () => { const out: any[] = []; const walk = (n: any) => { if (n?.type === 'toolBlock') out.push({ id: n.attrs.id, state: n.attrs.config.state }); (n?.content ?? []).forEach(walk); }; walk(decodeCanvasContent(rows[0].content).doc); return out; };
    return { db, ids, apps };
  }
  it('canvas_edit_block on the tool block, the AI writing a paragraph before it: the block keeps its value, every id once', async () => {
    register();
    const { db, ids, apps } = setup();
    markResourceSeen('s1', pageResourceKey('P'));
    const read = tiptapJsonToMarkdown(doc(block({ word: 'In', state: SECRET }, 'app')), undefined, { withoutPrivate: true });
    const res = await createEditBlockTool(db).handler({ pageId: 'P', blockId: 'app', newContent: `A note first.\n\n${read}` }, token(), S1);
    expect(res.isError).toBeFalsy();
    expect(apps()).toEqual([{ id: expect.any(String), state: SECRET }]);
    expect(new Set(ids()).size).toBe(ids().length);
  });
  it('canvas_insert_block_after with a copy of a tool block from the read: a new id, nothing kept', async () => {
    register();
    const { db, ids, apps } = setup();
    markResourceSeen('s1', pageResourceKey('P'));
    const read = tiptapJsonToMarkdown(doc(block({ word: 'In', state: SECRET }, 'app')), undefined, { withoutPrivate: true });
    const res = await createInsertBlockAfterTool(db).handler({ pageId: 'P', anchorBlockId: 'p1', content: read }, token(), S1);
    expect(res.isError).toBeFalsy();
    const found = apps();
    expect(found).toHaveLength(2);
    expect(found.find((a) => a.id === 'app')?.state).toBe(SECRET);
    expect(found.find((a) => a.id !== 'app')?.state).toBeUndefined();
    expect(new Set(ids()).size).toBe(ids().length);
    // The tool reports the id it wrote.
    expect(String(res.content)).toContain(found.find((a) => a.id !== 'app')!.id);
  });
});

describe('a Mini-App\'s readable', () => {
  it('names the app and its title, and gives its shown words without code', () => {
    const src = 'title: Wrenmouth Tide Table\n<h2>Tides at Sandpiper pier</h2>\n<!-- hidden note -->\n<p>Bring the brass&nbsp;lantern &amp; a map.</p>\n<input placeholder="Your name">\n<style>.x{color:red}</style>\n<script>const note = "MARMOSET";</script>';
    expect(miniAppReadable(src)).toBe('Mini-App: Wrenmouth Tide Table. Tides at Sandpiper pier Bring the brass lantern & a map. Your name');
  });
  it('an app with no title or no words still says what it is', () => {
    expect(miniAppReadable('<div></div>')).toBe('Mini-App.');
    expect(miniAppReadable('title: Counter\n<script>1</script>')).toBe('Mini-App: Counter.');
  });
});

describe('the open page given to chat (Edit mode rewrites from it)', () => {
  it('leaves out what the page\'s tool blocks keep for themselves', async () => {
    register();
    const { ChatDataService } = await import('../../src/built-in/chat/data/chatDataService');
    const content = encodeCanvasContentFromDoc(doc(block({ word: 'Heronsgate', state: { s: SECRET } })) as any).storedContent;
    const inert = (): any => new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? undefined : inert()), apply: () => inert() });
    const named: Record<string, unknown> = {
      editorService: { activeEditor: { id: 'parallx.canvas:canvas:P' } },
      databaseService: { isOpen: true, get: async () => ({ id: 'P', title: 'T', content }) },
      memoryService: undefined,
    };
    const service = new ChatDataService(new Proxy(named, { get: (t, k: string) => (k in t ? t[k] : inert()) }) as any);
    const page = await service.getCurrentPageContent();
    expect(page?.textContent).toContain('Acme app: Heronsgate');
    expect(page?.textContent).not.toContain(SECRET);
  });
});
