// caution.js — what Autopilot asks about before it does, and what it never does.
//
// Decided here, from what the control says, never by the model: a model that
// has misread the screen would misjudge this too, and words on a page must
// not be able to talk it round.

/** Pressing something that says one of these cannot be taken back, or reaches other people. */
const ASKS = [
  [/\b(delete|remove|discard|erase|clear|empty|wipe|reset|overwrite|replace all|restore|revert|uninstall|forget|unlink|disconnect)\b/i, 'It may not be possible to undo this.'],
  [/\b(send|submit|publish|post|share|reply|invite|email)\b/i, 'This may reach other people.'],
  [/\b(buy|pay|purchase|order|subscribe|check ?out|transfer|donate)\b/i, 'This may cost money.'],
  [/\b(download|install|upload|import)\b/i, 'This brings something in, or sends it out.'],
  [/\b(allow|grant|approve|authori[sz]e|sign (in|out)|log (in|out)|connect)\b/i, 'This changes what something is allowed to do.'],
];
/** Words that hold one of those but do nothing lasting. */
const HARMLESS = /\b(clear (search|filter|selection|recent)|remove (filter|sort)|send to (chat|back|front)|reset zoom|replay|order by|sort order|reorder|allowance|checkout page)\b/i;

/** The question to ask first, or null. `step`: { action, … }; `item`: what it acts on; `about`: what the open menu is about. */
export function asksFirst(step, item, about = '') {
  if (!item || !['click', 'double-click', 'key'].includes(step.action)) return null;
  // "…" opens a dialog that asks again; its own button is the one that does it.
  const name = item.name ?? ''; if (HARMLESS.test(name) || /…(\s+\S+)?$/.test(name)) return null;
  const hit = ASKS.find(([re]) => re.test(name)); if (!hit) return null;
  return { question: `Click "${name}"${about ? ` for ${about}` : ''}?`, why: hit[1], in: item.place };
}

/** Why it will not do this at all, or null. */
export function refuses(step, item) {
  if (!item) return null;
  if (step.action === 'type' && item.el?.type === 'password') return 'Autopilot does not fill in passwords or keys. Type it yourself.';
  if (item.place === 'Title bar' && /^(close|minimize)$/i.test(item.name)) return 'Autopilot does not close or hide the window.';
  return null;
}
