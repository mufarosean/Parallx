// toolArgumentCheck.ts: a tool call runs only when its arguments read as the
// tool declares them.
//
// A handler reads the keys it knows and turns the rest into defaults, so a
// call that is wrong still runs, as a different call: a filter written in the
// wrong place finds nothing, a mode the tool does not know becomes "replace
// everything", missing content writes an empty file. So a name the tool does
// not declare, a required argument left out, a wrong type and an unknown
// choice are errors, reported before anything runs, in words the model can
// act on: which argument, what was wrong, what the tool accepts.
//
// What can be read only one way is read that way ("5" for a number, "Append "
// for the choice append). null for an optional argument means "not given".
//
// Applied where a MODEL's call is dispatched (the turn runners), against the
// schema that turn offered. Code that invokes a tool directly is not a guess
// at an interface and is left alone.

import { carriesCutNote } from './cutMark.js';

interface ISchemaLike {
  readonly properties?: unknown;
  readonly additionalProperties?: unknown;
  readonly items?: unknown;
  readonly required?: unknown;
  readonly type?: unknown;
  readonly enum?: unknown;
  readonly anyOf?: unknown;
  readonly oneOf?: unknown;
  readonly allOf?: unknown;
  readonly nullable?: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The properties a schema declares, those of its `allOf` parts with them. */
function declaredProperties(schema: unknown): Record<string, unknown> | undefined {
  if (!isObject(schema)) return undefined;
  const { properties, allOf } = schema as ISchemaLike;
  const parts = Array.isArray(allOf) ? allOf.map(declaredProperties).filter(isObject) : [];
  if (!isObject(properties)) return parts.length > 0 ? Object.assign({}, ...parts) as Record<string, unknown> : undefined;
  return parts.length > 0 ? Object.assign({}, ...parts, properties) as Record<string, unknown> : properties;
}

/** Ways a schema admits names that its declared properties do not list. */
const OPENERS = ['patternProperties', '$ref', 'anyOf', 'oneOf', 'if', 'dependentSchemas'];

function takesOtherNames(schema: ISchemaLike): boolean {
  const extra = schema.additionalProperties;
  if (extra === true || isObject(extra)) return true;
  if (OPENERS.some((key) => (schema as Record<string, unknown>)[key] !== undefined)) return true;
  return Array.isArray(schema.allOf) && schema.allOf.some((part) => isObject(part) && takesOtherNames(part));
}

const has = (obj: Record<string, unknown>, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** `deck_name`, `deckName` and `DeckName` are one name written three ways. */
const foldName = (name: string): string => name.replace(/[_\-\s]/g, '').toLowerCase();

/**
 * The argument names a call carries that its tool does not declare.
 *
 * Empty when there is nothing to check against: a schema without declared
 * properties cannot tell "takes no arguments" from "never described them",
 * and a schema that allows additional properties takes free-form input.
 */
export function findUndeclaredArguments(parameters: unknown, args: Record<string, unknown> | undefined): string[] {
  const props = declaredProperties(parameters);
  if (!props || Object.keys(props).length === 0) return [];
  if (takesOtherNames(parameters as ISchemaLike)) return [];
  return Object.keys(args ?? {}).filter((key) => !has(props, key));
}

/** Where an undeclared name does live: a nested object, or a differently written top-level name. */
function placeFor(name: string, props: Record<string, unknown>): string | undefined {
  const owners: string[] = [];
  for (const [key, schema] of Object.entries(props)) {
    const nested = declaredProperties(schema) ?? declaredProperties((schema as ISchemaLike | undefined)?.items);
    if (nested && has(nested, name)) owners.push(key);
  }
  if (owners.length) return `"${name}" goes inside ${owners.map((o) => `"${o}"`).join(' or ')}.`;
  const folded = foldName(name);
  const twin = Object.keys(props).find((key) => foldName(key) === folded);
  return twin ? `Did you mean "${twin}"?` : undefined;
}

/**
 * The error a call with undeclared arguments gets back, or undefined when
 * every argument is declared.
 */
export function describeUndeclaredArguments(
  toolName: string,
  parameters: unknown,
  args: Record<string, unknown> | undefined,
): string | undefined {
  const unknown = findUndeclaredArguments(parameters, args);
  if (unknown.length === 0) return undefined;
  const props = declaredProperties(parameters) ?? {};
  const named = unknown.map((name) => `"${name}"`).join(', ');
  const places = unknown.map((name) => placeFor(name, props)).filter((p): p is string => !!p);
  return [
    `Tool "${toolName}" was not run: it has no argument ${named}.`,
    ...places,
    `It accepts: ${Object.keys(props).join(', ')}.`,
    'Call it again with only those.',
  ].join(' ');
}

// ── Reading the values ──────────────────────────────────────────────────────

/** Where a provider keeps argument text it could not parse, so the call fails instead of running with none. */
const UNREADABLE_KEY = '__unreadable_arguments__';

/**
 * A model's argument text as an object. Text that is not one JSON object
 * comes back marked: the check then refuses the call.
 */
export function parseToolArguments(json: string): Record<string, unknown> {
  if (!json.trim()) return {};
  try {
    const value = JSON.parse(json) as unknown;
    if (isObject(value)) return value;
  } catch { /* marked below */ }
  return { [UNREADABLE_KEY]: json.length > 400 ? `${json.slice(0, 200)} ... ${json.slice(-200)}` : json };
}

type JsonType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';
const TYPE_WORDS: Record<JsonType, string> = {
  string: 'text', number: 'a number', integer: 'a whole number', boolean: 'true or false', array: 'a list', object: 'an object', null: 'null',
};

function typesOf(schema: ISchemaLike): JsonType[] {
  const listed = Array.isArray(schema.type) ? schema.type : [schema.type];
  const known = listed.filter((t): t is JsonType => typeof t === 'string' && has(TYPE_WORDS, t));
  return known.length === 0 && declaredProperties(schema) ? ['object'] : known;
}

const alternativesOf = (schema: ISchemaLike): ISchemaLike[] =>
  [schema.anyOf, schema.oneOf].flatMap((list) => (Array.isArray(list) ? list : [])).filter(isObject);

function isType(type: JsonType, value: unknown): boolean {
  switch (type) {
    case 'null': return value === null;
    case 'array': return Array.isArray(value);
    case 'object': return isObject(value);
    case 'integer': return Number.isInteger(value);
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    default: return typeof value === type;
  }
}

/** The kinds of value a schema takes, whichever of its alternatives names them. */
function kindsOf(schema: ISchemaLike): JsonType[] {
  const alternatives = alternativesOf(schema);
  return alternatives.length > 0 ? alternatives.flatMap(kindsOf) : typesOf(schema);
}

/** The value as `type`, when it can only mean one thing; otherwise undefined. */
function readAs(type: JsonType, value: unknown, schema: ISchemaLike): unknown {
  if (type === 'string') return typeof value === 'number' || typeof value === 'boolean' ? String(value) : undefined;
  const items = type === 'array' && isObject(schema.items) ? kindsOf(schema.items) : [];
  if (type === 'array' && isObject(value) && items.includes('object')) return [value];
  if (type === 'array' && typeof value === 'number') return items.some((t) => t === 'string' || t === 'number' || t === 'integer') ? [value] : undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (type === 'number' || type === 'integer') {
    const n = /^[-+]?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
    return isType(type, n) ? n : undefined;
  }
  if (type === 'boolean') return /^true$/i.test(text) ? true : /^false$/i.test(text) ? false : undefined;
  if (type === 'array' || type === 'object') {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (isType(type, parsed)) return parsed;
    } catch { /* not JSON */ }
    return items.includes('string') && !text.startsWith('[') ? [value] : undefined;
  }
  return undefined;
}

/** Whether null is a value here rather than "not given": the schema names it, or says nothing about type. */
function allowsNull(schema: unknown): boolean {
  if (!isObject(schema)) return true;
  const s = schema as ISchemaLike;
  if (s.nullable === true || typesOf(s).includes('null')) return true;
  if (Array.isArray(s.enum)) return s.enum.includes(null);
  const alternatives = alternativesOf(s);
  if (alternatives.length > 0) return alternatives.some(allowsNull);
  return typesOf(s).length === 0;
}

const shown = (value: unknown): string => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 80 ? `${text.slice(0, 80)}...` : text;
};

