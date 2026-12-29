// chatEdit.js — the chat tool that changes the cards
//
// flashcards.edit creates, updates, deletes, merges and restores cards. What
// a call may do is worked out first (toolArgs.js reads it, cardEdits.js plans
// it) and refused whole when it cannot be read or would lose something it
// does not name; then a copy of every card it touches is kept (cardCopies.js),
// so restore brings it back; then it is written, read back, and the answer
// says what is different. `deps` is main.js's data layer.

import { FC_CLEARABLE, FC_FLAG_WORDS, FC_RECALL_WORDS, absent, namesCards, readChange, readEditCall, readSet } from './toolArgs.js';
import { cardDiff, clipText, fieldWords, idList, planCreate, planUpdate, plural, tagsOf, textNotCarried } from './cardEdits.js';
import { WHERE_SCHEMA, deckByName, selectFrom } from './chatQuery.js';

/** A selector matching more cards than this needs the count said in the call. */
const FEW = 5;
const MOST_SELECTED = 500;
const MOST_CREATED = 500;
const MOST_CHANGES = 200;
const SHOWN = 15;

const more = (n) => (n > SHOWN ? `\n  … and ${n - SHOWN} more` : '');
const listing = (cards) => cards.slice(0, SHOWN).map((c) => `  #${c.id} ${clipText(c.front, 80)}`).join('\n') + more(cards.length);

const strings = { type: 'array', items: { type: 'string' } };
const SET_SCHEMA = {
  type: 'object',
  description: 'update: the fields to change on every selected card. Omitted fields, null and "" stay as they are.',
  properties: {
    front: { type: 'string', description: 'Single card only.' },
    back: { type: 'string', description: 'Single card only.' },
    notes: { type: 'string' },
    addTags: { ...strings, description: 'Tags to add; the others stay.' },
    removeTags: { ...strings, description: 'Tags to take off.' },
    tags: { ...strings, description: 'The whole list of tags. Refused when it would drop any, unless replaceTags is true.' },
    replaceTags: { type: 'boolean', description: 'Only when the user wants the tags not in tags gone.' },
    deckName: { type: 'string', description: 'Moves the cards; the deck is created if missing.' },
    suspended: { type: 'boolean' },
    flag: { type: 'string', enum: FC_FLAG_WORDS },
    importance: { type: 'number', description: '0 to 100; 0 is not scored' },
    importanceReason: { type: 'string' },
    recallMode: { type: 'string', enum: FC_RECALL_WORDS, description: 'recognition (flip and self-grade) or a production mode: conceptual, list, formula (typed answer graded against the rubric)' },
    rubric: { ...strings, description: 'One point per item, all of them; append " (optional)" for supporting detail.' },
    clear: { type: 'array', items: { type: 'string', enum: FC_CLEARABLE }, description: 'Fields to empty.' },
    shorten: { type: 'boolean', description: 'Only when the user wants a long text made much shorter.' },
  },
};
const CHANGE_SCHEMA = {
  type: 'object',
  description: 'One change in an apply batch.',
  properties: {
    op: { type: 'string', enum: ['update', 'delete', 'merge'] },
    ids: { ...strings, description: 'update/delete: the cards.' },
    set: SET_SCHEMA,
    keepId: { type: 'string', description: 'merge: the card that stays.' },
    mergeIds: { ...strings, description: 'merge: the cards folded into it and deleted; their tags move to the kept card.' },
  },
  required: ['op'],
};

