import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";

import { VERBS, type ApiRoute, type Exports } from "../server/api";
import { isClass as isClassNode, moduleOf, scanModule, type ErrorClass, type Sources, type Value } from "@expressive/rpc/vite";
import type { ESTree } from "vite";

import { declared, namesOf, segments, variants, type Key } from "./params";
import { scanExports } from "./scan";

const EXT = new Set([".ts", ".tsx", ".js", ".jsx"]);
const SKIP = /\.(test|spec)\.|\.d\.ts$/;

export interface ApiFile extends Omit<ApiRoute, "load"> {
  file: string;
  /** Its `Params` keys, and the names they match as. */
  params?: { keys: Key[]; names: string[] };
}

/** A bare-named module under `api/` - a helper its routes import, never a route. `path` is where it would serve as a leaf. */
export interface ApiHelper {
  name: string;
  file: string;
  path: string[];
}

const OTHER = `${VERBS.join(", ")}, a default, async functions or Error subclasses`;

const served = (name: string) => name === "default" || VERBS.includes(name);

const sync = (name: string) => `${name}() is not async - every call to it crosses the wire. Move helpers to a bare-named or _ file beside the route.`;

const notError = (name: string) => `${name} is a class but not an Error - only error classes reach the client.`;

const ticks = (names: string[]) => names.map(name => `\`${name}\``).join(", ");

