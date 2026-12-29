// tag-tool.js: what the AI asked of the photo tagging tool, read before
// anything is queued. Tagging takes the machine's time and fills Tag Review,
// so a call that cannot be read queues nothing: photo ids never turn into
// "the untagged photos", and an unknown word never into a default.

export const TAG_TOOL_LIMIT = { usual: 50, most: 1000 };

const given = (v) => v !== undefined && v !== null && v !== '';

function choice(v, name, allowed, fallback) {
  if (!given(v)) return { value: fallback };
  const hit = allowed.find((a) => a === String(v).trim().toLowerCase());
  return hit ? { value: hit } : { problem: `${name} must be one of ${allowed.join(', ')}; got ${JSON.stringify(v)}.` };
}

/** `{ scope, mode, ids, limit, countOnly }`, or `{ problem }` in words. Ids given with no scope are the scope. */
export function readTagRequest(args) {
  const a = args || {};
  const list = given(a.photoIds) ? (Array.isArray(a.photoIds) ? a.photoIds : [a.photoIds]) : [];
  const ids = [];
  for (const v of list) {
    if (!/^\s*[1-9]\d*\s*$/.test(String(v))) return { problem: `photoIds must be photo ids, such as [12, 13]; got ${JSON.stringify(v)}.` };
    if (!ids.includes(Number(v))) ids.push(Number(v));
  }
  const scope = choice(a.scope, 'scope', ['untagged', 'tagged', 'photos'], ids.length ? 'photos' : 'untagged');
  if (scope.problem) return scope;
  if (scope.value === 'photos' && !ids.length) return { problem: 'photoIds is required when scope is "photos".' };
  if (scope.value !== 'photos' && ids.length) return { problem: `photoIds goes with scope "photos", not "${scope.value}": leave one of them out.` };
  const mode = choice(a.mode, 'mode', ['add', 'retag'], 'add');
  if (mode.problem) return mode;
  const countOnly = choice(a.countOnly, 'countOnly', ['true', 'false'], 'false');
  if (countOnly.problem) return countOnly;
  let limit = TAG_TOOL_LIMIT.usual;
  if (given(a.limit)) {
    limit = Number(a.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > TAG_TOOL_LIMIT.most) return { problem: `limit must be a whole number from 1 to ${TAG_TOOL_LIMIT.most}; got ${JSON.stringify(a.limit)}.` };
  }
  return { scope: scope.value, mode: mode.value, ids, limit, countOnly: countOnly.value === 'true' };
}
