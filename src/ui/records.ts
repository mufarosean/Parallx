// records.ts — the kit's two parts of a table of records (api.ui.createRecord,
// api.ui.createSortHeadings; their own file because kit.ts is at its size
// budget). A record is one line or card that opens when chosen: a button whose
// content is the caller's own cells. The headings are a table's column names,
// each of which sorts: a press sorts by it, a second turns it round, an arrow
// marks the one in use and a screen reader hears which way it runs.

import { createBlock, declareControl, runKitCommand, type IKitControlDeclaration } from './kit.js';
import './records.css';

export interface IKitRecordOptions extends IKitControlDeclaration {
  /** What it is, for its name in the scene and its tooltip when `title` is given. */
  readonly label: string;
  readonly title?: string;
  readonly className?: string;
  readonly command?: string;
  readonly args?: readonly unknown[];
  /** Runs instead of `command`. */
  readonly onOpen?: () => void;
}

/** A record that opens. Rows of a long list leave `id` out: the list is the scene's entry, not each row. */
export function createRecord(container: HTMLElement | null | undefined, options: IKitRecordOptions): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `px-record${options.className ? ` ${options.className}` : ''}`;
  if (options.title) btn.title = options.title;
  btn.addEventListener('click', () => { if (options.onOpen) options.onOpen(); else if (options.command) runKitCommand(options.command, ...(options.args ?? [])); });
  container?.appendChild(btn);
  if (options.id) declareControl(btn, { id: options.id, label: options.label, hint: options.hint, when: options.when, command: options.command });
  return btn;
}

export interface IKitSort { readonly by: string; readonly way: 'asc' | 'desc' }

export interface IKitSortHeadingsOptions {
  /** The headings' id in the scene; each heading is `<id>.<column id>`. */
  readonly id: string;
  /** `first`: the way round it starts. `says`: how a rising and a falling sort are spoken ("oldest first", "newest first"). `end`: the column is set to the right. */
  readonly columns: readonly { readonly id: string; readonly label: string; readonly first?: 'asc' | 'desc'; readonly says?: readonly [string, string]; readonly end?: boolean }[];
  readonly value: IKitSort;
  readonly className?: string;
  readonly onChange: (sort: IKitSort) => void;
}

export interface IKitSortHeadings { readonly element: HTMLElement; value: IKitSort; dispose(): void }

export function createSortHeadings(container: HTMLElement | null | undefined, options: IKitSortHeadingsOptions): IKitSortHeadings {
  const element = createBlock(container, 'div', { className: `px-sort-headings${options.className ? ` ${options.className}` : ''}`, attrs: { role: 'group', 'aria-label': 'Sort by' } });
  let sort = options.value;
  const cells = options.columns.map((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `px-sort-heading${c.end ? ' px-sort-heading--end' : ''}`;
    btn.textContent = c.label;
    btn.addEventListener('click', () => {
      sort = sort.by === c.id ? { by: c.id, way: sort.way === 'asc' ? 'desc' : 'asc' } : { by: c.id, way: c.first ?? 'asc' };
      draw();
      options.onChange(sort);
    });
    element.appendChild(btn);
    const reg = declareControl(btn, { id: `${options.id}.${c.id}`, label: `Sort by ${c.label}`, state: () => ({ kind: 'pressed', value: sort.by === c.id }) });
    return { c, btn, reg };
  });
  function draw(): void {
    for (const { c, btn } of cells) {
      const on = sort.by === c.id;
      const says = c.says ?? ['A to Z', 'Z to A'];
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? `${c.label}, ${says[sort.way === 'asc' ? 0 : 1]}` : `Sort by ${c.label}`);
      if (on) btn.dataset.way = sort.way; else delete btn.dataset.way;
    }
  }
  draw();
  return {
    element,
    get value() { return sort; },
    set value(v: IKitSort) { sort = v; draw(); },
    dispose() { for (const { reg } of cells) reg.dispose(); element.remove(); },
  };
}
