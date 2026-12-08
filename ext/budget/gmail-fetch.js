// Reading the user's mail through the Gmail tool, a page at a time, waiting
// when Gmail says too fast. Used by the sync and by the reread.
export const BUDGET_GMAIL_HARD_PAGE_LIMIT = 50;
/** The most emails asked for in one page (see the sync). */
export const BUDGET_GMAIL_PAGE_MAX = 30;
/** Waits before asking Gmail for a page again after it said "too fast": its window is a minute, so never less. */
const BUDGET_GMAIL_RATE_WAITS_MS = [65_000, 65_000, 90_000, 120_000, 120_000];
/** Gmail's "too fast" in an error's text: a 429, or a 403 for a rate or quota limit (not a 403 for access). */
function isGmailRateLimitText(text) {
  return /\b429\b|rateLimitExceeded|userRateLimitExceeded|RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(text || ''));
}
function budgetSleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

// Clamp one Gmail page/batch to Gmail's 1..500 API range; default 100.
export function clampSyncMax(n) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return 100;
  return Math.max(1, Math.min(500, v));
}

function readToolText(result) {
  if (typeof result?.content === 'string') return result.content;
  if (Array.isArray(result?.content)) {
    const first = result.content[0];
    if (typeof first?.text === 'string') return first.text;
  }
  return '{"messages":[]}';
}

function parseGmailListResult(result) {
  const payload = readToolText(result);
  let parsed;
  try { parsed = JSON.parse(payload); } catch (e) {
    throw new Error('Gmail MCP returned non-JSON payload: ' + (e instanceof Error ? e.message : String(e)));
  }
  const messages = Array.isArray(parsed)
    ? parsed
    : (Array.isArray(parsed?.messages) ? parsed.messages : []);
  return {
    messages,
    nextPageToken: (typeof parsed?.nextPageToken === 'string' && parsed.nextPageToken)
      ? parsed.nextPageToken
      : null,
  };
}

export async function fetchBudgetGmailMessages(api, toolName, baseArgs, opts = {}) {
  const pageSize = clampSyncMax(baseArgs?.max ?? 100);
  const hardPageLimit = Math.max(1, Math.min(200, Number(opts.hardPageLimit) || BUDGET_GMAIL_HARD_PAGE_LIMIT));
  const messages = [];
  const seenIds = new Set();
  let nextPageToken = null;
  let pageCount = 0;

  while (pageCount < hardPageLimit) {
    pageCount++;
    const pageArgs = { ...baseArgs, max: pageSize };
    if (nextPageToken) pageArgs.page_token = nextPageToken;

    // Gmail can still say "too fast" (6,000 units per user a minute). Then
    // this page is asked for again once the minute has passed.
    let result;
    for (let tries = 0; ; tries++) {
      result = await api.mcp.invokeTool(toolName, pageArgs);
      if (!(result && result.isError)) break;
      const text = readToolText(result) || 'unknown';
      const waitMs = BUDGET_GMAIL_RATE_WAITS_MS[tries];
      if (!isGmailRateLimitText(text) || waitMs === undefined) throw new Error(`Gmail MCP error: ${text}`);
      await opts.onWait?.(waitMs, pageCount);
      await (opts.sleep ?? budgetSleep)(waitMs);
    }

    const page = parseGmailListResult(result);
    let newInPage = 0;
    for (const msg of page.messages) {
      if (!msg || !msg.id || seenIds.has(msg.id)) continue;
      seenIds.add(msg.id);
      messages.push(msg);
      newInPage++;
    }

    await opts.onPage?.(pageCount, page.messages.length);
    nextPageToken = page.nextPageToken;
    if (!nextPageToken || page.messages.length === 0 || newInPage === 0) break;
  }

  messages.sort((a, b) => String(a.receivedAt || '').localeCompare(String(b.receivedAt || '')));
  return {
    messages,
    pageCount,
    pageSize,
    hitSafetyBelt: Boolean(nextPageToken) && pageCount >= hardPageLimit,
  };
}
