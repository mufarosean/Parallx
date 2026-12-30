// @vitest-environment jsdom
//
// budgetLedgerIntegrity.test.ts — the parts of the Budget ledger that let a
// checking or savings month balance (start balance email + the month's rows =
// end balance email), beyond what the acceptance probe holds:
//   • one transfer seen from both ends (a "sent" email from checking, a
//     "received" email to savings) is one transfer, not two;
//   • Review says what is missing when a row needs an account;
//   • the editor keeps a transfer's account when its type is changed, and each
//     account field's spoken name is the label it shows.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error JS module with no types
import { __testables } from '../../ext/budget/main.js';
// @ts-expect-error JS module with no types
import { findImportDuplicate } from '../../ext/budget/ledger-import.js';
import { createDropdownHandle } from '../../src/ui/dropdown.js';
import { createBlock } from '../../src/ui/block.js';

type Row = Record<string, unknown>;
const { reviewReason, openTxEditor, __setApi, __setDbBridge } = __testables as {
  reviewReason(r: Row): { tag: string; why: string };
  openTxEditor(api: unknown, opts: { id?: string }): Promise<void>;
  __setApi(api: unknown): void;
  __setDbBridge(bridge: unknown): void;
};

// Node's own SQLite, loaded at run time (the jsdom environment cannot bundle it).
type Sqlite = { exec(sql: string): void; prepare(sql: string): { get(...p: never[]): unknown; all(...p: never[]): unknown[] } };
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (file: string) => Sqlite };
const MIGRATIONS = path.resolve(__dirname, '../../ext/budget/db/migrations');
function ledger(): Sqlite {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) db.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'));
  db.exec("INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('chk','1111','checking','Checking'), ('sav','2222','savings','Savings'), ('oth','3333','savings','Other Savings')");
  return db;
}
const plain = (p: unknown[]) => p.map((v) => (v === undefined ? null : v)) as never[];

describe('one transfer seen from both ends', () => {
  const db = ledger();
  db.exec(`INSERT INTO transactions (id, gmail_message_id, merchant, amount_cents, transaction_date, account_id, counter_account_id, tx_type, status)
           VALUES ('sent', NULL, 'Savings', 50000, '2026-03-16', 'chk', 'sav', 'transfer', 'confirmed')`);
  const q = {
    get: async (sql: string, p: unknown[] = []) => db.prepare(sql).get(...plain(p)),
    all: async (sql: string, p: unknown[] = []) => db.prepare(sql).all(...plain(p)),
  };

  it('the "received" email (only the savings end, money in, payee Checking) is the same transfer', async () => {
    expect(await findImportDuplicate(q, -50000, 'Checking', '2026-03-17', 'sav', { counterId: null })).toEqual({ id: 'sent' });
  });

  it('a transfer of the same size between other accounts, or three days later, is not', async () => {
    expect(await findImportDuplicate(q, 50000, 'Savings', '2026-03-16', 'oth', { counterId: null })).toBeNull();
    expect(await findImportDuplicate(q, -50000, 'Checking', '2026-03-19', 'sav', { counterId: null })).toBeNull();
  });
});

describe('Review says what is missing', () => {
  it('a transfer that only names where the money went asks where it came from', () => {
    expect(reviewReason({ notes: '[transfer: account it came from not named]' }).tag).toBe('Transfer from where?');
  });
  it('a row with no account asks which', () => {
    expect(reviewReason({ notes: '[account: not named in the email]' }).tag).toBe('Which account?');
  });
});

