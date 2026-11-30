import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { moduleOf } from "@expressive/rpc/vite";

import { GENERATED } from "./project";

/** Prefix of a level's generated `Params` module - its tag follows. */
export const PARAMS = `/${GENERATED}/params/`;

export type Kind = "string" | "number" | "rest";

/** One key of a route's `Params` - `value` is the bare path's default, absent where the URL must supply it. */
export interface Key {
  name: string;
  kind: Kind;
  value?: string | number;
}

/** A route's `Params` declaration - its keys, and where its statement sits in the source. */
export interface Declared {
  keys: Key[];
  start: number;
  end: number;
}

type Node = { type: string; [key: string]: any };

const WRAPPED = new Set(["TSAsExpression", "TSSatisfiesExpression", "TSTypeAssertion", "TSNonNullExpression", "ParenthesizedExpression"]);

const unwrap = (node: Node): Node => (WRAPPED.has(node.type) ? unwrap(node.expression) : node);

const LITERAL = "an object literal - the build reads its keys and values from the source";

/** The `Params` a module declares, or `undefined` - throws, naming `name`, for any shape the build can't read. */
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

  keys.forEach(({ name: key, kind, value }, i) => {
    const last = i === keys.length - 1;

    if (kind === "rest" && !last) throw new Error(`${name}: Params.${key} is a rest param - it takes the rest of the path, so it comes last.`);
    if (i && value === undefined && kind !== "rest" && keys.slice(0, i).some(prior => prior.value !== undefined || prior.kind === "rest"))
      throw new Error(`${name}: Params.${key} is required after a default - only trailing params can have defaults, since a missing middle segment can't be told apart from a missing last one.`);
  });

  return keys;
}

function keyOf(name: string, key: string, value: Node): Key {
  if (value.type === "Literal" && typeof value.value == "string") return value.value ? { name: key, kind: "string", value: value.value } : { name: key, kind: "string" };
  if (value.type === "Literal" && typeof value.value == "number") return value.value ? { name: key, kind: "number", value: value.value } : { name: key, kind: "number" };
  if (value.type === "UnaryExpression" && value.operator === "-" && value.argument.type === "Literal" && typeof value.argument.value == "number") return { name: key, kind: "number", value: -value.argument.value };
  if (value.type === "ArrayExpression" && !value.elements.length) return { name: key, kind: "rest" };

  throw new Error(`${name}: Params.${key} must be a string, a number or \`[] as string[]\` (the rest of the path).`);
}

const EXT = [".tsx", ".ts", ".jsx", ".js"];

/** Where a module's imports of nothing but `Params` from a route under `appDir` point instead - that route's generated module. */
export function rebound(file: string, source: string, root: string, appDir: string): [number, number, string][] {
  const edits: [number, number, string][] = [];

  if (!/\bParams\b/.test(source)) return edits;

  for (const node of moduleOf(file, source).body as Node[]) {
    const only = node.type === "ImportDeclaration" && node.importKind !== "type" && node.specifiers.length &&
      node.specifiers.every((spec: Node) => spec.type === "ImportSpecifier" && spec.importKind !== "type" && (spec.imported.name ?? spec.imported.value) === "Params");

    if (!only) continue;

    const base = resolve(dirname(file), node.source.value);
    const target = [...EXT.map(ext => base + ext), ...EXT.map(ext => join(base, "index" + ext))].find(existsSync);

    if (!target?.startsWith(appDir + sep)) continue;

    const tag = relative(root, target).split(sep).join("/");

    if (declared(tag, target, readFileSync(target, "utf8"))) edits.push([node.source.start, node.source.end, JSON.stringify(PARAMS + tag)]);
  }

  return edits;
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

/** The module a level's `Params` import resolves to in the browser - getters bound to the route at `tag`. */
export function paramsModule(tag: string, keys: Key[]): string {
  const level = JSON.stringify({ tag, keys });
  const getters = keys.map(({ name }) => `  ${JSON.stringify(name)}: { enumerable: true, configurable: true, get: () => read(level, ${JSON.stringify(name)}) },`);

  return [
    `import { Route } from "@expressive/dev";`,
    "",
    `const read = Route[Symbol.for("@expressive/dev#params")];`,
    `export const level = import.meta.hot?.data?.level ?? {};`,
    `export const Params = import.meta.hot?.data?.Params ?? {};`,
    `Object.assign(level, ${level});`,
    "for (const key in Params) delete Params[key];",
    `Object.defineProperties(Params, {`,
    ...getters,
    "});",
    "if (import.meta.hot?.data) {",
    "  import.meta.hot.data.level = level;",
    "  import.meta.hot.data.Params = Params;",
    "  import.meta.hot.accept();",
    "}",
    "",
  ].join("\n");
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
