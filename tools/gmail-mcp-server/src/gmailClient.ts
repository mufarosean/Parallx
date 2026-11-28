// gmailClient.ts — Minimal Gmail REST client.
//
// Scope minimization (M60 §9.5): read-only. We hit only the
// `users.messages.list` and `users.messages.get` endpoints under
// `https://gmail.googleapis.com/gmail/v1/`. No write operations.
//
// Network egress allowlist: gmail.googleapis.com only. No third-party
// code paths reach the network from this module.
//
// Privacy (§3.9): we expose snippet + headers (from/subject) to the
// caller. We never retain or log message bodies. Subject lines are
// metadata in Gmail's data model and are returned to the agent so it
// can route / digest.

import type { UnreadMessage } from './types.js';

const GMAIL_API_HOST = 'gmail.googleapis.com';
const GMAIL_API_BASE = `https://${GMAIL_API_HOST}/gmail/v1`;

export interface GmailListOptions {
  /** Max results to ask Gmail for per page. Capped at 500 (Gmail's max). */
  max: number;
  /** Optional search query. */
  query?: string;
  /** ISO 8601 — only mail after this time. */
  since?: string;
  /**
   * Read-state filter (M63 P0). `'unread'` is the default; matches the
   * legacy `is:unread` query.
   */
  readState?: 'unread' | 'read' | 'all';
  /** Include decoded text/plain body (M63 P0b). Default false. */
  includeBody?: boolean;
  /** Opaque Gmail pageToken for paginating beyond `max` results. */
  pageToken?: string;
}

export interface GmailListResult {
  messages: UnreadMessage[];
  /** Gmail `nextPageToken`; absent on the final page. */
  nextPageToken?: string;
}

export class GmailClient {
  constructor(private readonly accessToken: string) {
    if (!accessToken) {
      throw new Error('GmailClient: accessToken is required');
    }
  }

  /**
   * List unread messages. Combines `is:unread` with optional caller
   * query and `since` filter. Returns hydrated message metadata plus an
   * optional `nextPageToken` for callers paginating beyond `max` per call.
   */
  async listUnread(opts: GmailListOptions): Promise<GmailListResult> {
    // Gmail's users.messages.list accepts maxResults up to 500
    // (https://developers.google.com/gmail/api/reference/rest/v1/users.messages/list).
    const max = Math.max(1, Math.min(500, Math.floor(opts.max)));
    const queryParts: string[] = [];
    const readState = opts.readState ?? 'unread';
    if (readState === 'unread') queryParts.push('is:unread');
    else if (readState === 'read') queryParts.push('-is:unread');
    // 'all' contributes no read-state constraint.
    if (opts.query) queryParts.push(`(${opts.query})`);
    if (opts.since) {
      // Gmail accepts `after:<unix-seconds>`.
      const epoch = Math.floor(new Date(opts.since).getTime() / 1000);
      if (Number.isFinite(epoch)) queryParts.push(`after:${epoch}`);
    }
    const q = queryParts.join(' ').trim();

    const listUrl = new URL(`${GMAIL_API_BASE}/users/me/messages`);
    if (q) listUrl.searchParams.set('q', q);
    listUrl.searchParams.set('maxResults', String(max));
    if (opts.pageToken) listUrl.searchParams.set('pageToken', opts.pageToken);

    const listRes = await this.fetchAuthorized(listUrl.toString());
    const listJson = (await listRes.json()) as {
      messages?: Array<{ id: string }>;
      nextPageToken?: string;
    };
    const nextPageToken = typeof listJson.nextPageToken === 'string' && listJson.nextPageToken
      ? listJson.nextPageToken
      : undefined;
    const ids = (listJson.messages ?? []).map((m) => m.id).slice(0, max);
    if (ids.length === 0) return { messages: [], ...(nextPageToken ? { nextPageToken } : {}) };

    // Hydrate each message with metadata format (headers + snippet only).
    // Bounded concurrency: firing all ids in parallel via Promise.all
    // saturates undici's connection pool and triggers UND_ERR_CONNECT_TIMEOUT
    // on larger batches (e.g. max=100). 6 in flight is a safe ceiling.
    const CONCURRENCY = 6;
    const includeBody = opts.includeBody === true;
    const hydrated: Array<UnreadMessage | null> = new Array(ids.length);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, ids.length) }, async () => {
      while (true) {
        const i = cursor++;
        if (i >= ids.length) return;
        hydrated[i] = await this.getMessageMetadata(ids[i], includeBody);
      }
    });
    await Promise.all(workers);
    const messages = hydrated.filter((m): m is UnreadMessage => m !== null);
    // Sort oldest-first so callers can process chronologically (M63 P0).
    messages.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    return { messages, ...(nextPageToken ? { nextPageToken } : {}) };
  }

  private async getMessageMetadata(id: string, includeBody = false): Promise<UnreadMessage | null> {
    const url = new URL(`${GMAIL_API_BASE}/users/me/messages/${encodeURIComponent(id)}`);
    if (includeBody) {
      url.searchParams.set('format', 'full');
    } else {
      url.searchParams.set('format', 'metadata');
      url.searchParams.append('metadataHeaders', 'From');
      url.searchParams.append('metadataHeaders', 'Subject');
    }

    const res = await this.fetchAuthorized(url.toString());
    type GmailPart = {
      mimeType?: string;
      filename?: string;
      body?: { data?: string; size?: number };
      parts?: GmailPart[];
      headers?: Array<{ name: string; value: string }>;
    };
    const json = (await res.json()) as {
      id?: string;
      threadId?: string;
      snippet?: string;
      internalDate?: string;
      labelIds?: string[];
      payload?: GmailPart;
    };
    if (!json.id) return null;

    const headers = json.payload?.headers ?? [];
    const findHeader = (name: string): string => {
      const h = headers.find((x) => x.name.toLowerCase() === name.toLowerCase());
      return h?.value ?? '';
    };
    const fromRaw = findHeader('From');
    const subject = findHeader('Subject');

    const internalDateMs = Number(json.internalDate ?? '0');
    const receivedAt = Number.isFinite(internalDateMs) && internalDateMs > 0
      ? new Date(internalDateMs).toISOString()
      : new Date(0).toISOString();

    let body: string | undefined;
    if (includeBody && json.payload) {
      body = extractPlainBody(json.payload);
    }

    return {
      id: json.id,
      threadId: json.threadId ?? '',
      from: fromRaw,
      subject,
      snippet: json.snippet ?? '',
      receivedAt,
      labels: Object.freeze([...(json.labelIds ?? [])]),
      ...(body !== undefined ? { body } : {}),
    };
  }

  private async fetchAuthorized(url: string): Promise<Response> {
    // Defense in depth: refuse non-Gmail hosts even if a caller crafts
    // a relative URL upstream.
    const parsed = new URL(url);
    if (parsed.host !== GMAIL_API_HOST) {
      throw new Error(`GmailClient: refused egress to non-Gmail host: ${parsed.host}`);
    }
    // Gmail's per-user limit is per minute. Requests go out a second apart;
    // when Gmail still says "too fast", every worker waits (one shared pause)
    // and the request is tried again, a few
    // times, inside the 30 s Parallx gives one tool call; past that the error
    // goes up and the caller (Budget's sync) waits longer and asks again.
    for (let attempt = 0; ; attempt++) {
      await waitForPause();
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          Accept: 'application/json',
        },
      });
      if (res.ok) return res;
      const body = await res.text().catch(() => '');
      if (isRateLimited(res.status, body) && attempt < RATE_LIMIT_RETRIES) {
        pauseFor(retryDelayMs(attempt, res.headers.get('retry-after')));
        continue;
      }
      throw new Error(`Gmail API error ${res.status}: ${body.slice(0, 256)}`);
    }
  }
}

