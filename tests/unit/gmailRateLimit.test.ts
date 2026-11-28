// gmailRateLimit.test.ts: the Gmail MCP server's reading of "too fast" and its waits.
import { describe, expect, it, vi } from 'vitest';
import { GmailClient, isRateLimited, retryDelayMs } from '../../tools/gmail-mcp-server/src/gmailClient';

describe('isRateLimited', () => {
  it('reads 429 and a 403 for a rate or quota limit as too fast', () => {
    expect(isRateLimited(429, '')).toBe(true);
    expect(isRateLimited(403, '{"error":{"message":"Quota exceeded for quota metric \'Total Query Cost\' and limit \'Units per minute per user\'"}}')).toBe(true);
    expect(isRateLimited(403, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}')).toBe(true);
  });
  it('does not read a 403 for access, or other errors, as too fast', () => {
    expect(isRateLimited(403, 'Request had insufficient authentication scopes.')).toBe(false);
    expect(isRateLimited(500, 'Quota exceeded')).toBe(false);
  });
});

describe('retryDelayMs', () => {
  const none = (): number => 0;
  it('waits about 1, 2, 4 s', () => {
    expect([0, 1, 2].map((a) => retryDelayMs(a, null, none))).toEqual([1000, 2000, 4000]);
  });
  it('takes Retry-After when Gmail gives one, never past 8 s', () => {
    expect(retryDelayMs(0, '3', none)).toBe(3000);
    expect(retryDelayMs(0, '60', none)).toBe(8000);
  });
});

describe('GmailClient on a rate limit', () => {
  it('pauses and tries the request again, then returns the messages', async () => {
    vi.useFakeTimers();
    const quota = '{"error":{"code":403,"message":"Quota exceeded for quota metric \'Total Query Cost\'"}}';
    let refusals = 2; const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      seen.push(new URL(url).pathname);
      if (url.includes('/messages/m1') && refusals > 0) { refusals--; return new Response(quota, { status: 403 }); }
      if (url.includes('/messages/m1')) return new Response(JSON.stringify({ id: 'm1', internalDate: '1700000000000', payload: { headers: [] } }), { status: 200 });
      return new Response(JSON.stringify({ messages: [{ id: 'm1' }] }), { status: 200 });
    });
    try {
      const run = new GmailClient('token').listUnread({ max: 10, readState: 'all' });
      await vi.runAllTimersAsync();
      const out = await run;
      expect(out.messages.map((m) => m.id)).toEqual(['m1']);
      expect(seen.filter((p) => p.endsWith('/m1'))).toHaveLength(3);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('lets a 403 for access through at once', async () => {
    vi.useFakeTimers();
    let n = 0;
    vi.stubGlobal('fetch', async () => { n++; return new Response('insufficient authentication scopes', { status: 403 }); });
    try {
      const run = expect(new GmailClient('token').listUnread({ max: 10 })).rejects.toThrow(/403/);
      await vi.runAllTimersAsync();
      await run;
      expect(n).toBe(1);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('sends its requests a second apart, however many run at once', async () => {
    vi.useFakeTimers();
    const at: number[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      at.push(Date.now());
      const id = new URL(url).pathname.split('/').pop();
      if (id === 'messages') return new Response(JSON.stringify({ messages: Array.from({ length: 8 }, (_, i) => ({ id: `m${i}` })) }), { status: 200 });
      return new Response(JSON.stringify({ id, internalDate: '1700000000000', payload: { headers: [] } }), { status: 200 });
    });
    try {
      const run = new GmailClient('token').listUnread({ max: 8, readState: 'all' });
      await vi.runAllTimersAsync();
      expect((await run).messages).toHaveLength(8);
      expect(at).toHaveLength(9);
      for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(1000);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
});
