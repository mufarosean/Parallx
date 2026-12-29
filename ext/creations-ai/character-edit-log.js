// character-edit-log.js — Creations' character tools: what the chat changed on a card, and the way back
//
// Every edit the chat makes keeps what each field said before on the card
// itself (`studio.chatEdits`, the last ten), so the Studio's Undo, or the
// chat's, puts it back. Split out of character-tool-core.js, which re-exports
// what other files import.

import { characterFromSheet } from './studio-core.js';
import { STUDIO_FIELDS, STUDIO_KEYS, sheetFromCharacter, stripDashes } from './studio-sheet.js';

const LABEL = new Map(STUDIO_FIELDS.map((f) => [f.key, f.label]));
export const label = (k) => LABEL.get(k) || k;

export const andList = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export const sameText = (a, b) => String(a || '').trim() === String(b || '').trim();
export const connectionsOf = (data) => (Array.isArray(data?.studio?.connections) ? data.studio.connections : [])
  .filter((c) => c && c.fileName).map((c) => ({ fileName: String(c.fileName), name: String(c.name || ''), how: String(c.how || '') }));

/** Chat edits a card remembers, newest last. */
export const CHAT_EDITS_KEPT = 10;

/** The card with an edit applied and what it replaced remembered, so it can be undone. */
export function applyEdit(data, plan, { request = '', at = 0 } = {}) {
  const fields = {};
  for (const c of plan.changed) fields[c.key] = { before: plan.before[c.key] || '', after: plan.sheet[c.key] || '' };
  const record = { at, by: 'chat', request: stripDashes(String(request || '')).trim().slice(0, 300), fields };
  if (plan.connectionsChanged) record.connections = { before: plan.wasConnections, after: plan.connections };
  const studio = { ...(data.studio || {}) };
  if (plan.connectionsChanged) studio.connections = plan.connections;
  const edits = Array.isArray(studio.chatEdits) ? studio.chatEdits : [];
  studio.chatEdits = [...edits, record].slice(-CHAT_EDITS_KEPT);
  return characterFromSheet(plan.sheet, data, studio);
}

/**
 * The last chat edit taken back: each field the chat changed that still says
 * what the chat wrote gets its old text again; a field changed since, or
 * locked, is kept and named. `null` when the card has no chat edit.
 * `{ data, restored: [keys], kept: [keys], entry }`.
 */
export function undoLastChatEdit(data) {
  const edits = Array.isArray(data?.studio?.chatEdits) ? data.studio.chatEdits : [];
  if (!edits.length) return null;
  const entry = edits[edits.length - 1];
  const now = sheetFromCharacter(data);
  const locks = new Set(Array.isArray(data.studio?.locks) ? data.studio.locks : []);
  const next = { ...now };
  const restored = [];
  const kept = [];
  for (const [k, v] of Object.entries(entry.fields || {})) {
    if (!STUDIO_KEYS.includes(k) || !v) continue;
    if (sameText(now[k], v.after) && !locks.has(k)) { next[k] = v.before || ''; restored.push(k); } else kept.push(k);
  }
  const studio = { ...data.studio, chatEdits: edits.slice(0, -1) };
  if (entry.connections) {
    if (JSON.stringify(connectionsOf(data)) === JSON.stringify(entry.connections.after)) { studio.connections = entry.connections.before; restored.push('connections'); } else kept.push('connections');
  }
  return { data: characterFromSheet(next, data, studio), restored, kept, entry };
}

/**
 * What the Studio offers to undo when it opens a card: the last chat edit,
 * unless the user kept it, with the fields that still say what the chat
 * wrote. `null` when there is nothing to offer.
 */
export function pendingChatEdit(data) {
  const edits = Array.isArray(data?.studio?.chatEdits) ? data.studio.chatEdits : [];
  const entry = edits[edits.length - 1];
  if (!entry || entry.kept) return null;
  const now = sheetFromCharacter(data);
  const keys = Object.entries(entry.fields || {}).filter(([k, v]) => STUDIO_KEYS.includes(k) && v && sameText(now[k], v.after)).map(([k]) => k);
  const connections = !!entry.connections && JSON.stringify(connectionsOf(data)) === JSON.stringify(entry.connections.after);
  return keys.length || connections ? { entry, keys, connections } : null;
}

/** The fields an edit or undo touched, by their Studio labels: "Appearance, Voice and connections". */
export function fieldListText(keys) {
  return andList(keys.map((k) => (k === 'connections' ? 'connections' : label(k))));
}

/** The text the model gets back from an undo. */
export function undoResultText({ name, link, result }) {
  if (!result) return `${name} has no change from the chat to undo. ${link}`;
  const lines = [];
  if (result.restored.length) lines.push(`Undid the chat's last change to ${name}: ${fieldListText(result.restored)} ${result.restored.length === 1 ? 'is' : 'are'} back as before. ${link}`);
  else lines.push(`Nothing was put back on ${name}. ${link}`);
  if (result.kept.length) lines.push(`Kept as they are now (changed since, or locked in the Studio): ${fieldListText(result.kept)}.`);
  if (result.entry && result.entry.request) lines.push(`That change was: ${result.entry.request}`);
  return lines.join('\n');
}
