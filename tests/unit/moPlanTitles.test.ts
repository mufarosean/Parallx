// Migration 034: a plan's name without the file's ending, for every ending the library imports, once.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ext = path.resolve(__dirname, '../../ext/media-organizer');

describe('plan titles (migration 034)', () => {
  const titled = (titles: string[]): string[] => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE mo_plans (id INTEGER PRIMARY KEY, title TEXT)');
    for (const t of titles) db.prepare('INSERT INTO mo_plans (title) VALUES (?)').run(t);
    db.exec(readFileSync(path.join(ext, 'db/migrations/media-organizer_034_plan_titles.sql'), 'utf8'));
    return db.prepare('SELECT title FROM mo_plans ORDER BY id').all().map((r: { title: string }) => r.title);
  };

  it('drops the ending of every kind of picture the library takes', () => {
    const main = readFileSync(path.join(ext, 'main.js'), 'utf8');
    const at = main.indexOf('const IMAGE_EXTENSIONS');
    const endings = [...main.slice(at, main.indexOf(']);', at)).matchAll(/'(\.\w+)'/g)].map((m) => m[1]);
    expect(endings.length).toBeGreaterThan(25);
    expect(titled(endings.map((e) => `Evening sea${e}`)).filter((t) => t !== 'Evening sea')).toEqual([]);
  });

  it('once, whatever the capitals; a name of his own stays', () => {
    expect(titled(['DSC1.ORF', 'a sea.jpeg.jpg', 'Evening', 'Study no. 4', 'b.jpg', '.jpeg'])).toEqual(['DSC1', 'a sea.jpeg', 'Evening', 'Study no. 4', 'b', '.jpeg']);
  });
});
