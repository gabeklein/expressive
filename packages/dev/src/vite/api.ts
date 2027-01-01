import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";

import { VERBS, type ApiRoute, type Exports } from "../server/api";
import { kebab } from "@expressive/rpc/protocol";
import { isClass as classNode, moduleOf, scanModule, type ErrorClass, type Exposed, type ClientClass, type Sources, type Value } from "@expressive/rpc/vite";
import { parseSync, type ESTree } from "vite";

import { MODULE, paramOf, renamed, routeOf, skipped } from "./names";
import { hasPages, resolveProject } from "./project";
import { scanExports } from "./scan";

export interface ApiFile extends Omit<ApiRoute, "load"> {
  file: string;
}

type Kind = ApiRoute["kind"];

const verbList = `${VERBS.join(", ")} or a default`;

const served = (name: string) => name === "default" || VERBS.includes(name);

const NEAR = [...VERBS, "HEAD", "default"];

const STALE = "export const Params is gone - a param is a [name] folder or file on the path, api/photo/[id].ts, and its handlers and gates read it on this: export function GET(this: { id: string }).";

const INDEX = /(^|\/)index\.[^/.]+$/;

const NO_GATE = "Has no gate - an index is its folder's gate, export default () => { ... }. Without one it may hold only calls and classes for the app's pages.";

const ticks = (names: string[]) => names.map(name => `\`${name}\``).join(", ");

const routeFor = (name: string) => name.replace(/([^/]+)(\.[jt]sx?)$/, "($1)$2");

const callsFor = (name: string) => name.replace(/\/index(\.[jt]sx?)$/, "$1").replace(/\(([^/]+)\)(\.[jt]sx?)$/, "$1$2");

/** What is wrong with module `name`'s exports, for its kind - `names` its runtime exports, `classDefault` whether its `default` is a class. Only the served names are checked: a module exports anything else for the server's own use. */
export function problems(name: string, names: Iterable<string>, kind: Kind, root: boolean, classDefault: boolean): string[] {
  const found: string[] = [];
  const all = [...names];
  const verbs = all.filter(key => VERBS.includes(key));
  const gate = all.includes("default");
  const index = INDEX.test(name);

  if ((kind !== "call" || index) && all.includes("Params")) found.push(STALE);
  if (index && verbs.length) found.push(`exports ${ticks(verbs)}, but an index doesn't serve its folder's own path - serve them from a route named for it: ${root ? "api/(<name>).ts" : routeFor(callsFor(name))}.`);
  if (kind === "gate" && classDefault) found.push("A folder's default is its gate - a function, not a class: export default () => { Session.new() }");

  if (kind === "route") {
    if (gate && verbs.length) found.push("A default answers every method - export it or verbs, not both.");
    if (!gate && !verbs.length) found.push(`No handler - export ${verbList}.`);
  }

  if (kind !== "call" || index) for (const key of all) {
    const near = (index ? ["default"] : NEAR).find(name => name !== key && name.toLowerCase() === key.toLowerCase());

    if ((key === "HEAD" && kind === "route") || near === "HEAD") found.push(`\`${key}\` is not served - GET answers HEAD.`);
    else if (near) found.push(`\`${key}\` is not served - did you mean \`${near}\`?`);
  }

  if (kind === "call" && !index && verbs.length) found.push(`exports ${ticks(verbs)}, but a plain module is code, never served - a route is named (name): move them to ${routeFor(name)}.`);

  return found;
}

/** Throw if a loaded module breaks the rules for its kind, naming its file. */
export function verifyApi({ name, kind, path }: Omit<ApiRoute, "load">, exports: Exports): void {
  const found = problems(name, Object.keys(exports), kind, !path.length, isClass(exports.default));

  for (const key of [...VERBS, "default"]) if (key in exports && typeof exports[key] != "function") found.push(`\`${key}\` is not a function.`);

  if (kind === "gate" && !found.length && !("default" in exports)) found.push(NO_GATE);

  if (found.length) throw new Error(`${name}: ${found.join(" ")}`);
}

const isClass = (value: unknown) => typeof value == "function" && /^class\b/.test(Function.prototype.toString.call(value));

const FUNCTION = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

const isFunction = (value: Value): value is ESTree.Function | ESTree.ArrowFunctionExpression => FUNCTION.has(value?.type ?? "");

/** Which of `names`, exported from a module, it declares as async functions. */
export function asyncExports(file: string, source: string, names: string[]): string[] {
  const { exports } = moduleOf(file, source);

  return names.filter(key => isFunction(exports.get(key)) && (exports.get(key) as ESTree.Function).async);
}

