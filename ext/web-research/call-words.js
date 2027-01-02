// call-words.js: what a search or a fetch did, in words a person reads. The
// app keeps them with the call and shows them where a background run is read.
// Pure, and tested on its own.

/** An error's code and its words, from "[web-research] CODE: words". */
function errorOf(content) {
  const m = /^\[web-research\]\s*([A-Z0-9_]+):\s*([\s\S]*)$/.exec(String(content || '').trim());
  return m ? { code: m[1], words: m[2].trim() } : { code: '', words: String(content || '').trim() };
}

/** Why it failed, in one sentence, for the codes he meets most; the error's own words for the rest. */
const WHY = {
  EMPTY_PAGE: 'The page had no text to read.',
  PAST_END: 'The page had already been read to its end.',
  TURN_SEARCH_CAP: 'It had used all its searches for one run.',
  TURN_FETCH_CAP: 'It had used all its page reads for one run.',
  DAILY_BUDGET: 'The searches for today are used up.',
  TIMEOUT: 'The site did not answer in time.',
  NO_BROWSER: 'The browser it reads pages with is not available.',
};
function whyOf(content) {
  const { code, words } = errorOf(content);
  return WHY[code] || (words ? words.charAt(0).toUpperCase() + words.slice(1) + (/[.!?]$/.test(words) ? '' : '.') : undefined);
}

export function describeSearch(args, result) {
  const base = { icon: 'search', noun: ['search', 'searches'], failed: 'did not work', what: String(args?.query || '') };
  if (result.isError) return { ...base, why: whyOf(result.content) };
  let n;
  try { n = JSON.parse(result.content).results.length; } catch { return base; }
  return { ...base, where: n === 1 ? '1 result' : `${n} results` };
}

/** An address as words when the page gave no title: "/news/biggest-events/" is "Biggest events". */
function addressName(u) {
  const last = u.pathname.split('/').filter(Boolean).pop() || '';
  const name = last.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim();
  return /[a-z]{3}/i.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : '';
}

export function describeFetch(args, result) {
  const base = { icon: 'globe', noun: ['page', 'pages'], failed: 'could not be read' };
  let u;
  try { u = new URL(String(result.finalUrl || args?.url || '')); } catch { return { ...base, what: String(args?.url || ''), ...(result.isError ? { why: whyOf(result.content) } : {}) }; }
  const site = u.hostname.replace(/^www\./, '');
  return { ...base, what: String(result.title || '') || addressName(u) || site, where: site, ...(result.isError ? { why: whyOf(result.content) } : {}) };
}
