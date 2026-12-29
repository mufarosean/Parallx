// page-reading.js: a fetched page as the answer webFetch gives. A page is
// longer than one answer more often than not, so the answer says which part
// it holds, how long the page is, and how to read on; a page cut without a
// word reads as the whole page. Pure, and tested on its own.

/** Wrap a sanitized body in its framing tag. The source is the final URL. */
export function wrapUntrusted(source, body) {
  // Source is included as an attribute. We escape " and < just in case.
  const safeSource = String(source || '').replace(/[<"&]/g, (c) =>
    c === '<' ? '&lt;' : c === '"' ? '&quot;' : '&amp;'
  );
  return `<untrusted_web_content source="${safeSource}">\n${body}\n</untrusted_web_content>`;
}

/** A status that says "not you", where a real browser may be let in; a missing page is not one. */
export function isRefusal(status) {
  const s = Number(status) || 0;
  return s === 401 || s === 403 || s === 429 || s >= 500;
}

/** What a site's error status means, in words the user can act on. */
export function httpStatusMessage(status) {
  if (status === 401 || status === 403) return `The site refused the request (${status}). It may block anything that is not a browser, or need a login.`;
  if (status === 404 || status === 410) return `The site has no page at this address (${status}).`;
  if (status === 429) return 'The site says too many requests (429). Try again later.';
  if (status >= 500) return `The site is having trouble (${status}). Try again later.`;
  return `The site answered with an error (${status}).`;
}

/** Room kept in an answer for the frame, its source and the note about the part. */
const FRAME_ROOM = 700;
/** The least of a page worth an answer, however little room the chat gives. */
const LEAST = 1000;

/** The `offset` a call sent: a whole number from 0, 0 when none was given, NaN when it cannot be read. */
export function readOffset(v) {
  if (v === undefined || v === null || v === '') return 0;
  const n = typeof v === 'number' || /^\s*\d+\s*$/.test(String(v)) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : NaN;
}

/**
 * The part of a page's text one answer holds, from `offset`: at most `max`
 * characters, and what fits in `room` when the chat gives one. It ends at the
 * end of a line or word when one is near.
 */
export function pagePart(text, { offset = 0, max, room = 0 }) {
  const size = room > 0 ? Math.min(max, Math.max(LEAST, room - FRAME_ROOM)) : max;
  let end = Math.min(text.length, offset + size);
  if (end < text.length) {
    const near = offset + Math.floor(size * 0.8);
    const stop = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf(' ', end));
    if (stop > near) end = stop + 1;
  }
  return { body: text.slice(offset, end), start: offset, end, total: text.length };
}

/** The part as the model reads it: what it is a part of first, outside the page's own words. */
export function partText(source, part) {
  const framed = wrapUntrusted(source, part.body);
  if (part.start === 0 && part.end >= part.total) return framed;
  const rest = part.end < part.total
    ? `The rest is not shown: to read on, call webFetch with the same url and offset ${part.end}.`
    : 'This is the end of the page.';
  return `[Part of the page: characters ${part.start} to ${part.end} of ${part.total}. ${rest}]\n${framed}`;
}