const choices = (list: readonly unknown[]): string => list.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(', ');

function readValue(schema: unknown, value: unknown, at: string, problems: string[], open = false): unknown {
  if (!isObject(schema)) return value;
  const s = schema as ISchemaLike;
  if (value === null && allowsNull(s)) return null;

  const alternatives = alternativesOf(s);
  if (alternatives.length > 0) {
    let first: string[] | undefined;
    const fits = (alternative: ISchemaLike): boolean => {
      const kinds = kindsOf(alternative);
      return kinds.length === 0 || kinds.some((t) => isType(t, value));
    };
    // The kind the value already is; then a kind it can be read as, text last, since any number reads as text.
    const readable = alternatives.filter((a) => !fits(a)).sort((a, b) => Number(kindsOf(a).includes('string')) - Number(kindsOf(b).includes('string')));
    for (const alternative of [...alternatives.filter(fits), ...readable]) {
      const own: string[] = [];
      const read = readValue(alternative, value, at, own, open);
      if (own.length === 0) return read;
      if (fits(alternative)) first ??= own;
    }
    problems.push(...(first ?? [`"${at}" is ${shown(value)}; it must be ${[...new Set(alternatives.flatMap(kindsOf))].map((t) => TYPE_WORDS[t]).join(' or ')}`]));
    return value;
  }

  if (Array.isArray(s.enum) && s.enum.length > 0) {
    if (s.enum.includes(value)) return value;
    const folded = String(value).trim().toLowerCase();
    const same = typeof value === 'object' ? [] : s.enum.filter((e) => String(e).toLowerCase() === folded);
    if (same.length === 1) return same[0];
    problems.push(`"${at}" is ${shown(value)}; it must be one of: ${choices(s.enum)}`);
    return value;
  }

  const types = typesOf(s);
  let read = value;
  if (types.length > 0 && !types.some((t) => isType(t, value))) {
    const fits = types.map((t) => readAs(t, value, s)).find((v) => v !== undefined);
    if (fits === undefined) {
      problems.push(`"${at}" is ${shown(value)}; it must be ${types.map((t) => TYPE_WORDS[t]).join(' or ')}`);
      return value;
    }
    read = fits;
  }
  if (Array.isArray(read)) return read.map((item, i) => readValue(s.items, item, `${at}[${i}]`, problems, open));
  if (isObject(read)) return readObject(s, read, at, problems, open);
  return read;
}