const folderOf = (name: string) => (/\/\[[^/]*$/.test(name) ? "" : ` Move the verbs to ${name.replace(/\/\(?([^/()]+?)\)?(\.[jt]sx?)$/, "/$1/index$2")} and keep the calls here.`);

const besideOf = (name: string) => (/\/\[[^/]*\/index\.[jt]sx?$/.test(name) ? "" : ` Move the calls to ${name.replace(/\/([^/]+)\/index(\.[jt]sx?)$/, "/($1)$2")}.`);

/**
 * What is wrong with module `name`'s exports - `names` its runtime exports, `classDefault` whether its `default` is a class.
 * `declared` are the exports checked as calls and error classes elsewhere, `calls` the calls among them.
 */
export function problems(name: string, names: Iterable<string>, index: boolean, root: boolean, classDefault: boolean, declared: ReadonlySet<string> = new Set(), calls: string[] = []): string[] {
  const found: string[] = [];
  const all = [...names];
  const verbs = all.filter(name => VERBS.includes(name));
  const gate = all.includes("default");

  for (const key of all)
    if (!served(key) && !declared.has(key) && (key !== "Params" || (root && index)))
      found.push(root && index
        ? `\`${key}\` - api/index.ts's other exports are reserved; export only verbs and a default gate.`
        : `\`${key}\` is not a route export - export ${OTHER}, and move helpers to a bare-named file beside it, like helpers.ts.`);

  if (calls.length && all.includes("Params")) found.push("exports Params beside calls - calls live on static paths; take the value as an argument.");
  if (index && calls.length) found.push(`exports calls (${ticks(calls)}), but an index serves its folder's verbs and gate.${besideOf(name)}`);
  else if (calls.length && (gate || verbs.length)) found.push(`exports both verbs (${ticks(all.filter(served))}) and calls (${ticks(calls)}).${folderOf(name)}`);

  if (index && classDefault) found.push("A folder's default is its gate - a function, not a class: export default () => { Session.new() }");
  if (!index && gate && verbs.length) found.push("A default answers every method - export it or verbs, not both.");
  if (!gate && !verbs.length && !calls.length) found.push(`No handler - export ${VERBS.join(", ")}, a default or an async function.`);

  return found;
}

/** Throw if a loaded module breaks the route rules, naming its file. */
export function verifyApi({ name, index, path }: Omit<ApiRoute, "load">, exports: Exports): void {
  const root = !path.length;
  const declared = new Set(root && index ? [] : Object.keys(exports).filter(key => !served(key) && typeof exports[key] == "function"));
  const wrong: string[] = [];
  const calls: string[] = [];

  for (const key of declared)
    if (isClass(exports[key])) (exports[key] as Function).prototype instanceof Error || wrong.push(notError(key));
    else if (Object.prototype.toString.call(exports[key]) === "[object AsyncFunction]") calls.push(key);
    else wrong.push(sync(key));

  const found = [...problems(name, Object.keys(exports), index, root, isClass(exports.default), declared, calls), ...wrong];

  for (const key of [...VERBS, "default"]) if (key in exports && typeof exports[key] != "function") found.push(`\`${key}\` is not a function.`);

  if (found.length) throw new Error(`${name}: ${found.join(" ")}`);
}

const isClass = (value: unknown) => typeof value == "function" && /^class\b/.test(Function.prototype.toString.call(value));

const FUNCTION = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

const isFunction = (value: Value): value is ESTree.Function | ESTree.ArrowFunctionExpression => FUNCTION.has(value?.type ?? "");

/** A module's exports that serve HTTP - verbs and a default, re-exported by name too - with `*` for an `export *`, which may hold either. */
export function servedBy(file: string, source: string): string[] {
  const { exports, body } = moduleOf(file, source);
  const forwarded = body.flatMap(node =>
    node.type === "ExportAllDeclaration" && node.exportKind !== "type" ? ["*"] :
    node.type === "ExportNamedDeclaration" && node.source && node.exportKind !== "type"
      ? node.specifiers.filter(spec => spec.exportKind !== "type").map(({ exported }) => (exported.type === "Identifier" ? exported.name : String(exported.value)))
      : []);

  return [...exports.keys(), ...forwarded].filter(name => name === "*" || served(name));
}

/** A route module's calls and error classes, and what is wrong with its exports. */
export interface RouteScan {
  calls: string[];
  errors: ErrorClass[];
  problems: string[];
}

/** Classify a route's exports: verbs and a default serve HTTP, async functions are calls, Error subclasses cross to the client beside them. */
export async function scanCalls({ name, file, index, path }: Pick<ApiFile, "name" | "file" | "index" | "path">, source: string, sources: Sources, owned: (file: string) => boolean): Promise<RouteScan> {
  const { exports: names, classDefault } = await scanExports(source, file);
  const { exports } = moduleOf(file, source);
  const root = index && !path.length;
  const declared = new Set(root ? [] : [...names].filter(name => !served(name) && (isFunction(exports.get(name)) || isClassNode(exports.get(name)))));
  const plain = [...declared].filter(name => { const value = exports.get(name); return isFunction(value) && !value.async && !value.generator; });
  const { calls, errors, problems: wrong } = await scanModule(file, source, sources, owned, new Set([...declared].filter(name => !plain.includes(name))));
  const found = [...problems(name, names, index, root, !!classDefault, declared, calls), ...wrong, ...plain.map(sync)];
  const param = path.find(part => part.startsWith(":") || part === "*");

  if (param && calls.length)
    found.push(`${calls.map(call => `${call}()`).join(", ")} - a call can't sit under ${param === "*" ? "[...]" : `[${param.slice(1)}]`}, which it has no page URL to fill from; move it to a static path and take the value as an argument.`);

  return { calls, errors, problems: found };
}

/** Every module under `dir` - routes and helpers - with what is wrong with their names. */
export function scanApi(root: string, dir = join(root, "api")): { routes: ApiFile[]; helpers: ApiHelper[]; problems: string[] } {
  const routes: ApiFile[] = [];
  const helpers: ApiHelper[] = [];
  const found: string[] = [];
  const taken = new Map<string, ApiFile>();
  const name = (file: string) => relative(root, file).replaceAll("\\", "/");

  const paramsOf = (file: string, path: string[], index: boolean) => {
    try {
      const keys = declared(name(file), file, readFileSync(file, "utf8"))?.keys;

      if (!keys) return;
      if (index && keys.some(key => key.kind === "rest")) throw new Error(`${name(file)}: a rest param takes the rest of the path, leaving none for the routes below - declare it on a leaf.`);

      return { keys, names: namesOf(keys, new Set(path.filter(part => part.startsWith(":")).map(part => part.slice(1)))) };
    } catch (error) {
      found.push((error as Error).message);
    }
  };

  const each = (file: string, path: string[], index: boolean, params: ApiFile["params"]) => {
    if (!params) return add(file, path, index);

    const numeric = params.keys.flatMap((key, i) => (key.kind === "number" ? [params.names[i]] : []));

    for (const count of variants(params.keys)) add(file, [...path, ...segments(params.keys, params.names, count)], index, { params, ...(numeric.length && { numeric }) });
  };

  const add = (file: string, path: string[], index: boolean, extra?: Pick<ApiFile, "params" | "numeric">) => {
    const at = "/" + path.map(segment => (segment.startsWith(":") ? ":" : segment)).join("/");
    const other = taken.get(at);
    const route = { name: name(file), file, path, index, ...extra };

    if (!other) taken.set(at, route);
    else if (other.index === index) found.push(`${other.name} and ${route.name} serve the same path - keep one.`);
    else {
      const [folder, beside] = [route, other].sort((a, b) => +b.index - +a.index);
      const verbs = servedBy(beside.file, readFileSync(beside.file, "utf8"));

      if (verbs.length) found.push(`${beside.name} exports ${ticks(verbs)} beside ${folder.name} - a file beside its folder serves calls only. Move them to ${folder.name}.`);
    }

    routes.push(route);
  };

  (function walk(folder: string, path: string[]) {
    const params = new Set<string>();
    const entries = readdirSync(folder).sort();
    const index = entries.find(entry => EXT.has(extname(entry)) && basename(entry, extname(entry)) === "index" && !statSync(join(folder, entry)).isDirectory());
    const own = index ? paramsOf(join(folder, index), path, true) : undefined;
    const below = own ? [...path, ...segments(own.keys, own.names, own.keys.length)] : path;

    for (const entry of entries) {
      const full = join(folder, entry);
      const isDir = statSync(full).isDirectory();
      const ext = extname(entry);

      if (!isDir && (!EXT.has(ext) || SKIP.test(entry))) continue;

      const raw = isDir ? entry : basename(entry, ext);
      const leaf = isDir ? undefined : /^\((.+)\)$/.exec(raw)?.[1];
      const named = leaf ?? raw;
      const param = /^\[(.+)\]$/.exec(named)?.[1];
      const wrong =
        isDir && /^\(.*\)$/.test(raw) ? `api/ has no groups - name the folder ${raw.slice(1, -1)}/.` :
        raw === "()" ? `a leaf needs a name - (name)${ext}.` :
        leaf && /^[[(]/.test(leaf) ? `(name)${ext} takes a plain name - a param is [name]${ext}, the rest of a path [...]${ext}.` :
        /^[:*]/.test(named) ? `a name starting with : or * reads as a param - name a param [name], the rest of a path [...].` :
        param?.startsWith("...") && param !== "..." ? `[...] takes the rest of the path, unnamed - use [...] for a catch-all or [${param.slice(3)}] for one segment.` :
        param === "..." && isDir ? "[...] takes the rest of the path - make it a file, [...].ts." :
        undefined;

      if (wrong) {
        found.push(`${name(full)}: ${wrong}`);
        continue;
      }

      if (param === "...") {
        add(full, [...below, "*"], false);
        continue;
      }

      if (param) params.add(param);

      const segment = param ? `:${param}` : named;

      if (isDir) walk(full, [...below, segment]);
      else if (raw === "index") each(full, path, true, own);
      else if (leaf || param) each(full, [...below, segment], false, paramsOf(full, [...below, segment], false));
      else helpers.push({ name: name(full), file: full, path: [...below, raw] });
    }

    if (params.size > 1) found.push(`${name(folder)}/: one [param] per folder - ${[...params].map(param => `[${param}]`).join(" and ")} would take the same segment.`);
  })(dir, []);

  return { routes, helpers, problems: found };
}

/** A helper's name as a leaf - `api/store.ts` as `api/(store).ts`. */
export const leafOf = (name: string) => name.replace(/([^/]+)(\.[jt]sx?)$/, "($1)$2");

/** The helper a path would reach if it were a route. */
export function helperAt(helpers: ApiHelper[], segments: string[]): ApiHelper | undefined {
  return helpers.find(({ path }) => path.length === segments.length && path.every((segment, i) => segment.startsWith(":") || segment === segments[i]));
}

/** What is wrong with a helper - a function exported under a verb's name was meant as a route. */
export function helperProblems({ name, file }: ApiHelper, source: string): string[] {
  const { exports, errors } = moduleOf(file, source);

  if (errors.length) return [`${name}: ${errors[0]}`];

  const verbs = VERBS.filter(verb => isFunction(exports.get(verb)));

  return verbs.length ? [`${name}: exports ${verbs.join(", ")}, but a bare-named file is a helper, not a route - rename it ${leafOf(name)} to serve it.`] : [];
}

const STAR = "re-exports with `export *` - list the verbs by name: export { GET } from \"...\".";

/** What is wrong with the folder - its names, each route's exports, and helpers that export verb handlers. */
export async function apiErrors(root: string, sources: Sources, scanned?: (route: ApiFile, scan: RouteScan) => void): Promise<string[]> {
  const { routes, helpers, problems: found } = scanApi(root);
  const owned = (file: string) => routes.some(route => route.file === file);
  const classes = new Map<ApiFile, string[]>();

  for (const route of routes) {
    const source = readFileSync(route.file, "utf8");
    const star = moduleOf(route.file, source).body.some(node => node.type === "ExportAllDeclaration" && !node.exported && node.exportKind !== "type");
    const scan = await scanCalls(route, source, sources, owned);
    const wrong = scan.problems.map(problem => (star && problem.startsWith("No handler") ? STAR : problem));

    scanned?.(route, scan);

    for (const call of scan.calls) {
      const other = routes.find(({ path }) => path.join("/") === [...route.path, call].join("/"));
      if (other) wrong.push(`${call}() matches the route ${other.name} - rename one.`);
    }

    classes.set(route, scan.errors.map(({ name }) => name));

    if (wrong.length) found.push(`${route.name}: ${wrong.join(" ")}`);
  }

  for (const [route, names] of classes)
    for (const [index, taken] of classes)
      if (index.index && !route.index && index.path.join("/") === route.path.join("/"))
        for (const name of names.filter(name => taken.includes(name)))
          found.push(`${route.name}: \`${name}\` is also exported by ${index.name}, and both would cross as /api/${route.path.join("/")}#${name} - rename one.`);

  for (const helper of helpers) found.push(...helperProblems(helper, readFileSync(helper.file, "utf8")));

  return found;
}

const RESERVED: Record<string, (entry: string) => boolean> = {
  app: entry => /^(api|\(api\)(\.[jt]sx?)?)$/.test(entry),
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
