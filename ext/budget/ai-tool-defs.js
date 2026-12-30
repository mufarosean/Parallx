// ai-tool-defs.js: Budget's tools as the AI sees them, and their
// registration while Budget runs. What each does is in ai-tools.js.
//
// The rules a small model needs stand in the schema of the argument they are
// about (dollars and their sign, that a category files future imports too),
// not only in the budget-sync skill, which a turn may not have loaded.

import { RULE_MATCH_TYPES, TX_STATUSES } from './ai-tools.js';
import { AMOUNT_RULE } from './tool-values.js';

const text = (description) => ({ type: 'string', description });
const ID = text('The transaction\'s id, as budget.queryTransactions gives it.');
const FROM = text('First day, YYYY-MM-DD, inclusive.');
const TO = text('Last day, YYYY-MM-DD, inclusive.');
const CATEGORY = text('Category name (any case), as budget.listCategories gives it.');
const OFFSET = { type: 'integer', description: 'Rows to pass over, to read on after an answer that says there are more.' };
const limitOf = (fallback, max) => ({ type: 'integer', description: `Most rows to list (default ${fallback}, max ${max}).` });
const schema = (properties, required) => ({ type: 'object', ...(required ? { required } : {}), properties });

/** Each tool: its name, what the model reads, and which function of createBudgetTools it runs. `writes` asks first and redraws the open views. */
export function budgetToolDefs(txTypes) {
  const editable = {
    merchant: text('New merchant.'),
    amount: { type: 'number', description: `New amount. ${AMOUNT_RULE}` },
    category: text('New category, by name.'),
    notes: text('New note. It replaces the note there is.'),
    tx_type: { type: 'string', enum: [...txTypes, 'other'], description: 'purchase, fee, deposit (income) or transfer (between the user\'s own accounts). A refund is a purchase with a negative amount.' },
    clear: { type: 'array', items: { type: 'string', enum: ['merchant', 'category', 'notes'] }, description: 'Fields to empty. Leaving a field out, or sending it empty, keeps it.' },
  };
  const rule = {
    writes: true, run: 'saveRule',
    parameters: schema({
      merchant: text('The merchant text to match (any case).'),
      category: text('The category matching imports go to, by name.'),
      matchType: { type: 'string', enum: RULE_MATCH_TYPES, description: 'How the text is matched (default contains).' },
    }, ['merchant', 'category']),
  };
  return [
    {
      name: 'budget.summary', run: 'summary',
      description: 'Budget totals over a span of days, in dollars: spend, refunds, net (spend less refunds), income, and net spend by category. Transfers are not counted. The answer gives the days it covers.',
      parameters: schema({ from: text('First day, YYYY-MM-DD. Default: the first of this month.'), to: text('Last day, YYYY-MM-DD. Default: today.'), category: CATEGORY }),
    },
    {
      name: 'budget.search', run: 'search',
      description: 'Find confirmed transactions by merchant, category and days, newest first, in dollars. Says how many match in all and their net spend.',
      parameters: schema({ query: text('Part of the merchant (any case).'), category: CATEGORY, from: FROM, to: TO, limit: limitOf(50, 200), offset: OFFSET }),
    },
    {
      name: 'budget.queryTransactions', run: 'queryTransactions',
      description: 'List ledger transactions by any of these filters, newest first, in dollars (negative is money in). "total" is how many match and "net_spend_of_all_matches" their confirmed purchases and fees less refunds, also when not all are listed. With no status, all are listed, hidden ones (duplicates) too.',
      parameters: schema({
        from: FROM, to: TO, merchant: text('Part of the merchant (any case).'), category: CATEGORY,
        status: { type: 'string', enum: [...TX_STATUSES, 'all'] }, txType: { type: 'string', enum: [...txTypes, 'other', 'refund'] },
        limit: limitOf(100, 500), offset: OFFSET,
      }),
    },
    { name: 'budget.getTransaction', run: 'getTransaction', description: 'One transaction in full by id: its fields in dollars, its note, account and where it came from. Read-only.', parameters: schema({ id: ID }, ['id']) },
    { name: 'budget.listPendingReview', run: 'listPendingReview', description: 'What waits for the user\'s review: transactions the sync was not sure of, then emails it could not read. Read-only.', parameters: schema({ limit: limitOf(50, 200), offset: OFFSET }) },
    { name: 'budget.listTrash', run: 'listTrash', description: 'Deleted transactions, newest first, which can be restored for 30 days. Read-only.', parameters: schema({ limit: limitOf(50, 200), offset: OFFSET }) },
    { name: 'budget.listCategories', run: 'listCategories', description: 'The expense and income categories, and the names of archived ones. Read-only.', parameters: schema({}) },
    {
      name: 'budget.listRules', run: 'listRules',
      description: 'The rules that file imports by merchant, with their ids, in the order they are tried. Read-only.',
      parameters: schema({ merchant: text('Only rules whose text contains this.'), turnedOff: { type: 'boolean', description: 'true lists the rules that are turned off instead.' }, limit: limitOf(100, 500), offset: OFFSET }),
    },
    {
      name: 'budget.updateTransaction', writes: true, run: 'updateTransaction',
      description: 'Change one transaction. Only the fields you send change; the answer gives each before and after. Changing the category also files every FUTURE import from that merchant there, unless remember is false.',
      parameters: schema({
        id: ID, ...editable,
        status: { type: 'string', enum: TX_STATUSES, description: 'hidden keeps it out of every total.' },
        transaction_date: text('New date, YYYY-MM-DD.'),
        remember: { type: 'boolean', description: 'With a new category: false files only this transaction and makes no rule for the merchant (default true).' },
      }, ['id']),
    },
    {
      name: 'budget.resolveReview', writes: true, run: 'resolveReview',
      description: 'Confirm one item waiting for review, by the id budget.listPendingReview gives, with any changes to it. Makes no rule. An email with no transaction is only cleared from the list.',
      parameters: schema({ id: text('The item\'s id from budget.listPendingReview.'), ...editable }, ['id']),
    },
    { name: 'budget.deleteTransaction', writes: true, run: 'deleteTransaction', description: 'Move one transaction to the trash. budget.restoreTransaction puts it back for 30 days.', parameters: schema({ id: ID, reason: text('Why, in a few words.') }, ['id']) },
    { name: 'budget.restoreTransaction', writes: true, run: 'restoreTransaction', description: 'Put a deleted transaction back in the ledger.', parameters: schema({ id: text('The id budget.listTrash gives.') }, ['id']) },
    {
      name: 'budget.setBudget', writes: true, run: 'setBudget',
      description: 'Set one category\'s monthly budget from a month on, until it is changed. The answer gives the budget it had.',
      parameters: schema({ category: CATEGORY, amount: { type: 'number', description: 'The budget a month in dollars, 0 or more: 400 is $400.' }, month: text('The first month it holds for, YYYY-MM. Default: this month.') }, ['category', 'amount']),
    },
    { name: 'budget.createCategory', writes: true, run: 'createCategory', description: 'Make a category. One that is archived under this name comes back instead.', parameters: schema({ name: text('Its name.'), kind: { type: 'string', enum: ['expense', 'income'], description: 'Default expense.' } }, ['name']) },
    { name: 'budget.renameCategory', writes: true, run: 'renameCategory', description: 'Rename a category; its transactions, limits and rules follow.', parameters: schema({ from: text('Its name now.'), to: text('Its new name.') }, ['from', 'to']) },
    { name: 'budget.deleteCategory', writes: true, run: 'deleteCategory', description: 'Archive a category. Its transactions keep it, its rules rest, and budget.createCategory brings it back.', parameters: schema({ name: text('Its name.') }, ['name']) },
    { name: 'budget.createCategorizationRule', ...rule, description: 'File every future import from a merchant under a category. A rule for the same text is changed, never doubled. Past transactions keep their category.' },
    { name: 'budget.addRule', ...rule, description: 'The same as budget.createCategorizationRule, by its other name.' },
    { name: 'budget.deleteCategorizationRule', writes: true, run: 'turnOffRule', description: 'Turn off one rule, by the id budget.listRules gives. Past transactions keep their category.', parameters: schema({ id: text('The rule\'s id.') }, ['id']) },
    {
      name: 'budget.setSyncCursor', writes: true, run: 'setSyncCursor',
      description: 'Set the day the next budget.runSync starts from. Only when the user asks to go back and pull emails again. A day alone starts at 00:00 UTC.',
      parameters: schema({ date: text('YYYY-MM-DD or an ISO timestamp, not in the future.'), reason: text('Why, in a few words; kept in the sync log.'), last_gmail_message_id: text('Usually left out.') }, ['date']),
    },
  ];
}

/** Register them all; returns what to dispose. `onChanged` runs after a write that went through. */
export function registerBudgetTools(api, tools, { txTypes, onChanged }) {
  return budgetToolDefs(txTypes).map((def) => api.chat.registerTool(def.name, {
    description: def.description,
    parameters: def.parameters,
    requiresConfirmation: def.writes === true,
    handler: async (args, _token, invocation) => {
      const result = await tools[def.run](args || {}, Number(invocation?.resultCharBudget) || 0);
      if (def.writes && !result.isError) onChanged();
      return result;
    },
  }));
}
