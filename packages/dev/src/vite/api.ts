import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";

import { VERBS, type ApiRoute, type Exports } from "../server/api";
import { isClass as isClassNode, moduleOf, scanModule, type ErrorClass, type Exposed, type Sources, type Value } from "@expressive/rpc/vite";
import type { ESTree } from "vite";

import { renamed, routeOf, skipped } from "./names";
import { declared, namesOf, segments, variants, type Key } from "./params";
import { scanExports } from "./scan";

const EXT = new Set([".ts", ".tsx", ".js", ".jsx"]);

export interface ApiFile extends Omit<ApiRoute, "load"> {
  file: string;
  /** Its `Params` keys, and the names they match as. */
  params?: { keys: Key[]; names: string[] };
}

type Kind = ApiRoute["kind"];

const verbList = `${VERBS.join(", ")} or a default`;

const served = (name: string) => name === "default" || VERBS.includes(name);

const notError = (name: string) => `${name} is a class but not an Error - only error classes reach the client.`;

const ticks = (names: string[]) => names.map(name => `\`${name}\``).join(", ");

const routeFor = (name: string) => name.replace(/([^/]+)(\.[jt]sx?)$/, "($1)$2");

const callsFor = (name: string) => name.replace(/\/index(\.[jt]sx?)$/, "$1").replace(/\(([^/]+)\)(\.[jt]sx?)$/, "$1$2");

/**
 * What is wrong with module `name`'s exports, for its kind - `names` its runtime exports, `classDefault` whether its `default` is a class.
 * `declared` are the exports checked elsewhere - its classes - and `calls` its async functions. A plain module is code: only verbs there fail.
 */
export function problems(name: string, names: Iterable<string>, kind: Kind, root: boolean, classDefault: boolean, declared: ReadonlySet<string> = new Set(), calls: string[] = []): string[] {
  const found: string[] = [];
  const all = [...names];
  const verbs = all.filter(key => VERBS.includes(key));
  const gate = all.includes("default");
  const params = all.includes("Params");
  const moved = calls.length ? ` Move the calls to ${callsFor(name)}.` : "";
  const other = all.filter(key => !served(key) && key !== "Params" && !calls.includes(key) && !declared.has(key));

  if (kind === "gate") {
    if (verbs.length) found.push(`exports ${ticks(verbs)}, but an index only gates its folder - serve them from a route named for it: ${root ? "api/(<name>).ts" : routeFor(callsFor(name))}.`);
    if (calls.length) found.push(`exports calls (${ticks(calls)}), but an index only gates its folder.${root ? "" : moved}`);
    if (root && params) found.push("exports Params, but api/ has no root param - declare it on a folder's index.");
    if (classDefault) found.push("A folder's default is its gate - a function, not a class: export default () => { Session.new() }");
    if (!gate && !params && !verbs.length && !calls.length) found.push("No gate - export default () => { ... }.");
  }

  if (kind === "route") {
    if (calls.length) found.push(`exports calls (${ticks(calls)}), but a route serves HTTP.${moved}`);
    if (gate && verbs.length) found.push("A default answers every method - export it or verbs, not both.");
    if (!gate && !verbs.length) found.push(`No handler - export ${verbList}.`);
  }

  if (kind === "call") {
    if (verbs.length) found.push(`exports ${ticks(verbs)}, but a plain module is code, never served - a route is named (name): move them to ${routeFor(name)}.`);

    return found;
  }

  for (const key of other) found.push(`\`${key}\` is not ${kind === "gate" ? "a gate" : "a route"} export - move helpers to a plain module beside it, like helpers.ts.`);

  return found;
}

/** Throw if a loaded module breaks the rules for its kind, naming its file. */
export function verifyApi({ name, kind, path }: Omit<ApiRoute, "load">, exports: Exports): void {
  const declared = new Set<string>();
  const wrong: string[] = [];
  const calls: string[] = [];

  for (const key of Object.keys(exports).filter(key => !served(key) && typeof exports[key] == "function")) {
    const value = exports[key] as Function;

    if (isClass(value)) {
      declared.add(key);
      if (kind !== "call" && !(value.prototype instanceof Error)) wrong.push(notError(key));
    } else if (Object.prototype.toString.call(value) === "[object AsyncFunction]") calls.push(key);
  }

  const found = [...problems(name, Object.keys(exports), kind, !path.length, isClass(exports.default), declared, calls), ...wrong];

  for (const key of [...VERBS, "default"]) if (key in exports && typeof exports[key] != "function") found.push(`\`${key}\` is not a function.`);

  if (found.length) throw new Error(`${name}: ${found.join(" ")}`);
}

const isClass = (value: unknown) => typeof value == "function" && /^class\b/.test(Function.prototype.toString.call(value));

const FUNCTION = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

const isFunction = (value: Value): value is ESTree.Function | ESTree.ArrowFunctionExpression => FUNCTION.has(value?.type ?? "");