export function fcRegisterEditTool(api, context, deps) {
  const fail = (content) => ({ content, isError: true });
  const RESTORE = (ids) => `To undo, restore with ids ${JSON.stringify(ids.slice(0, 200).map((id) => `#${id}`))}${ids.length > 200 ? ` and the other ${ids.length - 200}` : ''} (kept 30 days).`;

  const load = async (ids) => (await Promise.all(ids.map((id) => deps.card(id)))).filter(Boolean);
  const loadAll = async (ids, what) => {
    const cards = await load(ids);
    const missing = ids.filter((id) => !cards.some((c) => c.id === id));
    if (missing.length) throw new Error(`there is no card ${idList(missing)}${what ? ` to ${what}` : ''}.`);
    return cards;
  };
  const deckNames = async () => new Map((await deps.decks()).map((d) => [d.id, d.name]));

  /** Write, and when it breaks off say so: some of these cards may have changed. */
  const writing = async (ids, write) => { try { return await write(); } catch (e) { throw Object.assign(new Error(e.message), { partly: e.partly || ids }); } };

  /** Update the targets: `{ text, count }`, or with `dryRun` what would change. Throws when refused. */
  async function update(targets, set, { at, dryRun, touched: all }) {
    const patches = planUpdate(targets, set);
    const names = await deckNames();
    const deck = set.deckName ? deckByName([...names].map(([id, name]) => ({ id, name })), set.deckName) : null;
    const newDeck = set.deckName && !deck ? ` "${set.deckName}" ${dryRun ? 'would be a new deck' : 'is a new deck'}.` : '';
    if (dryRun) return { text: `(${fieldWords(set)}).${newDeck}`, count: targets.length };
    const group = await deps.wholeNotes(targets.map((c) => c.id));
    const before = await load(group);
    await deps.copies.keep(group, at, false);
    await writing(group, async () => {
      for (const c of targets) {
        const patch = { ...patches.get(c.id) };
        if (patch.rubric) patch.rubric = deps.parseRubric(patch.rubric.join('\n'));
        if (Object.keys(patch).length) await deps.updateCard(c.id, patch, at);
      }
      if (set.deckName) await deps.moveCards(targets.map((c) => c.id), deck ? deck.id : await deps.deckFor(set.deckName));
    });
    // Read back: the answer is what the cards say now, not what was asked.
    const after = new Map((await load(group)).map((c) => [c.id, c]));
    const now = await deckNames();
    const lines = [];
    const touched = [];
    for (const c of before) {
      const is = after.get(c.id);
      const diff = is ? cardDiff(c, is, now) : ['deleted: its blank is no longer in the text'];
      if (!diff.length) continue;
      touched.push(c.id);
      all.add(c.id);
      lines.push(`  #${c.id} ${clipText(c.front, 50)}: ${diff.join('; ')}`);
    }
    const added = (await deps.wholeNotes([...after.keys()])).filter((id) => !group.includes(id));
    if (added.length) lines.push(`  new cards for the new blanks: ${idList(added)}`);
    if (!lines.length) throw new Error(`${targets.length === 1 ? `#${targets[0].id} already says` : `all ${targets.length} cards already say`} that.`);
    const same = targets.filter((c) => !touched.includes(c.id)).length;
    const removed = new Map();
    for (const c of before) for (const t of tagsOf(c)) if (after.get(c.id) && !tagsOf(after.get(c.id)).includes(t)) removed.set(t, (removed.get(t) || 0) + 1);
    const tagsGone = removed.size && touched.length > SHOWN ? `\nTags removed: ${[...removed].map(([t, n]) => `${t} (${plural(n, 'card')})`).join(', ')}.` : '';
    return { text: `(${fieldWords(set)}).${newDeck}${same ? ` ${same} already said that.` : ''}\n${lines.slice(0, SHOWN).join('\n')}${more(lines.length)}${tagsGone}`, count: targets.length - same };
  }

  /** Delete whole notes: cloze and reverse cards go with the cards of their note. */
  async function remove(targets, { at, dryRun, touched }) {
    const ids = await deps.wholeNotes(targets.map((c) => c.id));
    const cards = await load(ids);
    if (!dryRun) { ids.forEach((id) => touched.add(id)); await writing(ids, () => deps.deleteCards(ids, at)); }
    return { ids, cards };
  }

  /** Keep one card, fold the others' tags into it, rewrite it if asked, delete the others. */
  async function merge(keepId, mergeIds, set, how) {
    const { dryRun } = how;
    if (!keepId || !mergeIds) throw new Error('merge needs keepId and mergeIds.');
    const [keep] = await loadAll([keepId], 'keep');
    const others = await loadAll(mergeIds.filter((id) => id !== keepId), 'merge');
    if (!others.length) throw new Error('mergeIds holds only the card to keep: name the cards to fold into it.');
    const goneIds = await deps.wholeNotes(others.map((c) => c.id));
    if (goneIds.includes(keepId)) {
      const mates = await deps.wholeNotes([keepId]);
      throw new Error(`#${keepId} and ${idList(others.map((c) => c.id).filter((id) => mates.includes(id)))} are cards of one note (${keep.cardType === 'reverse' ? 'the two directions of one card' : 'the blanks of one text'}), which is deleted whole, so the card to keep would go too. They are not duplicates of each other.`);
    }
    const gone = await load(goneIds);
    const union = [...(set.addTags || [])];
    for (const t of set.replaceTags ? [] : gone.flatMap(tagsOf)) if (![...tagsOf(keep), ...union, ...(set.removeTags || [])].some((x) => x.toLowerCase() === t.toLowerCase())) union.push(t);
    const full = union.length ? { ...set, addTags: union } : set;
    const changes = Object.keys(full).length > 0;
    if (changes) planUpdate([keep], full);
    let kept = keep;
    let changed = '';
    if (!dryRun) {
      if (changes) { try { changed = (await update([keep], full, how)).text; } catch (e) { if (!/already says/.test(e.message)) throw e; } }
      kept = await deps.card(keepId);
      await remove(others, how);
    } else if (full.front || full.back || full.notes) kept = { ...keep, ...Object.fromEntries(['front', 'back', 'notes'].filter((f) => full[f]).map((f) => [f, full[f]])) };
    const lost = textNotCarried(kept, gone);
    return {
      ids: goneIds,
      text: `${idList(goneIds)} into #${keep.id} "${clipText(keep.front, 70)}"${dryRun ? '' : ` and deleted ${goneIds.length === 1 ? 'it' : 'them'}`}.${changed ? `\nThe kept card ${changed}` : ''}`
        + (lost.length ? `\nNot in the kept card: this text of the ${dryRun ? 'cards that would go' : 'deleted cards'}:\n${lost.join('\n')}` : ''),
    };
  }

  async function create(call, dryRun) {
    const cards = Array.isArray(call.cards) ? call.cards : [];
    if (!call.deckName || cards.length === 0) return fail('Nothing was created. create needs deckName and a non-empty cards array.');
    if (cards.length > MOST_CREATED) return fail(`Nothing was created. ${cards.length} cards were sent and one call takes at most ${MOST_CREATED}: send them in parts.`);
    const deck = deckByName(await deps.decks(), call.deckName);
    const { make, skipped, there } = planCreate(cards, deck ? await deps.allCards(deck.id) : []);
    const why = skipped.length ? `\nNot created:\n${skipped.map((s) => `  ${s}`).join('\n')}` : '';
    if (!make.length) return fail(`Nothing was created.${there === cards.length ? ` ${there === 1 ? 'The card is' : `All ${there} cards are`} in "${call.deckName}" already; do not send ${there === 1 ? 'it' : 'them'} again.` : why}`);
    const isNew = deck ? '' : ', a new deck';
    const of = skipped.length ? `${make.length} of ${cards.length}` : String(make.length);
    if (dryRun) return { content: `Would create ${of} card${of === '1' ? '' : 's'} in "${call.deckName}"${isNew}.${why}` };
    const deckId = await deps.deckFor(call.deckName);
    const ids = [];
    try {
      for (const c of make) {
        ids.push(await deps.createCard({
          deckId, front: c.front, back: c.back, sourceLabel: 'Created from chat', notes: c.notes || '', tags: (c.tags || []).join(','),
          importance: c.importance, importanceReason: c.importanceReason, recallMode: c.recallMode, rubric: c.rubric ? deps.parseRubric(c.rubric.join('\n')) : undefined,
        }));
      }
    } catch (e) {
      return fail(`Created ${ids.length} of ${make.length} cards in deck "${call.deckName}"${ids.length ? ` (${idList(ids)})` : ''}, then stopped: ${e.message}. Send the same call again to make the rest; those already there are left alone.`);
    }
    return { content: `Created ${of} card${of === '1' ? '' : 's'} in deck "${call.deckName}"${isNew}: ${idList(ids)}.${why}${skipped.length > there ? '\nSend only the ones to fix.' : ''}` };
  }

  async function apply(call, how) {
    const { dryRun, touched } = how;
    const given = Array.isArray(call.changes) ? call.changes : [];
    if (given.length === 0) return fail('Nothing was changed. apply needs a changes array.');
    if (given.length > MOST_CHANGES) return fail(`Nothing was changed. apply takes at most ${MOST_CHANGES} changes per call; ${given.length} were sent.`);
    const one = async (ch, dry) => {
      const as = { ...how, dryRun: dry };
      const set = readSet(ch.set);
      if (ch.op === 'merge') { const m = await merge(ch.keepId, ch.mergeIds, set, as); return { ids: m.ids, text: `merge ${m.text}` }; }
      if (!ch.op) throw new Error('op must be update, delete or merge.');
      if (!ch.ids) throw new Error(`${ch.op} needs ids.`);
      const targets = await loadAll(ch.ids, ch.op);
      if (ch.op === 'delete') { const r = await remove(targets, as); return { ids: r.ids, text: `delete ${idList(r.ids)}` }; }
      const u = await update(targets, set, as);
      return { ids: [], text: `update ${idList(ch.ids)} ${u.text}` };
    };
    // Every change is tried on paper first, so one that cannot be done stops the call before anything is written.
    const out = [];
    const read = [];
    const gone = new Map();
    let failed = 0;
    for (const [i, raw] of given.entries()) {
      try {
        const ch = readChange(raw, i + 1);
        const early = [ch.keepId, ...(ch.ids || []), ...(ch.mergeIds || [])].filter((id) => gone.has(id));
        if (early.length) throw new Error(`${idList(early)} would already be deleted by change ${gone.get(early[0])}.`);
        read.push(ch);
        const r = await one(ch, true);
        for (const id of r.ids) gone.set(id, i + 1);
        out.push(`${i + 1}. ${r.text}`);
      } catch (e) { failed++; out.push(`${i + 1}. FAILED: ${e.message}`); }
    }
    if (failed) return fail(`Nothing was changed: ${failed} of ${plural(given.length, 'change')} cannot be done. Fix ${failed === 1 ? 'it' : 'them'} and send the whole list again.\n${out.filter((l) => /^\d+\. FAILED/.test(l)).join('\n')}`);
    if (dryRun) return { content: `Would apply ${plural(given.length, 'change')}:\n${out.join('\n')}` };
    const done = [];
    for (const [i, ch] of read.entries()) {
      try {
        const r = await one(ch, false);
        done.push(`${i + 1}. ${r.text}`);
      } catch (e) {
        (e.partly || []).forEach((id) => touched.add(id));
        if (/already says?/.test(e.message)) { done.push(`${i + 1}. nothing to change: ${e.message}`); continue; }
        done.push(`${i + 1}. FAILED: ${e.message}`);
        return fail(`Stopped at change ${i + 1}; the ones before it were applied.\n${done.join('\n')}\n${touched.size ? RESTORE([...touched]) : ''}`);
      }
    }
    if (!touched.size) return fail(`Nothing was changed: the cards already say that.\n${done.join('\n')}`);
    return { content: `Applied ${plural(given.length, 'change')}:\n${done.join('\n')}\n${RESTORE([...touched])}` };
  }

  async function restore(call, dryRun) {
    let { ids } = call.where;
    if (Object.keys(call.where).length > (ids ? 1 : 0) || !!ids === !!call.deckName) return fail('Nothing was changed. restore takes ids, or the deckName of a deck deleted whole; flashcards.query with action deleted lists what can be brought back.');
    if (call.deckName) {
      const { decks } = await deps.copies.deleted();
      const deck = decks.find((d) => d.name.toLowerCase() === call.deckName.toLowerCase());
      if (!deck) return fail(`Nothing was changed. No deck named "${call.deckName}" was deleted in the last 30 days.${decks.length ? ` Deleted: ${decks.map((d) => d.name).join(', ')}.` : ''}`);
      ids = deck.ids;
    }
    const was = new Map((await load(await deps.wholeNotes(ids))).map((c) => [c.id, c]));
    const r = await deps.restoreCards(ids, { redo: call.redo === true, dry: dryRun });
    if (r.missing.length) return fail(`Nothing was changed. There is nothing to put back for ${idList(r.missing)}: only a card deleted, or changed from the chat, in the last 30 days has a copy${call.redo ? ', and redo takes back a restore' : '; to take back a restore, add redo: true'}. flashcards.query with action deleted lists the deleted ones.`);
    if (dryRun) return { content: `Would restore ${ids.length > 50 ? plural(ids.length, 'card') : idList(ids)}.` };
    const names = await deckNames();
    const is = new Map((await load([...r.back.map((c) => c.id), ...r.undone])).map((c) => [c.id, c]));
    const lines = r.back.map(({ id, reviews }) => `  #${id} ${clipText(is.get(id).front, 80)}: back in "${names.get(is.get(id).deckId)}", with ${plural(reviews, 'review')}`);
    for (const id of r.undone) lines.push(`  #${id}: ${(was.has(id) && cardDiff(was.get(id), is.get(id), names).join('; ')) || 'as it was before the change'}`);
    if (r.removed.length) lines.push(`  ${idList(r.removed)} removed: the change taken back had made ${r.removed.length === 1 ? 'it' : 'them'}`);
    // What the person wrote since stays, and the older text is told, because it is now nowhere else.
    const left = r.left.map(({ id, fields }) => `  #${id} ${Object.entries(fields).map(([k, v]) => `${k === 'deck_id' ? 'deck' : k.replace(/_/g, ' ')} (before the change: ${clipText(v, 300) || 'empty'})`).join(', ') || 'whole card'}`);
    const kept = left.length ? `\nLeft as they are now, because they were changed since:\n${left.slice(0, 40).join('\n')}${left.length > 40 ? `\n  … and ${left.length - 40} more` : ''}` : '';
    if (!lines.length) return fail(`Nothing was put back.${kept || ' The cards are already as they were.'}`);
    return { content: `Restored ${plural(r.back.length + r.undone.length, 'card')}:\n${lines.slice(0, 40).join('\n')}${lines.length > 40 ? `\n  … and ${lines.length - 40} more` : ''}${kept}\nTo take this back, restore the same ids with redo: true.` };
  }

  /** The cards an update or delete names; a selector matching more than a few needs its count said. */
  async function targetsOf(call, action, dryRun) {
    const { where } = call;
    if (!namesCards(where)) throw new Error(`${action} needs ids or a where-selector that names cards; an empty one never means every card.`);
    const sel = selectFrom(await deps.allCards(), where, await deps.decks());
    if (sel.error) throw new Error(sel.error);
    if (sel.missing.length) throw new Error(`there is no card ${idList(sel.missing)}.`);
    const n = sel.cards.length;
    if (n > MOST_SELECTED) throw new Error(`${n} cards match; narrow the selector to ${MOST_SELECTED} or fewer.`);
    if (call.expectCount !== undefined && call.expectCount !== n) throw new Error(`${plural(n, 'card')} match, not the ${call.expectCount} expected:\n${listing(sel.cards)}`);
    if (!dryRun && !where.ids && n > FEW && call.expectCount === undefined) {
      throw new Error(`The selector matches ${n} cards:\n${listing(sel.cards)}\nIf the user means all ${n}, call again with expectCount: ${n}. If not, narrow the selector or name the ids.`);
    }
    const out = (where.ids || []).filter((id) => !sel.cards.some((c) => c.id === id));
    return { targets: sel.cards, note: out.length ? `\nLeft alone, they do not match the rest of where: ${idList(out)}.` : '' };
  }

  async function run(args) {
    const how = { at: deps.copies.stamp(), dryRun: args?.dryRun === true, touched: new Set() };
    try { return await act(args, how); }
    catch (e) {
      (e.partly || []).forEach((id) => how.touched.add(id));
      return fail(e.partly ? `It broke off part way: ${e.message}. Read these cards before saying what changed: ${idList(e.partly)}.\n${RESTORE(e.partly)}` : `Nothing was changed. ${e.message}`);
    } finally { await deps.copies.settle(how.at).catch((e) => console.warn('[Flashcards] the copies of a change were not finished:', e?.message)); }
  }

  async function act(args, how) {
    let call;
    try { call = readEditCall(args); } catch (e) { return fail(`Nothing was changed. ${e.message}`); }
    const { action } = call;
    const { dryRun, touched } = how;
    if (action === 'create') return create(call, dryRun);
    if (action === 'apply') return apply(call, how);
    if (action === 'restore') return restore(call, dryRun);
    if (action === 'merge') {
      const m = await merge(call.keepId, call.mergeIds, readSet(call.set), how);
      return { content: `${dryRun ? 'Would merge' : 'Merged'} ${m.text}${dryRun ? '' : `\n${RESTORE([...touched])}`}` };
    }
    if (action === 'delete' && !absent(call.set)) throw new Error('delete takes no set. To change cards use update.');
    const set = action === 'update' ? readSet(call.set) : null;
    const { targets, note } = await targetsOf(call, action, dryRun);
    if (targets.length === 0) return { content: `No cards match; nothing changed.${note}`, ...(dryRun ? {} : { isError: true }) };
    const again = dryRun && !call.where.ids && targets.length > FEW ? `\nTo do it, call again without dryRun and with expectCount: ${targets.length}.` : '';
    if (action === 'delete') {
      const { ids, cards } = await remove(targets, how);
      const extra = ids.length - targets.length;
      const touchedDecks = new Set(cards.map((c) => c.deckId));
      const left = (await deps.decks()).filter((d) => touchedDecks.has(d.id)).map((d) => `${plural(d.total, 'card')} in "${d.name}"`).join(', ');
      return { content: `${dryRun ? 'Would delete' : 'Deleted'} ${plural(ids.length, 'card')}${extra > 0 ? ` (${plural(extra, 'cloze or reverse sibling')} included)` : ''}: ${idList(ids)}\n${listing(cards)}${note}${again}${dryRun ? '' : `\nLeft: ${left}. ${RESTORE(ids)}`}` };
    }
    const u = await update(targets, set, how);
    return { content: `${dryRun ? 'Would change' : 'Updated'} ${plural(u.count, 'card')} ${u.text}${dryRun ? `\n${listing(targets)}` : ''}${note}${again}${dryRun ? '' : `\n${RESTORE([...touched])}`}` };
  }

  context.subscriptions.push(api.chat.registerTool('flashcards.edit', {
    description:
      'Change the user\'s flashcards. Actions: create (cards into a deck, created if missing), update (one card or '
      + 'many: every field the card editor has), delete, merge (keep one card, fold the others into it), apply (a batch '
      + 'of update/delete/merge changes in ONE call and one confirmation: the way to thin a chapter after reviewing it), '
      + 'restore (bring back cards deleted, or undo changes made from the chat, in the last 30 days, by ids). '
      + 'Targets are ids or a where-selector; a where-selector applies to EVERY card it matches, so run flashcards.query '
      + 'count/find first and mirror its selector; when it matches more than 5 cards, send the count as expectCount. '
      + 'Set dryRun to preview what would change. Card text is Markdown plus $LaTeX$ with real newlines, never HTML. '
      + 'Tell the user what the answer says was done, not what you asked for.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'update', 'delete', 'merge', 'apply', 'restore'] },
        keepId: { type: 'string', description: 'merge: the card that stays.' },
        mergeIds: { ...strings, description: 'merge: the cards folded into it and deleted.' },
        changes: { type: 'array', items: CHANGE_SCHEMA, description: 'apply: the changes, in order.' },
        deckName: { type: 'string', description: 'create: the target deck. restore: a deck deleted whole, instead of ids.' },
        cards: {
          type: 'array',
          description: 'create: the cards, each with a front and a back.',
          // Loose on purpose: a card that cannot be read is named by the handler, and the others are still made.
          items: {
            type: 'object',
            additionalProperties: true,
            properties: {
              front: { type: 'string' }, back: { type: 'string' }, notes: { type: 'string' }, tags: strings,
              importance: { type: 'number' }, importanceReason: { type: 'string' },
              recallMode: { type: 'string', description: FC_RECALL_WORDS.join(', ') }, rubric: strings,
            },
          },
        },
        ids: { ...strings, description: 'update/delete/restore: the cards, like ["#12", "#13"].' },
        where: WHERE_SCHEMA,
        set: SET_SCHEMA,
        expectCount: { type: 'number', description: 'update/delete by where: how many cards it should match; anything else changes nothing.' },
        redo: { type: 'boolean', description: 'restore: take back the last restore of these ids.' },
        dryRun: { type: 'boolean', description: 'Report what would change, change nothing.' },
      },
      required: ['action'],
    },
    requiresConfirmation: true,
    repeatable: (args) => args?.action === 'restore', // each restore takes back one more change
    handler: async (args) => deps.batch(() => run(args)),
  }));
}
