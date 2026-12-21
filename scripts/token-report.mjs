// token-report.mjs: where a Claude Code session's tokens went, and what leaked.
//
//   node scripts/token-report.mjs             the newest session of this checkout
//   node scripts/token-report.mjs <file>      one transcript (.jsonl)
//
// Reads the session's own transcript (kept by Claude Code under ~/.claude/projects) and the
// checks' ledger (scripts/check-lib.mjs). A leak is tool output the model had to read that a
// script should have kept to itself: one command printing more than LEAK characters, the
// same command run again and again, the whole unit suite run more than once, a check over
// its print budget. Run at the end of a piece; a leak is fixed where it printed, and named.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PRINT_BUDGET, readRuns } from './check-lib.mjs';

/** One command's output over this many characters (about 2,000 tokens) is a leak. */
export const LEAK = 8000;
const root = path.resolve(import.meta.dirname, '..');
const kb = (n) => `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} KB`;
const num = (n) => Math.round(n).toLocaleString('en-US');

export function newestTranscript(dir = root) {
  const projects = path.join(os.homedir(), '.claude', 'projects');
  const slug = dir.replace(/[^a-zA-Z0-9]/g, '-');
  let files = [];
  try {
    for (const d of fs.readdirSync(projects)) {
      if (d.toLowerCase() !== slug.toLowerCase()) continue;
      for (const f of fs.readdirSync(path.join(projects, d))) if (f.endsWith('.jsonl')) files.push(path.join(projects, d, f));
    }
  } catch { /* no transcripts on this machine */ }
  return files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] ?? null;
}

/** What a transcript's text says was spent, and on what. */
export function measure(text) {
  const rows = text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const usage = new Map(); // one per model reply; a reply is written in several rows with the same usage
  const calls = new Map(); // tool call id -> what was asked
  const results = [];
  for (const r of rows) {
    const content = Array.isArray(r.message?.content) ? r.message.content : [];
    if (r.type === 'assistant') {
      if (r.message?.id && r.message.usage) usage.set(r.message.id, r.message.usage);
      for (const c of content) if (c.type === 'tool_use') calls.set(c.id, { tool: c.name, ask: String(c.input?.command ?? c.input?.file_path ?? c.input?.pattern ?? c.input?.query ?? c.input?.description ?? '').replace(/\s+/g, ' ') });
    } else if (r.type === 'user') {
      for (const c of content) {
        if (c.type !== 'tool_result') continue;
        const size = typeof c.content === 'string' ? c.content.length : (c.content ?? []).reduce((n, b) => n + (b.text?.length ?? 0), 0);
        results.push({ ...(calls.get(c.tool_use_id) ?? { tool: '?', ask: '' }), size });
      }
    }
  }
  const sum = (k) => [...usage.values()].reduce((n, u) => n + (u[k] ?? 0), 0);
  const tokens = { replies: usage.size, input: sum('input_tokens'), cacheWrite: sum('cache_creation_input_tokens'), cacheRead: sum('cache_read_input_tokens'), output: sum('output_tokens') };
  const byTool = {};
  for (const r of results) byTool[r.tool] = (byTool[r.tool] ?? 0) + r.size;
  const shell = results.filter((r) => r.tool === 'Bash');
  // Reading a file on purpose is not a leak; a program that ran and poured its output out is.
  // (What follows a heredoc is text being written to a file, not a command.)
  const AT = '(^|[;&|(]\\s*)(xvfb-run -a\\s+)?';
  const typed = (r) => r.ask.split('<<')[0];
  const ran = (r) => new RegExp(`${AT}(node|npm|npx|vitest|tsc|playwright|python3?|electron)\\s`).test(typed(r));
  const leaks = shell.filter((r) => r.size > LEAK && ran(r)).sort((a, b) => b.size - a.size);
  const seen = {};
  for (const r of shell) { const k = r.ask.slice(0, 120); (seen[k] ??= { ask: k, times: 0, size: 0 }); seen[k].times++; seen[k].size += r.size; }
  const repeats = Object.values(seen).filter((s) => s.times >= 3 && s.size > LEAK).sort((a, b) => b.size - a.size);
  const suite = shell.filter((r) => new RegExp(`${AT}(npm run (check:all|test:unit)|node scripts/check\\.mjs --all|(npx vitest|node \\S*vitest\\.mjs) run(?! .*(tests/unit/|-t )))`).test(typed(r))).length;
  return { tokens, results, total: results.reduce((n, r) => n + r.size, 0), byTool, leaks, repeats, suite, largest: [...results].sort((a, b) => b.size - a.size).slice(0, 6) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const file = process.argv[2] ?? newestTranscript();
  if (!file || !fs.existsSync(file)) { console.log('No Claude Code transcript found for this checkout; pass its .jsonl path.'); process.exit(0); }
  const m = measure(fs.readFileSync(file, 'utf8'));
  const t = m.tokens;
  console.log(`Session ${path.basename(file, '.jsonl').slice(0, 8)}: ${t.replies} model replies`);
  console.log(`Tokens  new input ${num(t.input + t.cacheWrite)}, read again from cache ${num(t.cacheRead)}, written ${num(t.output)}`);
  console.log(`Tool output the model read: ${kb(m.total)} in ${m.results.length} results (about ${num(m.total / 4)} tokens, then carried in every later reply)`);
  console.log(`By tool ${Object.entries(m.byTool).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${kb(v)}`).join(', ')}`);
  console.log('Largest');
  for (const r of m.largest) console.log(`  ${kb(r.size).padStart(8)}  ${r.tool}  ${r.ask.slice(0, 110)}`);
  const over = readRuns(root).filter((r) => r.whole && r.printed > PRINT_BUDGET && Date.now() - Date.parse(r.at) < 24 * 3_600_000);
  const found = [];
  for (const r of m.leaks.slice(0, 8)) found.push(`a command printed ${kb(r.size)}: ${r.ask.slice(0, 110)}`);
  for (const r of m.repeats.slice(0, 4)) found.push(`run ${r.times} times for ${kb(r.size)} in all: ${r.ask.slice(0, 100)}`);
  if (m.suite > 2) found.push(`the whole unit suite was run ${m.suite} times; once for a piece is the rule`);
  for (const r of over.slice(-3)) found.push(`${r.what} printed ${r.printed} characters, over its budget of ${PRINT_BUDGET}`);
  console.log(found.length ? `LEAKS   ${found.length}${m.leaks.length > 8 ? ` shown of ${m.leaks.length + m.repeats.length}` : ''}\n${found.map((f) => `  ${f}`).join('\n')}` : 'Leaks   none');
}
