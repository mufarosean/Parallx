// valueTables.ts — the numbers of a table on the page, for a formula's values
//
// `C = the table Paid` means the table under the heading "Paid", or the one
// whose top-left cell says it. Its header row and the labels down its side are
// not numbers of it.

import type { Node as PMNode } from '@tiptap/pm/model';
import type { Cell } from './mathCompute.js';
import { readNumber, type FindTable } from './mathValues.js';

const plain = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();

interface Found { readonly node: PMNode; readonly heading: string; readonly corner: string }

/** The page's tables, each with the nearest heading above it. */
function tablesOf(doc: PMNode): Found[] {
  const out: Found[] = []; let heading = '';
  doc.descendants((node) => {
    if (node.type.name === 'heading' || node.type.name === 'toggleHeadingText') heading = node.textContent;
    if (node.type.name !== 'table') return true;
    out.push({ node, heading, corner: node.firstChild?.firstChild?.textContent ?? '' });
    return false;
  });
  return out;
}

/** The numbers of a table, or why they cannot be told. */
export function tableNumbers(table: PMNode): Cell[][] | null {
  const rows: Array<Array<{ text: string; header: boolean }>> = [];
  let joined = false;
  table.forEach((row) => {
    const cells: Array<{ text: string; header: boolean }> = [];
    row.forEach((cell) => {
      if ((cell.attrs.colspan ?? 1) > 1 || (cell.attrs.rowspan ?? 1) > 1) joined = true;
      cells.push({ text: cell.textContent.trim(), header: cell.type.name === 'tableHeader' });
    });
    rows.push(cells);
  });
  if (joined || !rows.length) return null;
  const isText = (c: { text: string } | undefined): boolean => !!c?.text && !readNumber(c.text);
  const wide = rows[0].length;
  const headRow = rows.length > 1 && (rows[0].every((c) => c.header) || rows[0].slice(wide > 1 ? 1 : 0).some(isText));
  const body = headRow ? rows.slice(1) : rows;
  const side = body.map((r) => r[0]);
  // Years or 1, 2, 3 down the side, under a header, are labels too, though they are numbers.
  const counts = side.map((c) => readNumber(c?.text ?? '')?.value ?? NaN);
  const inOrder = headRow && counts.length > 1 && counts.every((n, i) => Number.isInteger(n) && (i === 0 || n === counts[i - 1] + 1));
  const sideLabels = wide > 1 && (side.every((c) => c?.header) || side.some(isText) || inOrder);
  return body.map((r) => (sideLabels ? r.slice(1) : r).map((c) => (c.text ? readNumber(c.text)?.value ?? c.text : null)));
}

/** Finds a table of this page by name. */
export function tableFinder(doc: PMNode): FindTable {
  let all: Found[] | null = null;
  return (name) => {
    all ??= tablesOf(doc);
    const want = plain(name);
    const byCorner = all.filter((t) => plain(t.corner) === want);
    const under = all.filter((t) => plain(t.heading) === want);
    const hits = under.length === 1 ? under : byCorner.length ? byCorner : under;
    if (!hits.length) return { problem: `There is no table called ${name} on this page` };
    if (hits.length > 1) return { problem: `${hits.length} tables on this page are called ${name}` };
    const rows = tableNumbers(hits[0].node);
    return rows ? { rows, name } : { problem: `The table ${name} has joined cells, so its rows and columns cannot be counted` };
  };
}
