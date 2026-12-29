/**
 * The wire's values: JSON, plus what JSON loses, as one-key tagged objects -
 * `{ "$date": iso }`, `{ "$bigint": digits }`, `{ "$number": "NaN" }`, `{ "$map": [[k, v]] }`,
 * `{ "$set": [v] }`, `{ "$binary": base64 }` and, in an array, `{ "$undefined": 1 }`.
 * An instance the server sends, of a class it serves, goes as `{ "$class": [value, address] }` - `value` is what its `toJSON` gives.
 * A plain object whose only key is a tag goes as `{ "$escape": object }`, so data never reads as a tag.
 * Anything else encodes as `JSON.stringify` would: `toJSON` first, own enumerable keys, `undefined` properties dropped.
 */

const TAGS = new Set(["$date", "$bigint", "$number", "$map", "$set", "$binary", "$undefined", "$class", "$escape"]);

/** The addresses the class of `value` is served at, if any. */
export type Named = (value: object) => string[] | undefined;
/** Makes of `value` an instance of the class served at one of `addresses`. */
export type Read = (value: unknown, addresses: string[]) => unknown;

export function encode(value: unknown, named?: Named): unknown {
  return into(value, new Set(), named);
}

function into(value: unknown, seen: Set<object>, named?: Named): unknown {
  switch (typeof value) {
    case "bigint":
      return { $bigint: value.toString() };
    case "number":
      return Number.isFinite(value) ? value : { $number: String(value) };
    case "object":
      break;
    default:
      return value;
  }

  if (value === null) return null;
  if (value instanceof Date) return { $date: Number.isNaN(value.getTime()) ? null : value.toISOString() };
  if (value instanceof Uint8Array) return { $binary: toBase64(value) };
  if (value instanceof ArrayBuffer) return { $binary: toBase64(new Uint8Array(value)) };

  if (seen.has(value)) throw new TypeError("Cannot send a circular structure.");
  seen.add(value);

  try {
    if (Array.isArray(value)) return value.map(item => (item === undefined ? { $undefined: 1 } : unlisted(item) ? null : into(item, seen, named)));
    if (value instanceof Map) return { $map: [...value].map(([key, item]) => [into(key, seen, named), into(item, seen, named)]) };
    if (value instanceof Set) return { $set: [...value].map(item => into(item, seen, named)) };

    const json = (value as { toJSON?: () => unknown }).toJSON;

    if (typeof json == "function") {
      const at = named?.(value);
      const sent = into(json.call(value), seen, named);

      return at ? { $class: [sent, ...at] } : sent;
    }

    const out: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) if (item !== undefined && !unlisted(item)) own(out, key, into(item, seen, named));

    const keys = Object.keys(out);

    return keys.length === 1 && TAGS.has(keys[0]) ? { $escape: out } : out;
  } finally {
    seen.delete(value);
  }
}

/** What JSON leaves out of an object and nulls in an array. */
const unlisted = (value: unknown) => typeof value == "function" || typeof value == "symbol";

/** Set `key` as an own property - `__proto__` too, never the prototype. */
const own = (out: Record<string, unknown>, key: string, value: unknown) =>
  Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });

export function decode(value: unknown, read?: Read): unknown {
  const each = (item: unknown) => decode(item, read);

  if (Array.isArray(value)) return value.map(each);
  if (value === null || typeof value != "object") return value;

  const keys = Object.keys(value);
  const record = value as Record<string, unknown>;

  if (keys.length === 1 && TAGS.has(keys[0])) {
    const [tag] = keys;
    const inner = record[tag];

    switch (tag) {
      case "$date":
        return new Date(inner === null ? NaN : (inner as string));
      case "$bigint":
        return BigInt(inner as string);
      case "$number":
        return Number(inner);
      case "$map":
        return new Map((inner as [unknown, unknown][]).map(([key, item]) => [each(key), each(item)]));
      case "$set":
        return new Set((inner as unknown[]).map(each));
      case "$binary":
        return fromBase64(inner as string);
      case "$undefined":
        return undefined;
      case "$class": {
        const [sent, ...addresses] = inner as [unknown, ...string[]];

        if (!read) throw new TypeError("Cannot take an instance of a class.");

        return read(each(sent), addresses);
      }
      default:
        return entries(inner as Record<string, unknown>, each);
    }
  }

  return entries(record, each);
}

function entries(record: Record<string, unknown>, each: (item: unknown) => unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  for (const key of Object.keys(record)) own(out, key, each(record[key]));

  return out;
}

export const stringify = (value: unknown, named?: Named): string => JSON.stringify(encode(value, named));

export const parse = (text: string, read?: Read): unknown => decode(JSON.parse(text), read);

function toBase64(bytes: Uint8Array): string {
  let text = "";

  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));

  return btoa(text);
}

function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);

  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

  return bytes;
}