/** A call module's calls and error classes, and what is wrong with a module's exports. */
export interface RouteScan {
  calls: string[];
  signatures: Exposed["signatures"];
  errors: ErrorClass[];
  problems: string[];
  named?: Record<string, string[]>;
  types?: string[];
  forwarded?: string[];
}

/** Classify a module's exports: verbs and a default serve HTTP, async functions are calls, Error subclasses cross to the client beside them. */
export async function scanCalls({ name, file, kind, path }: Pick<ApiFile, "name" | "file" | "kind" | "path">, source: string, sources: Sources, owned: (file: string) => boolean): Promise<RouteScan> {
  const { exports: names, classDefault } = await scanExports(source, file);
  const { exports, body } = moduleOf(file, source);
  const declared = [...names].filter(key => !served(key) && (isFunction(exports.get(key)) || isClassNode(exports.get(key))));
  const plain = declared.filter(key => { const value = exports.get(key); return isFunction(value) && !value.async && !value.generator; });
  const only = declared.filter(key => (kind === "call" ? isFunction(exports.get(key)) && (exports.get(key) as ESTree.Function).async : !plain.includes(key)));
  const { calls, signatures, errors, problems: wrong } = await scanModule(file, source, sources, owned, new Set(only));
  const handled = new Set(declared.filter(key => isClassNode(exports.get(key))));

  const found = problems(name, names, kind, !path.length, !!classDefault, handled, calls);

  if (kind !== "call") return { calls: [], signatures, errors, problems: [...found, ...wrong] };

  const owners = [...only].sort((a, b) => b.length - a.length);
  const ownerOf = (problem: string) => owners.find(key => problem.startsWith(`${key}(`) || problem.startsWith(`"${key}"`));
  const named: Record<string, string[]> = {};

  for (const problem of wrong) {
    const owner = ownerOf(problem);

    if (owner) (named[owner] ??= []).push(problem);
    else found.push(problem);
  }

  return { calls, signatures, errors, problems: found, named, ...exportedElsewhere(body, names) };
}

/** A module's export names that never reach it as values: type-only ones, less any `values` also exports, and ones re-exported from another module. */
function exportedElsewhere(body: ReturnType<typeof moduleOf>["body"], values: string[]) {
  const types: string[] = [];
  const forwarded: string[] = [];

  for (const node of body) {
    if (node.type !== "ExportNamedDeclaration") continue;

    const type = node.exportKind === "type";

    if (node.declaration) {
      const { declaration } = node;

      if (declaration.type === "TSTypeAliasDeclaration" || declaration.type === "TSInterfaceDeclaration") types.push(declaration.id.name);
      continue;
    }

    for (const spec of node.specifiers) (type || spec.exportKind === "type" ? types : node.source ? forwarded : []).push(spec.exported.type === "Identifier" ? spec.exported.name : String(spec.exported.value));
  }

  return { types: types.filter(name => !values.includes(name)), forwarded };
}

/** Every module under `dir` - gates, routes and calls - with what is wrong with their names. */
export function scanApi(root: string, dir = join(root, "api")): { routes: ApiFile[]; problems: string[] } {
  const routes: ApiFile[] = [];
  const found: string[] = [];
  const taken = new Map<string, ApiFile>();
  const name = (file: string) => relative(root, file).replaceAll("\\", "/");

  const paramsOf = (file: string, path: string[], index: boolean) => {
    try {
      const keys = declared(name(file), file, readFileSync(file, "utf8"))?.keys;

      if (!keys) return;
      if (index && keys.some(key => key.kind === "rest")) throw new Error(`${name(file)}: a rest param takes the rest of the path, leaving none for the routes below - declare it on a route.`);

      return { keys, names: namesOf(keys, new Set(path.filter(part => part.startsWith(":")).map(part => part.slice(1)))) };
    } catch (error) {
      found.push((error as Error).message);
    }
  };

  const each = (file: string, path: string[], kind: Kind, params: ApiFile["params"]) => {
    if (!params) return add(file, path, kind);

    const numeric = params.keys.flatMap((key, i) => (key.kind === "number" ? [params.names[i]] : []));

    for (const count of variants(params.keys)) add(file, [...path, ...segments(params.keys, params.names, count)], kind, { params, ...(numeric.length && { numeric }) });
  };

  const add = (file: string, path: string[], kind: Kind, extra?: Pick<ApiFile, "params" | "numeric">) => {
    const at = kind + " /" + path.map(segment => (segment.startsWith(":") ? ":" : segment)).join("/");
    const other = taken.get(at);
    const route = { name: name(file), file, path, kind, ...extra };

    if (other) found.push(`${other.name} and ${route.name} serve the same path - keep one.`);
    else taken.set(at, route);

    routes.push(route);
  };

  (function walk(folder: string, path: string[]) {
    const entries = readdirSync(folder).sort();
    const index = entries.find(entry => EXT.has(extname(entry)) && basename(entry, extname(entry)) === "index" && !statSync(join(folder, entry)).isDirectory());
    const own = index ? paramsOf(join(folder, index), path, true) : undefined;
    const below = own ? [...path, ...segments(own.keys, own.names, own.keys.length)] : path;

    for (const entry of entries) {
      const full = join(folder, entry);
      const isDir = statSync(full).isDirectory();
      const ext = extname(entry);

      if ((!isDir && !EXT.has(ext)) || skipped(entry, isDir)) continue;

      const wrong = renamed(entry, isDir, true, !path.length);
      const raw = isDir ? entry : basename(entry, ext);
      const segment = routeOf(entry, isDir);

      if (wrong) found.push(`${name(full)}: ${wrong}`);
      else if (isDir) walk(full, [...below, raw]);
      else if (raw === "index") each(full, path, "gate", own);
      else if (segment) each(full, [...below, segment], "route", paramsOf(full, [...below, segment], false));
      else add(full, [...below, raw], "call");
    }
  })(dir, []);

  return { routes, problems: found };
}