describe('the editor and a transfer\'s accounts', () => {
  const runs: { sql: string; params: unknown[] }[] = [];
  const declared: { control: Element; label: string }[] = [];
  const row: Row = {
    id: 't1', gmail_message_id: 'm1', merchant: 'Checking', amount_cents: -250000, transaction_date: '2026-03-17',
    account_id: 'chk', counter_account_id: null, tx_type: 'transfer', status: 'review', category_id: null,
    notes: '[transfer: account it came from not named]', tx_type_source: 'ai',
  };
  const api = {
    ui: {
      createDropdown: createDropdownHandle,
      createSurface: () => {},
      createBlock,
      createButton: (_parent: unknown, o: { label: string; onClick?: () => void }) => {
        const b = document.createElement('button'); const s = document.createElement('span'); s.textContent = o.label; b.appendChild(s);
        if (o.onClick) b.addEventListener('click', o.onClick);
        return b;
      },
      createIconButton: (parent: HTMLElement) => { const b = document.createElement('button'); parent.appendChild(b); return b; },
      sceneSlug: (s: string) => s.toLowerCase().replace(/\s+/g, '-'),
      // As the kit does: a select's name goes on its button.
      declareControl: (control: HTMLElement, spec: { label: string }) => {
        declared.push({ control, label: spec.label });
        control.querySelector('.ui-dropdown__button')?.setAttribute('aria-label', spec.label);
      },
    },
    window: { showErrorMessage: async () => undefined },
  };

  beforeEach(() => {
    runs.length = 0; declared.length = 0;
    __setApi(api);
    __setDbBridge({
      run: async (sql: string, params: unknown[] = []) => { runs.push({ sql, params }); return {}; },
      get: async (sql: string) => ({ row: /FROM transactions WHERE id=/.test(sql) ? { ...row } : undefined }),
      all: async (sql: string) => ({ rows: /FROM accounts/.test(sql) ? [{ id: 'chk', last_four: '1111', kind: 'checking', display_name: 'Checking' }, { id: 'sav', last_four: '2222', kind: 'savings', display_name: 'Savings' }] : [] }),
    });
  });
  afterEach(() => { document.body.innerHTML = ''; __setDbBridge(null); });

  const fields = () => [...document.querySelectorAll<HTMLElement>('.budget-drawer .budget-field')].filter((f) => f.style.display !== 'none');
  const fieldNamed = (label: string) => fields().find((f) => f.querySelector('.budget-field-label')?.textContent === label);
  async function pick(label: string, option: string) {
    (fieldNamed(label)!.querySelector('.ui-dropdown__button') as HTMLButtonElement).click();
    const item = [...document.querySelectorAll<HTMLElement>('.ui-dropdown__list .ui-dropdown__item')].find((i) => i.textContent?.trim() === option)!;
    item.click();
    await new Promise((r) => setTimeout(r, 0));
  }

  it('a transfer stored as money in, retyped as Income and saved, keeps its account', async () => {
    await openTxEditor(api, { id: 't1' });
    expect(fieldNamed('To account')).toBeTruthy();
    await pick('Type', 'Income');
    const save = [...document.querySelectorAll<HTMLButtonElement>('.budget-drawer-foot button')].find((b) => b.textContent?.trim() === 'Save')!;
    save.click();
    await new Promise((r) => setTimeout(r, 20));
    const upd = runs.find((r) => /^UPDATE transactions SET/.test(r.sql.trim()))!;
    const cols = /SET (.*) WHERE/.exec(upd.sql.replace(/\s+/g, ' '))![1].split(', ').map((c) => c.split('=')[0]);
    const at = (c: string) => upd.params[cols.indexOf(c)];
    expect(at('tx_type')).toBe('deposit');
    expect(at('account_id')).toBe('chk');
  });

  it('every account field shown is named, to a screen reader, by the label it shows', async () => {
    await openTxEditor(api, { id: 't1' });
    for (const label of ['From account', 'To account']) {
      const button = fieldNamed(label)?.querySelector('.ui-dropdown__button');
      expect(button?.getAttribute('aria-label'), label).toBe(label);
    }
    await pick('Type', 'Expense');
    expect(fieldNamed('Account')?.querySelector('.ui-dropdown__button')?.getAttribute('aria-label')).toBe('Account');
  });
});
