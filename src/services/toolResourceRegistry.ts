// toolResourceRegistry.ts — per-session read-before-edit registry
//
// The harness principle this enforces: an agent must not edit what it has not
// seen. A from-memory anchor out of a stale context can still match content
// whose surroundings changed — uniqueness checks alone can't catch that.
// Read tools mark a resource as "seen" for the session; content-mutating
// tools refuse to run until the current content has actually been read.
//
// One registry for every resource surface — workspace files (fs_* tools) and
// canvas pages (canvas_* tools) — keyed by a namespaced resource key so the
// two can never collide. Lives in the services layer so both the chat and
// canvas built-ins can import it without crossing built-in boundaries.
//
// Fail-open by design: invocations without a session context (heartbeat,
// legacy invoke paths, tests) are not gated — the registry hardens the agent
// loop without breaking other surfaces.

import { clearSourceHandles } from './sourceHandles.js';

const MAX_SESSIONS = 64;
const MAX_KEYS_PER_SESSION = 512;

/** What a session has seen of a resource: all of it or a part, and what it held then. */
interface Seen {
  whole: boolean;
  hash: string | null;
  /** The last read was of a part. */
  lastPartial: boolean;
  /** The results the model learned it from. It is in view in full only while all of them are. */
  shown?: readonly ShownText[];
}

/** One tool result, as a mark to find it again among the messages sent. Undefined: it never went whole. */
type ShownText = { readonly start: string; readonly length: number; readonly mark: string } | undefined;
const START_CHARS = 48;

const _seenBySession = new Map<string, Map<string, Seen>>();

/** A short mark of a content, to tell later whether it is still the same. */
export function contentMark(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

/** Registry key for a workspace file. Windows paths are case-insensitive and
 *  both slash styles appear in model output. */
export function fileResourceKey(path: string): string {
  return `file:${path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()}`;
}

/** Registry key for a canvas page. */
export function pageResourceKey(pageId: string): string {
  return `page:${pageId.toLowerCase()}`;
}

/**
 * Record that the session has seen this resource's current content.
 * `partial`: only some of it (a line range, one block). `content`: what it
 * held, so a later write can tell that it changed since (`resourceReadState`).
 * A partial read never takes away that the whole, unchanged, was read before.
 */
export function markResourceSeen(sessionId: string, resourceKey: string, read: { readonly partial?: boolean; readonly content?: string } = {}): void {
  let set = _seenBySession.get(sessionId);
  if (!set) {
    // FIFO-evict the oldest session when at capacity (Map preserves insertion order).
    if (_seenBySession.size >= MAX_SESSIONS) {
      const oldest = _seenBySession.keys().next().value;
      if (oldest !== undefined) { _seenBySession.delete(oldest); }
    }
    set = new Map<string, Seen>();
    _seenBySession.set(sessionId, set);
  }
  if (set.size >= MAX_KEYS_PER_SESSION) {
    const oldest = set.keys().next().value;
    if (oldest !== undefined) { set.delete(oldest); }
  }
  const hash = read.content === undefined ? null : contentMark(read.content);
  const was = set.get(resourceKey);
  const whole = !read.partial || (was?.whole === true && hash !== null && was.hash === hash);
  set.set(resourceKey, { whole, hash, lastPartial: read.partial === true, ...(was?.shown ? { shown: was.shown } : {}) });
  for (const keys of _watchers.get(sessionId) ?? []) keys.add(resourceKey);
}

const _watchers = new Map<string, Set<Set<string>>>();

/** Collect what a session marks as seen, from now until the returned function is called. It gives the keys. */
export function watchReads(sessionId: string): () => readonly string[] {
  const keys = new Set<string>();
  const watching = _watchers.get(sessionId) ?? new Set();
  watching.add(keys);
  _watchers.set(sessionId, watching);
  return () => {
    watching.delete(keys);
    if (watching.size === 0) _watchers.delete(sessionId);
    return [...keys];
  };
}

/**
 * The result a tool call gave the model for these resources. `null`: the
 * model does not keep all of it. A change (`adds`) or a read of a part builds
 * on what was read before; a read of the whole stands alone.
 */
export function noteReadResult(sessionId: string, resourceKeys: readonly string[], result: string | null, adds: boolean): void {
  const text: ShownText = result === null ? undefined : { start: result.slice(0, START_CHARS), length: result.length, mark: contentMark(result) };
  for (const key of resourceKeys) {
    const seen = _seenBySession.get(sessionId)?.get(key);
    if (seen) seen.shown = adds || seen.lastPartial ? [...(seen.shown ?? []), text] : [text];
  }
}

/**
 * Called with the tool results a model call is about to carry. A resource
 * whose result is no longer among them in full (cut to fit, or folded into a
 * summary) is one the model has seen only a part of.
 */
export function cutReadsOutOfView(sessionId: string, results: readonly string[]): void {
  for (const [key, seen] of _seenBySession.get(sessionId) ?? []) {
    if (!seen.whole || !seen.shown) continue;
    const inView = seen.shown.every((text) => text !== undefined && results.some((r) => (
      r.length >= text.length && r.startsWith(text.start) && contentMark(r.slice(0, text.length)) === text.mark
    )));
    if (!inView) markReadCut(sessionId, key);
  }
}

/** What the session has seen of it: null when nothing. `changed` when its content is known to differ from what was read. */
export function resourceReadState(sessionId: string, resourceKey: string, contentNow?: string): { readonly whole: boolean; readonly changed: boolean } | null {
  const seen = _seenBySession.get(sessionId)?.get(resourceKey);
  if (!seen) return null;
  return { whole: seen.whole, changed: seen.hash !== null && contentNow !== undefined && seen.hash !== contentMark(contentNow) };
}

/** A read the model no longer has in full (its result was cut to fit): what was whole is now a part. */
export function markReadCut(sessionId: string, resourceKey: string): void {
  const seen = _seenBySession.get(sessionId)?.get(resourceKey);
  if (seen) seen.whole = false;
}

/** Whether the session has seen this resource. */
export function wasResourceSeen(sessionId: string, resourceKey: string): boolean {
  return _seenBySession.get(sessionId)?.has(resourceKey) ?? false;
}

/** Drop a session's registry (call on session delete), with the source labels its reads handed out. */
export function clearResourceRegistry(sessionId: string): void {
  _seenBySession.delete(sessionId);
  clearSourceHandles(sessionId);
}

/** Test-only: reset all registry state. */
export function _resetResourceRegistryForTest(): void {
  _seenBySession.clear();
  _watchers.clear();
}