const STAR = "re-exports with `export *` - list the verbs by name: export { GET } from \"...\".";

/** What is wrong with the folder - its names and each module's exports. */
export async function apiErrors(root: string, sources: Sources, scanned?: (route: ApiFile, scan: RouteScan) => void): Promise<string[]> {
  const { routes, problems: found } = scanApi(root);
  const owned = (file: string) => routes.some(route => route.file === file);
  const classes = new Map<ApiFile, string[]>();

  for (const route of routes) {
    const source = readFileSync(route.file, "utf8");
    const scan = await scanCalls(route, source, sources, owned).catch(error => (route.kind === "call" ? undefined : Promise.reject(error)));

    if (!scan) continue;

    const star = moduleOf(route.file, source).body.some(node => node.type === "ExportAllDeclaration" && !node.exported && node.exportKind !== "type");
    const wrong = scan.problems.map(problem => (star && problem.startsWith("No handler") ? STAR : problem));

    scanned?.(route, scan);

    if (route.kind !== "call") classes.set(route, scan.errors.map(({ name }) => name));

    if (wrong.length) found.push(`${route.name}: ${wrong.join(" ")}`);
  }

  for (const [route, names] of classes)
    for (const [other, taken] of classes)
      if (other.name < route.name && other.path.join("/") === route.path.join("/"))
        for (const name of names.filter(name => taken.includes(name)))
          found.push(crossing(route, other, name));

  return found;
}

const crossing = (route: ApiFile, other: Pick<ApiFile, "name">, name: string) =>
  `${route.name}: \`${name}\` is also exported by ${other.name}, and both would cross as /api/${route.path.join("/")}#${name} - rename one.`;

/**
 * What is wrong with the client importing `names` from plain module `route` - `"*"` for the whole module.
 * `beside` are the gates and routes on its path, with the error classes each exports.
 */
export function importErrors(route: ApiFile, names: string[] | "*", scan: RouteScan, routes: ApiFile[], beside: [ApiFile, string[]][]): string[] {
  const errors = scan.errors.map(({ name }) => name);
  const found = [...scan.problems];
  const named = scan.named ?? {};
  const taken = (names === "*" ? [...scan.calls, ...errors, ...Object.keys(named)] : names).filter(name => !scan.types?.includes(name));
  const calls = taken.filter(name => scan.calls.includes(name));

  for (const name of taken)
    if (named[name]) found.push(...named[name]);
    else if (scan.forwarded?.includes(name)) found.push(`\`${name}\` is re-exported from another module - a call is declared in the module the client imports it from.`);
    else if (!calls.includes(name) && !errors.includes(name)) found.push(`\`${name}\` is not a call - the client imports only async functions, Error classes and types from a plain module.`);

  if (calls.length && route.path.some(part => part.startsWith(":")))
    found.push(`${calls.map(call => `${call}()`).join(", ")} - a call can't sit below a folder with Params, which it has no page URL to fill from; move it to a static path and take the value as an argument.`);

  for (const call of calls) {
    const other = routes.find(({ kind, path }) => kind === "route" && path.join("/") === [...route.path, call].join("/"));
    if (other) found.push(`${call}() matches the route ${other.name} - rename one.`);
  }

  for (const [other, classes] of beside)
    for (const name of taken.filter(name => errors.includes(name) && classes.includes(name))) found.push(crossing(route, other, name).slice(route.name.length + 2));

  return found;
}

const RESERVED: Record<string, (entry: string) => boolean> = {
  app: entry => /^api(\.[jt]sx?)?$/.test(entry),
  public: entry => entry === "api",
};

/** Paths that would serve `/api` beside an `api/` folder, in any case. */
export function reservedApi(root: string): string[] {
  if (!existsSync(join(root, "api"))) return [];

  return Object.entries(RESERVED).flatMap(([dir, reserved]) =>
    (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).sort() : [])
      .filter(entry => reserved(entry.toLowerCase()))
      .map(entry => `${dir}/${entry} would serve /api, which belongs to the api/ folder - move it.`));
}