function readObject(schema: ISchemaLike, value: Record<string, unknown>, at: string, problems: string[], open = false): Record<string, unknown> {
  const props = declaredProperties(schema);
  if (!props || Object.keys(props).length === 0) return value;
  const required = Array.isArray(schema.required) ? schema.required.filter((k): k is string => typeof k === 'string') : [];
  const prefix = at ? `${at}.` : '';
  const undeclared = open && schema.additionalProperties !== false ? [] : findUndeclaredArguments(schema, value);
  if (at && undeclared.length > 0) problems.push(`"${at}" has no ${undeclared.map((k) => `"${k}"`).join(', ')}; it accepts: ${Object.keys(props).join(', ')}`);

  const out: Record<string, unknown> = {};
  for (const [key, given] of Object.entries(value)) {
    if (!has(props, key)) { out[key] = given; continue; }
    const own = props[key] as ISchemaLike | undefined;
    if (given === undefined || (given === null && !allowsNull(own))) continue;
    if (given === '' && isObject(own)) {
      // Empty text is "" for a text argument; for any other kind it is an argument left out.
      const types = kindsOf(own);
      if (types.length > 0 && !types.includes('string')) continue;
      if (Array.isArray(own.enum) && !own.enum.includes('')) { if (!required.includes(key)) out[key] = given; continue; }
    }
    out[key] = readValue(own, given, `${prefix}${key}`, problems, open);
  }
  for (const key of required) {
    const own = props[key] as { readonly default?: unknown; readonly enum?: unknown } | undefined;
    if (has(out, key) || own?.default !== undefined) continue;
    problems.push(`"${prefix}${key}" is required and was not given${Array.isArray(own?.enum) ? ` (one of: ${choices(own.enum)})` : ''}`);
  }
  return out;
}

/**
 * A model's call read against the schema it was offered: the arguments to run
 * the tool with, or the error the model gets back instead.
 */
export function checkToolArguments(
  toolName: string,
  parameters: unknown,
  given: unknown,
  /**
   * The schema was written elsewhere (an MCP server): a name it does not list
   * is allowed there unless the schema closes the object, so it is passed on.
   */
  open = false,
): { readonly args: Record<string, unknown>; readonly problem?: undefined } | { readonly problem: string } {
  const args = typeof given === 'string' ? parseToolArguments(given) : given ?? {};
  if (!isObject(args)) return { problem: `Tool "${toolName}" was not run: its arguments must be one JSON object. Call it again.` };
  if (has(args, UNREADABLE_KEY)) {
    return { problem: `Tool "${toolName}" was not run: its arguments were not valid JSON (they may have been cut off). Write the whole call again${String(args[UNREADABLE_KEY]).length > 399 ? ', in smaller parts if it is long' : ''}.` };
  }
  if (carriesCutNote(args)) {
    return { problem: `Tool "${toolName}" was not run: its arguments contain the app's own note that text was cut out, so they do not hold the full text. Read the current content again, then send only the real text.` };
  }
  if (!isObject(parameters)) return { args };
  const undeclared = open && (parameters as ISchemaLike).additionalProperties !== false ? undefined : describeUndeclaredArguments(toolName, parameters, args);
  const problems: string[] = [];
  const read = readObject(parameters, args, '', problems, open);
  if (!undeclared && problems.length === 0) return { args: read };
  if (problems.length === 0) return { problem: undeclared! };
  const rest = `${problems.join('. ')}.`;
  return { problem: undeclared ? `${undeclared} Also: ${rest}` : `Tool "${toolName}" was not run: ${rest} Nothing was changed. Correct it and call it again.` };
}
