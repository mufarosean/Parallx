// studyOldSubject.ts — a subject as Study made it before subjects moved into
// its own record: a canvas page named for it with Units, Questions and a Work
// Log under it, and a row of st_subjects naming them. Study no longer makes
// one (New Subject writes the record, 62-new-subject.js), but the import
// (21-record-import.js) still carries the ones an older build left, and the
// old plan code (29-plan-carry.js) still follows a plan under such a page
// until the record has taken it over; their tests build one here, through
// the same door, in the shape the old New Subject sheet gave it.

import type { Study } from './studyDoor';

/** The names of the bundle this fixture needs: spread into the harness's list. */
export const OLD_SUBJECT_NAMES = ['stSubjectColumns', 'stSubjectsLoad'] as const;

export interface OldSubject { id: number; name: string; pageId: string; unitsDb: string; questionsDb: string; logDb: string; bankId: number }

/** The subject made the old way: its page and databases in the door, its bank and its row in Study's file. */
export async function makeOldSubject(h: { S: Study; door: any; sql: any }, { name }: { name: string }): Promise<OldSubject> {
  const page = await h.door.createPage({ title: name });
  const units = await h.door.create({ title: 'Units', parentPageId: page.id, columns: h.S.stSubjectColumns('').units });
  const specs = h.S.stSubjectColumns(units.id);
  const questions = await h.door.create({ title: 'Questions', parentPageId: page.id, columns: specs.questions });
  const log = await h.door.create({ title: 'Work Log', parentPageId: page.id, columns: specs.log });
  const now = Date.now();
  const bankId = Number(h.sql.prepare("INSERT INTO st_banks (name, kind, provider_id, count, imported_at) VALUES (?, 'subject', '', 0, ?)").run(name, now).lastInsertRowid);
  const id = Number(h.sql.prepare('INSERT INTO st_subjects (name, page_id, units_db, questions_db, log_db, bank_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(name, page.id, units.id, questions.id, log.id, bankId, now).lastInsertRowid);
  h.sql.prepare('UPDATE st_banks SET provider_id = ? WHERE id = ?').run(`subject:${id}`, bankId);
  if (typeof h.S.stSubjectsLoad === 'function') await h.S.stSubjectsLoad();
  return { id, name, pageId: page.id, unitsDb: units.id, questionsDb: questions.id, logDb: log.id, bankId };
}
