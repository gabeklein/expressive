import { moduleOf } from "@expressive/rpc/vite";

export type Kind = "string" | "number" | "rest";

/** One key of a route's params - `value` is the bare path's default, absent where the URL must supply it. */
export interface Key {
  name: string;
  kind: Kind;
  value?: string | number;
}

/** An `api/` module's `Params` declaration - its keys, and where its statement sits in the source. */
export interface Declared {
  keys: Key[];
  start: number;
  end: number;
}

type Node = { type: string; [key: string]: any };

const WRAPPED = new Set(["TSAsExpression", "TSSatisfiesExpression", "TSTypeAssertion", "TSNonNullExpression", "ParenthesizedExpression"]);

const unwrap = (node: Node): Node => (WRAPPED.has(node.type) ? unwrap(node.expression) : node);

const LITERAL = "an object literal - the build reads its keys and values from the source";

/** The `Params` an `api/` route or gate declares, or `undefined` - throws, naming `name`, for any shape the build can't read. An `app/` route declares a `params` field instead, read by `paramKeys`. */
export function declared(name: string, file: string, source: string): Declared | undefined {
  if (!/\bParams\b/.test(source)) return;

  const { body, exports } = moduleOf(file, source);

  if (!exports.has("Params")) return;

  for (const node of body as Node[]) {
    const decl = node.type === "ExportNamedDeclaration" ? node.declaration : undefined;
    const found = decl?.type === "VariableDeclaration" && decl.declarations.find((one: Node) => one.id.type === "Identifier" && one.id.name === "Params");

    if (!found) continue;
    if (decl.kind !== "const" || decl.declarations.length > 1) throw new Error(`${name}: declare Params alone - export const Params = { … }.`);

    return { keys: keysOf(name, found.init && unwrap(found.init)), start: node.start, end: node.end };
  }

  throw new Error(`${name}: Params must be ${LITERAL} - export const Params = { … }.`);
}

function keysOf(name: string, init: Node | undefined): Key[] {
  if (init?.type !== "ObjectExpression") throw new Error(`${name}: Params must be ${LITERAL}.`);

  const keys = (init.properties as Node[]).map(prop => {
    if (prop.type !== "Property") throw new Error(`${name}: Params can't spread - list each key in ${LITERAL}.`);
    if (prop.computed || prop.kind !== "init" || prop.method) throw new Error(`${name}: Params keys are plain names - a computed key or method can't be read at build.`);

    const key = prop.key.type === "Identifier" ? prop.key.name : String(prop.key.value);

    return keyOf(name, key, unwrap(prop.value));
  });

  return ordered(name, "Params", keys);
}

/** Keys in a valid order - a rest last, no required key after a default. */
function ordered(name: string, field: string, keys: Key[]): Key[] {
  keys.forEach(({ name: key, kind, value }, i) => {
    const last = i === keys.length - 1;

    if (kind === "rest" && !last) throw new Error(`${name}: ${field}.${key} is a rest param - it takes the rest of the path, so it comes last.`);
    if (i && value === undefined && kind !== "rest" && keys.slice(0, i).some(prior => prior.value !== undefined || prior.kind === "rest"))
      throw new Error(`${name}: ${field}.${key} is required after a default - only trailing params can have defaults, since a missing middle segment can't be told apart from a missing last one.`);
  });

  return keys;
}

/** A route class's `params`, read from a sample instance - throws, naming `name`, for a value it can't route. */
export function paramKeys(name: string, params: unknown): Key[] {
  if (!params || typeof params != "object" || Array.isArray(params) || Object.getPrototypeOf(params) !== Object.prototype)
    throw new Error(`${name}: params must be a plain object - params = { id: "" }.`);

  const keys = Object.entries(params).map(([key, value]): Key => {
    if (typeof value == "string" || (typeof value == "number" && Number.isFinite(value))) {
      const kind = typeof value as "string" | "number";
      return value ? { name: key, kind, value } : { name: key, kind };
    }

    if (Array.isArray(value) && !value.length) return { name: key, kind: "rest" };

    throw new Error(`${name}: params.${key} must be a string, a number or \`[] as string[]\` (the rest of the path).`);
  });

  return ordered(name, "params", keys);
}

function keyOf(name: string, key: string, value: Node): Key {
  if (value.type === "Literal" && typeof value.value == "string") return value.value ? { name: key, kind: "string", value: value.value } : { name: key, kind: "string" };
  if (value.type === "Literal" && typeof value.value == "number") return value.value ? { name: key, kind: "number", value: value.value } : { name: key, kind: "number" };
  if (value.type === "UnaryExpression" && value.operator === "-" && value.argument.type === "Literal" && typeof value.argument.value == "number") return { name: key, kind: "number", value: -value.argument.value };
  if (value.type === "ArrayExpression" && !value.elements.length) return { name: key, kind: "rest" };

  throw new Error(`${name}: Params.${key} must be a string, a number or \`[] as string[]\` (the rest of the path).`);
}

/** Whether a key must come from the URL. */
export const required = (key: Key) => key.value === undefined && key.kind !== "rest";

/**
 * The paths a level serves, as counts of its keys - the bare path through the full one.
 * A rest key matches no segments too, so the count without it is dropped.
 */
export function variants(keys: Key[]): number[] {
  const first = keys.filter(required).length;
  const rest = keys.at(-1)?.kind === "rest";
  const counts: number[] = [];

  for (let count = first; count <= keys.length; count++)
    if (!rest || count !== keys.length - 1) counts.push(count);

  return counts;
}

/** Router segments for the first `count` keys, under the names they match as. */
export const segments = (keys: Key[], names: string[], count: number) => keys.slice(0, count).map((key, i) => (key.kind === "rest" ? "*" : `:${names[i]}`));

/** Names for `keys` that no ancestor's param already took. */
export function namesOf(keys: Key[], taken: Set<string>): string[] {
  return keys.map(({ name }) => {
    let param = name;

    for (let n = 1; taken.has(param); n++) param = `${name}~${n}`;

    taken.add(param);
    return param;
  });
}

/** `Params` for an `api/` verb module, read from the request in progress - `params` are the names its keys match as. */
export function apiParams(keys: Key[], params: string[]): string {
  const getters = keys.map(({ name, kind, value }, i) => {
    const raw = `__params.get().params[${JSON.stringify(kind === "rest" ? "*" : params[i])}]`;
    const read =
      kind === "rest" ? `(raw ? raw.split("/") : [])` :
      kind === "number" ? `(raw === undefined ? ${JSON.stringify(value)} : Number(raw))` :
      `(raw ?? ${JSON.stringify(value)})`;

    return `  ${JSON.stringify(name)}: { enumerable: true, get() { const raw = ${raw}; return ${read}; } },`;
  });

  return [
    `import { Current as __params } from "@expressive/dev/server";`,
    `export const Params = Object.defineProperties({}, {`,
    ...getters,
    "});",
  ].join("\n");
}