// ── Rate limit (per user, per minute) ─────────────────────────────────

/** Tries after the first, within one tool call: waits of about 1, 2 and 4 s. */
const RATE_LIMIT_RETRIES = 3;
/** The longest one wait inside a tool call, whatever Retry-After asks. */
const MAX_RETRY_WAIT_MS = 8_000;
let pausedUntil = 0;

/** Gmail's "too fast": 429, or 403 with a rate-limit reason (403 is also "not allowed", which is not retried). */
export function isRateLimited(status: number, body: string): boolean {
  if (status === 429) return true;
  return status === 403 && /rateLimitExceeded|userRateLimitExceeded|RESOURCE_EXHAUSTED|Quota exceeded/i.test(body);
}

/** The wait before try `attempt + 1`: Retry-After when Gmail gives one, else 1, 2, 4 s; capped, with a little jitter. */
export function retryDelayMs(attempt: number, retryAfter: string | null, random: () => number = Math.random): number {
  const asked = retryAfter !== null && /^\d+$/.test(retryAfter.trim()) ? Number(retryAfter) * 1000 : undefined;
  const base = asked ?? 1000 * 2 ** attempt;
  return Math.min(MAX_RETRY_WAIT_MS, base) + Math.floor(random() * 250);
}

/**
 * At most one request a second, whatever runs at once. Gmail's Standard tier
 * (from 2026-11-24) refused a sync's first page at about 105 requests in a
 * minute (his project's metrics, 2026-11-28); 60 a minute stays under it.
 */
const MIN_GAP_MS = 1_000;
let nextSlot = 0;

function pauseFor(ms: number): void { pausedUntil = Math.max(pausedUntil, Date.now() + ms); }
/** Wait for this request's turn: after any pause Gmail asked for, and a second after the last request. */
async function waitForPause(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot, pausedUntil);
  nextSlot = at + MIN_GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

// ── Body extraction (M63 P0b) ─────────────────────────────────────────
//
// Walk the Gmail payload tree to find the first text/plain part. Fall back
// to text/html stripped of tags if no plain part exists. Output truncated
// to 8 KB so a single email never blows up downstream prompts.

const MAX_BODY_BYTES = 8 * 1024;

interface GmailPartLike {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPartLike[];
}

function decodeBase64Url(data: string): string {
  // Gmail uses URL-safe base64 without padding. Buffer handles base64url natively in Node 16+.
  try {
    return Buffer.from(data, 'base64url').toString('utf8');
  } catch {
    // Older runtimes: pad and translate manually.
    const std = data.replace(/-/g, '+').replace(/_/g, '/');
    const pad = std.length % 4 === 0 ? '' : '='.repeat(4 - (std.length % 4));
    try { return Buffer.from(std + pad, 'base64').toString('utf8'); } catch { return ''; }
  }
}

function findPart(part: GmailPartLike | undefined, mime: string): string | undefined {
  if (!part) return undefined;
  if (part.mimeType === mime && part.body?.data && !part.filename) {
    return decodeBase64Url(part.body.data);
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const found = findPart(child, mime);
      if (found) return found;
    }
  }
  return undefined;
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPlainBody(payload: GmailPartLike): string {
  let text = findPart(payload, 'text/plain');
  if (!text) {
    const html = findPart(payload, 'text/html');
    if (html) text = stripHtml(html);
  }
  if (!text) return '';
  // Byte-truncate (not char-truncate) so we honor the 8 KB ceiling deterministically.
  const buf = Buffer.from(text, 'utf8');
  if (buf.byteLength <= MAX_BODY_BYTES) return text;
  return buf.subarray(0, MAX_BODY_BYTES).toString('utf8');
}