/** A call module's calls, error classes and remote classes, and what is wrong with a module's exports. */
export interface RouteScan {
  calls: string[];
  signatures: Exposed["signatures"];
  errors: ErrorClass[];
  remotes: ClientClass[];
  problems: string[];
  named?: Record<string, string[]>;
  types?: string[];
  forwarded?: string[];
}

/** Classify a module's exports: verbs and a default serve HTTP, async functions are calls, Error subclasses and a call module's remote classes cross to the client beside them. */
export async function scanCalls({ name, file, kind, path }: Pick<ApiFile, "name" | "file" | "kind" | "path">, source: string, sources: Sources, owned: (file: string) => boolean): Promise<RouteScan> {
  const { exports: names, classDefault } = await scanExports(source, file);
  const found = problems(name, names, kind, !path.length, !!classDefault);

  if (kind === "gate" && !found.length && !names.includes("default")) found.push(NO_GATE);

  if (kind !== "call") {
    const { signatures, errors, problems: wrong } = await scanModule(file, source, sources, owned, new Set());

    return { calls: [], signatures, errors, remotes: [], problems: [...found, ...wrong] };
  }

  return callScan(file, source, sources, owned, names, key => !served(key), found);
}

/** A module's calls - its async functions `callable` takes, of `names` it exports - and error classes, with `found` and its problems, each call's under its name. */
export async function callScan(file: string, source: string, sources: Sources, owned: (file: string) => boolean, names: string[], callable: (name: string) => boolean, found: string[]): Promise<RouteScan> {
  const { body } = moduleOf(file, source);
  const only = asyncExports(file, source, names.filter(callable));
  const { calls, signatures, errors, problems: wrong } = await scanModule(file, source, sources, owned, new Set(only));
  const owners = [...only].sort((a, b) => b.length - a.length);
  const ownerOf = (problem: string) => owners.find(key => problem.startsWith(`${key}(`) || problem.startsWith(`"${key}"`));
  const named: Record<string, string[]> = {};

  for (const problem of wrong) {
    const owner = ownerOf(problem);

    if (owner) (named[owner] ??= []).push(problem);
    else found.push(problem);
  }

  return { calls, signatures, errors, remotes: await remotesOf(file, source, sources, owned), problems: found, named, ...exportedElsewhere(body, names) };
}

