// gmailRateLimit.test.ts: the Gmail MCP server stays under Gmail's units a
// minute (6,000 per user on a project made after May 2026; 60 an email with
// its body) and, when refused, waits out the minute instead of trying again.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GmailClient, RATE_LIMIT_PAUSE_MS, UNITS_PER_MINUTE, isRateLimited, resetRateLimitForTests, unitCost } from '../../tools/gmail-mcp-server/src/gmailClient';

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';

describe('isRateLimited', () => {
  it('reads 429 and a 403 for a rate or quota limit as too fast', () => {
    expect(isRateLimited(429, '')).toBe(true);
    expect(isRateLimited(403, '{"error":{"message":"Quota exceeded for quota metric \'Total Query Cost\' and limit \'Units per minute per user\'"}}')).toBe(true);
    expect(isRateLimited(403, '{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}')).toBe(true);
  });
  it('does not read a 403 for access, or other errors, as too fast', () => {
    expect(isRateLimited(403, 'Request had insufficient authentication scopes.')).toBe(false);
    expect(isRateLimited(500, 'Quota exceeded')).toBe(false);
  });
});

describe('unitCost', () => {
  it('counts an email with its body at 60, without at 20, a list at 5', () => {
    expect(unitCost(`${BASE}/abc?format=full`)).toBe(60);
    expect(unitCost(`${BASE}/abc?format=metadata&metadataHeaders=From`)).toBe(20);
    expect(unitCost(`${BASE}?q=x&maxResults=30`)).toBe(5);
  });
});

/** A Gmail that lists `ids` and returns each one; `refuse` names ids refused once as too fast. */
function stubGmail(ids: string[], refuse: Set<string> = new Set()) {
  const at: Array<[string, number]> = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const id = new URL(url).pathname.split('/').pop()!;
    at.push([id, Date.now()]);
    if (refuse.delete(id)) return new Response('{"error":{"code":403,"message":"Quota exceeded for quota metric \'Total Query Cost\'"}}', { status: 403 });
    if (id === 'messages') return new Response(JSON.stringify({ messages: ids.map((m) => ({ id: m })) }), { status: 200 });
    return new Response(JSON.stringify({ id, internalDate: '1700000000000', payload: { headers: [] } }), { status: 200 });
  });
  return at;
}

describe('GmailClient pacing', () => {
  beforeEach(() => resetRateLimitForTests());
  it('spends no more than its units a minute: 30 full emails take their share of the minute', async () => {
    vi.useFakeTimers();
    const ids = Array.from({ length: 30 }, (_, i) => `m${i}`);
    const at = stubGmail(ids);
    try {
      const run = new GmailClient('token').listUnread({ max: 30, readState: 'all', includeBody: true });
      await vi.runAllTimersAsync();
      expect((await run).messages).toHaveLength(30);
      // In any minute, the units sent stay under UNITS_PER_MINUTE (list 5, each full email 60).
      const sent = at.map(([id, t]) => [t, id === 'messages' ? 5 : 60] as const);
      for (const [t0] of sent) expect(sent.filter(([t]) => t >= t0 && t < t0 + 60_000).reduce((n, [, c]) => n + c, 0)).toBeLessThanOrEqual(UNITS_PER_MINUTE);
      // And a page of 30 finishes inside the 30 s Parallx gives one tool call.
      expect(at[at.length - 1][1] - at[0][1]).toBeLessThan(25_000);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('on "too fast" fails the call, and the next request waits out the minute', async () => {
    vi.useFakeTimers();
    const at = stubGmail(['m1'], new Set(['m1']));
    try {
      const client = new GmailClient('token');
      const first = expect(client.listUnread({ max: 1, readState: 'all', includeBody: true })).rejects.toThrow(/403/);
      await vi.runAllTimersAsync();
      await first;
      const refusedAt = at[at.length - 1][1];
      const second = client.listUnread({ max: 1, readState: 'all', includeBody: true });
      await vi.runAllTimersAsync();
      expect((await second).messages.map((m) => m.id)).toEqual(['m1']);
      expect(at.find(([, t]) => t > refusedAt)![1] - refusedAt).toBeGreaterThanOrEqual(RATE_LIMIT_PAUSE_MS);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('fails a 403 for access at once, without a pause', async () => {
    vi.useFakeTimers();
    let n = 0;
    vi.stubGlobal('fetch', async () => { n++; return new Response('insufficient authentication scopes', { status: 403 }); });
    try {
      const before = Date.now();
      const run = expect(new GmailClient('token').listUnread({ max: 10 })).rejects.toThrow(/403/);
      await vi.runAllTimersAsync();
      await run;
      expect(n).toBe(1);
      expect(Date.now() - before).toBeLessThan(RATE_LIMIT_PAUSE_MS);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
});