/** A module's exported classes whose base its package's rpc-runtime exports. */
async function remotesOf(file: string, source: string, sources: Sources, owned: (file: string) => boolean): Promise<ClientClass[]> {
  const classes = [...moduleOf(file, source).exports].filter(([name, value]) => name !== "default" && classNode(value)).map(([name]) => name);

  return classes.length ? (await scanModule(file, source, sources, owned, new Set(classes))).remotes : [];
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

/** One value export a module takes from another: `take` there is `name` here - `"*"` the whole module, and no `name` an `export *`. */
export interface Forward {
  name?: string;
  take: string;
  from: string;
}

/** What the module at `file` re-exports from others, its `default` and types left out. */
export function forwardsOf(file: string, source: string): Forward[] {
  const { body, imports } = moduleOf(file, source);
  const whole = new Map(
    body.flatMap(node =>
      node.type === "ImportDeclaration" && node.importKind !== "type"
        ? node.specifiers.flatMap(spec => (spec.type === "ImportNamespaceSpecifier" ? [[spec.local.name, node.source.value] as const] : []))
        : [],
    ),
  );

  return body.flatMap((node): Forward[] => {
    if (node.type === "ExportAllDeclaration")
      return node.exportKind === "type" ? [] : [{ ...(node.exported && { name: nameOf(node.exported) }), take: "*", from: node.source.value }];

    if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type") return [];

    return node.specifiers.flatMap((spec): Forward[] => {
      const name = nameOf(spec.exported);
      const local = nameOf(spec.local);
      const imported = imports.get(local);

      if (spec.exportKind === "type" || name === "default") return [];
      if (node.source) return [{ name, take: local, from: node.source.value }];
      if (whole.has(local)) return [{ name, take: "*", from: whole.get(local)! }];

      return imported && !imported.type ? [{ name, take: imported.name, from: imported.from }] : [];
    });
  });
}

const nameOf = (node: ESTree.ModuleExportName) => (node.type === "Identifier" ? node.name : String(node.value));

/** Whether a module exports anything, types included - `export {}` alone doesn't. */
const exporting = ({ body }: Pick<ReturnType<typeof moduleOf>, "body">) =>
  body.some(node => node.type.startsWith("Export") && !(node.type === "ExportNamedDeclaration" && !node.declaration && !node.specifiers.length));

/** Whether the index at `file` has a gate, its `default` - or has lost one, so its folder refuses rather than opens. Without pages it always should; with them it may hold calls instead. */
function gated(file: string, paged: boolean): boolean {
  if (!paged) return true;

  const source = readFileSync(file, "utf8");
  const { module, program, errors } = parseSync(file, source);
  const names = module.staticExports.flatMap(({ entries }) => entries.flatMap(({ exportName, isType }) => (isType || exportName.kind === "None" ? [] : exportName.name ?? "default")));

  return !!errors.length || !exporting(program) || names.includes("default") || !!problems("index.ts", names, "call", false, false).length || idle(file, source);
}

/** Whether a module declares an export no page could import - neither an async function nor a class. One taken from another module may be either. */
function idle(file: string, source: string): boolean {
  const { exports } = moduleOf(file, source);

  return parseSync(file, source).module.staticExports.some(({ entries }) => entries.some(({ exportName, isType, moduleRequest }) => {
    const value = exports.get(exportName.name ?? "default");

    return !isType && !moduleRequest && !(value && (classNode(value) || isFunction(value) && value.async));
  }));
}

/** Every module under `dir` with what is wrong with their names - an index is its folder's calls, then its gate if it has one. */
export function scanApi(root: string, dir = join(root, "api")): { routes: ApiFile[]; problems: string[] } {
  const routes: ApiFile[] = [];
  const found: string[] = [];
  const taken = new Map<string, ApiFile>();
  const name = (file: string) => relative(root, file).replaceAll("\\", "/");
  const paged = hasPages(resolveProject(root));

  const add = (file: string, path: string[], kind: Kind, rest?: string) => {
    const at = (INDEX.test(file) ? "index" : kind) + " /" + path.map(segment => (segment.startsWith(":") ? ":" : segment)).join("/");
    const other = taken.get(at);
    const route = { name: name(file), file, path, kind, ...(rest && { rest }) };

    if (other) found.push(`${other.name} and ${route.name} serve the same path - keep one.`);
    else taken.set(at, route);

    routes.push(route);
  };

  (function walk(folder: string, path: string[], above: string[], folders: string[]) {
    const chain = descend(folder, folders);

    if (!chain) return;

    const entries = entriesOf(folder);
    const params: { name: string; at: string; dir: boolean; rest: boolean }[] = [];

    for (const { entry, full, isDir } of entries) {
      const ext = extname(entry);

      if (!isDir && /^index\.[cm]?[jt]sx?$/i.test(entry) && !/^index\.[jt]sx?$/.test(entry)) {
        found.push(`${name(full)}: reads as the folder's gate, but isn't one - name it index.ts or index.js, an ES module.`);
        continue;
      }

      if ((!isDir && !MODULE.has(ext)) || skipped(entry, isDir)) continue;

      const wrong = renamed(entry, isDir, true);
      const raw = isDir ? entry : basename(entry, ext);
      const segment = routeOf(entry, isDir);
      const param = paramOf(entry, isDir);

      if (wrong) found.push(`${name(full)}: ${wrong}`);
      else if (param && above.includes(param.name)) found.push(`${name(full)}: [${param.name}] is a param above it already - rename one.`);
      else if (param) {
        params.push({ name: param.name, at: name(full) + (isDir ? "/" : ""), dir: isDir, rest: param.rest });

        if (isDir) walk(full, [...path, `:${param.name}`], [...above, param.name], chain);
        else if (param.rest) add(full, [...path, "*"], "route", param.name);
        else add(full, [...path, `:${param.name}`], "route");
      } else if (isDir) walk(full, [...path, raw], above, chain);
      else if (raw === "index") {
        add(full, path, "call");
        if (gated(full, paged)) routes.push({ name: name(full), file: full, path, kind: "gate" });
      }
      else if (segment) add(full, [...path, segment], "route");
      else add(full, [...path, raw], "call");
    }

    const [one, two] = params;
    const pair = params.length == 2 && one.name == two.name && one.dir != two.dir && !one.rest && !two.rest;

    if (params.length > 1 && !pair) found.push(`${params.map(({ at }) => at).join(" and ")} each take the segment after /${["api", ...path].join("/")} - a folder holds one param; keep one.`);
  })(dir, [], [], []);

  return { routes, problems: found };
}

/** A folder's files and folders, sorted, following links - past dangling ones and anything else. */
export function entriesOf(folder: string) {
  return readdirSync(folder)
    .sort()
    .flatMap(entry => {
      const full = join(folder, entry);
      const stat = statOf(full);

      return stat?.isDirectory() || stat?.isFile() ? [{ entry, full, isDir: stat.isDirectory() }] : [];
    });
}

/** The real folders down to `folder` - `undefined` when it links back into one `above` it. */
export function descend(folder: string, above: string[]): string[] | undefined {
  const real = realpathSync(folder);

  return above.includes(real) ? undefined : [...above, real];
}

/** A path's stat, following links - `undefined` for a dangling one. */
function statOf(path: string) {
  try {
    return statSync(path);
  } catch {
    return;
  }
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

  found.splice(0, found.length, ...new Set(found));

  for (const [route, names] of classes)
    for (const [other, taken] of classes)
      if (other.name < route.name && other.path.join("/") === route.path.join("/"))
        for (const name of names.filter(name => taken.includes(name)))
          found.push(crossing(route, other, name));

  return found;
}

const crossing = (route: ApiFile, other: Pick<ApiFile, "name">, name: string) =>
  `${route.name}: \`${name}\` is also exported by ${other.name}, and both would cross as /api/${route.path.join("/")}#${name} - rename one.`;

const PLAIN = "a plain module";

/**
 * What is wrong with the client importing `names` from plain module `route` - `"*"` for the whole module.
 * `beside` are the other modules on its path, with the names each exports and the segments its remote classes are served at.
 */
export function importErrors(route: ApiFile, names: string[] | "*", scan: RouteScan, routes: ApiFile[], beside: [ApiFile, string[]][], from = PLAIN): string[] {
  const errors = scan.errors.map(({ name }) => name);
  const found = [...scan.problems];
  const named = scan.named ?? {};
  const remotes = scan.remotes.map(({ name }) => name);
  const taken = (names === "*" ? [...scan.calls, ...errors, ...remotes, ...Object.keys(named)] : names).filter(name => !scan.types?.includes(name));
  const calls = taken.filter(name => scan.calls.includes(name));
  const classes = taken.filter(name => remotes.includes(name));
  const prefix = from === PLAIN ? "/api/" : "/";
  const below = from === PLAIN && route.path.some(part => part.startsWith(":"));

  for (const name of taken)
    if (named[name]) found.push(...named[name]);
    else if (scan.forwarded?.includes(name)) found.push(`\`${name}\` is re-exported from another module - ${from === PLAIN ? "only a call, Error or remote class declared in api/ crosses that way" : "a call is declared in the module the client imports it from"}.`);
    else if (!calls.includes(name) && !errors.includes(name) && !remotes.includes(name)) found.push(`\`${name}\` is not a call - the client imports only async functions, Error classes and types from ${from}.`);

  if (calls.length && below)
    found.push(`${calls.map(call => `${call}()`).join(", ")} - a call can't sit below a [name] folder, which it has no page URL to fill from; move it to a static path and take the value as an argument.`);

  if (below) for (const name of classes) found.push(`${name} is served at /api/${[...route.path, kebab(name)].join("/")}, below a [name] folder of api/, which no page URL fills - move it to a static path.`);

  for (const call of calls) {
    const other = routes.find(({ kind, path }) => kind === "route" && path.join("/") === [...route.path, call].join("/"));
    if (other) found.push(`${call}() matches the route ${other.name} - rename one.`);
  }

  for (const name of classes) {
    const at = [...route.path, kebab(name)];
    const other = routes.find(({ path }) => at.every((part, i) => part === path[i]));
    const twin = [...scan.calls, ...remotes.filter(other => other !== name)].find(other => (remotes.includes(other) ? kebab(other) : other) === kebab(name));

    if (other) found.push(`${name} is served at ${prefix}${at.join("/")}, where ${other.name} is - rename one.`);
    if (twin) found.push(`${name} is served at ${prefix}${at.join("/")}, as ${twin} is - rename one.`);
  }

  for (const [other, exported] of beside)
    for (const name of [...calls, ...classes, ...errors.filter(name => taken.includes(name))].filter(name => exported.includes(name) || classes.includes(name) && exported.includes(kebab(name)))) found.push(crossing(route, other, name).slice(route.name.length + 2));

  return found;
}

const RESERVED: Record<string, (entry: string) => boolean> = {
  app: entry => /^\(api\)(\.[jt]sx?)?$/.test(entry),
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
