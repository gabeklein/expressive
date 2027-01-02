import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { basename, dirname, extname, join, relative, sep } from "node:path";

import { kebab } from "@expressive/rpc/protocol";
import { isClass, moduleOf } from "@expressive/rpc/vite";

import type { Key } from "./params";
import { contentOf, isScript, isServer, misnamed, MODULE, paramOf, parenthesised, renamed, routeOf, skipped, UNDERSCORE, unsafe } from "./names";
import { importRel, UNMATCHED } from "./project";
import { partial } from "./private";
import { scanExports } from "./scan";
import { asyncExports } from "./api";
import { notGate } from "../server/api";

const LEGACY = ["Page", "Layout", "Loading", "Catch", "Params"];
const MENTIONS = new RegExp(`\\b(${LEGACY.join("|")})\\b`);
export const CALL = "call.ts";

/** Named route exports that no longer count, and what replaced each. */
const REMOVED: Record<string, string> = {
  Page: "Index() on the Route",
  Layout: "Frame() on the Route",
  Loading: "Fallback() on the Route",
  Catch: "Catch() on the Route",
  Params: "a [name] folder or file on the route's path - [id]/ or [id].tsx",
  label: "a label field",
  paths: "static paths()",
  Router: "removed - the generated root renders it",
};

/** A module loaded at generation - its exports, or what loading it threw. */
export type Loaded = { module: Record<string, unknown>; component?: boolean; route?: Function } | { error: unknown };

/** How generation reads route modules: the names a source exports, and the modules themselves, imported in Node. */
export interface Modules {
  /** The platform's package. */
  name: string;
  types?: RouteTypes;
  exports(source: string, path: string): Promise<Iterable<string>>;
  load(files: string[]): Promise<Loaded[]>;
}

/**
 * Page file types a Vite plugin adds under `app/`, declared as `api.expressiveRoutes`.
 *
 * In a route folder, each such file is a page by its plain name, its `default` export the page.
 * One starting with `_` is a partial: any page can import it, so the client can read it.
 */
export interface RouteType {
  /** With the dot, as in `.mdx`. `.ts`, `.tsx`, `.js` and `.jsx` are ignored. */
  extensions: string[];
  /**
   * The `label` and `meta` a loaded module gives its route.
   *
   * Runs in Node at generation. `meta` must be plain JSON.
   */
  describe?(module: Record<string, unknown>): { label?: string; meta?: Record<string, unknown> };
}

/** Each plugin route type by its extension. */
export type RouteTypes = Map<string, RouteType>;

export function routeTypes(plugins: readonly { api?: any }[]): RouteTypes {
  const types: RouteTypes = new Map();

  for (const { api } of plugins) {
    const type: RouteType | undefined = api?.expressiveRoutes;
    for (const ext of type?.extensions ?? []) if (!MODULE.has(ext)) types.set(ext, type!);
  }

  return types;
}

interface RouteNode {
  segment: string;
  name: string;
  file?: string;
  dir?: string;
  isLeaf: boolean;
  children: RouteNode[];
  kind?: "class" | "function";
  label?: string;
  meta?: Record<string, unknown>;
  // The names its index lists, in place of what the folder's names route.
  pages?: string[];
  // An `index.json` - the label, meta and pages of a folder with no page of its own.
  data?: { label?: string; meta?: Record<string, unknown>; pages?: string[] };
  // A plugin's `index` beside an `index.tsx` - the page its Route frames.
  content?: boolean;
  index?: boolean;
  lost?: boolean;
  paths?: boolean;
  // The `[name]` this level declares, and the field its module gives it.
  param?: { name: string; rest: boolean };
  fields?: Record<string, unknown>;
  key?: Key;
  above?: Key[];
  taken?: string[];
  alias?: string;
  // A function index's folder: what binds its param, the page being only its index.
  frame?: string;
  server?: ServerEntry[];
}

/** A `_` module in a folder: its file, and its name - `""` for `_index.ts`. */
interface ServerEntry {
  file: string;
  module: string;
}

/** A `_` module: its file and name from the project, its calls' path below `base`, and whether it exports a gate. */
export interface ServerModule {
  file: string;
  name: string;
  path: string[];
  gate: boolean;
  // What is wrong with it, each problem naming it - empty for a module that serves.
  problems: string[];
}

const RESERVED = ["NotFound", "Route", "Router", "Root", "Bare", "Through", "missing", "lost", "route", "files", "used", "loads", "preload", "App"];

export async function generateRoutes(appDir: string, outDir: string, modules: Modules): Promise<string> {
  const { name } = modules;
  const root = await scanApp(appDir, modules);

  assignAliases(root, new Set(RESERVED));

  const { imports, loaders, files } = collect(root, outDir, dirname(appDir));
  const tree = emitNode(root, true, 2).join("\n");

  return [
    `import { NotFound, Route, Router } from "${name}";`,
    `import { Root } from "${name}/client";`,
    ...imports,
    "",
    'const route = Router[Symbol.for("@expressive/dev#route")];',
    'const files = Router[Symbol.for("@expressive/dev#files")];',
    `const missing = Object.assign(() => { throw Object.assign(new NotFound(), { [Symbol.for("${UNMATCHED}")]: true }); }, { [Symbol.for("${UNMATCHED}")]: true });`,
    ...(tree.includes("as={lost}") ? ["const lost = () => { throw new NotFound(); };"] : []),
    "const Bare = () => null;",
    ...(tree.includes("as={Through}") ? ["const Through = props => props.children;"] : []),
    "",
    "export const used = new Set();",
    ...loaders,
    `const loads = { ${files.map(([file, alias]) => `${JSON.stringify(file)}: ${alias}`).join(", ")} };`,
    "export const preload = files => Promise.allSettled(files.map(file => loads[file]?.preload()));",
    "",
    'if (import.meta.hot) import.meta.hot.on("vite:afterUpdate", payload => window.dispatchEvent(new CustomEvent("expressive:route-update", { detail: payload.updates.map(update => update.path) })));',
    "",
    "const App = (props) => (\n  <Router {...props}>{files(", tree, "  )}</Router>\n);\n",
    "export default App;\n",
  ].join("\n");
}

/** The route modules under `appDir` as glob patterns relative to `root` - where the client's dependency scan starts. */
export function clientEntries(root: string, appDir: string): string[] {
  const found: string[] = [];
  const attempt = <T>(read: () => T) => {
    try {
      return read();
    } catch {
      return undefined;
    }
  };

  (function walk(dir: string) {
    for (const entry of attempt(() => readdirSync(dir).sort()) ?? []) {
      const full = join(dir, entry);
      const isDir = attempt(() => lstatSync(full).isDirectory());

      if (isDir === undefined || entry.startsWith(".") || UNDERSCORE.test(entry) || skipped(entry, isDir)) continue;
      if (isDir) {
        if (parenthesised(entry, true) || paramOf(entry, true)) walk(full);
      } else if (MODULE.has(extname(entry)) && (basename(entry, extname(entry)) === "index" || parenthesised(entry, false) || paramOf(entry, false)))
        found.push(relative(root, full).split(sep).join("/").replace(/[()[\]{}*?!+@|]/g, "\\$&"));
    }
  })(appDir);

  return found;
}

/** Every page route's pattern, as the router matches it - `/blog/:slug`, and `/docs/*` beside its bare `/docs`. */
export async function pagePatterns(appDir: string, modules: Modules): Promise<string[]> {
  const patterns = new Set<string>();

  (function walk(node: RouteNode, path: string, full: boolean) {
    if (node.kind) for (const pattern of path.endsWith("/*") ? [path.slice(0, -2), path] : [path]) patterns.add(pattern || "/");
    if (!full) return;

    for (const child of node.children)
      for (const { to, full } of variantsOf(child, true)) walk(child, below(path, to), full);
  })(await scanApp(appDir, modules), "", true);

  return [...patterns];
}

/**
 * Pages a build tries to render ahead. Fixed paths are listed;
 * below a `:param` or `*`, modules whose route class has `static paths()` are returned to list their own.
 */
export async function staticPaths(appDir: string, modules: Modules): Promise<{ paths: string[]; sources: string[] }> {
  const paths = new Set<string>();
  const sources: string[] = [];

  (function walk(node: RouteNode, path: string, dynamic: boolean, full: boolean) {
    if (dynamic && node.paths) sources.push(node.file!);
    if (!dynamic && node.kind) paths.add(path || "/");
    if (!full) return;

    for (const child of node.children)
      for (const { to, full } of variantsOf(child)) walk(child, below(path, to), dynamic || /^[:*]/.test(to), full);
  })(await scanApp(appDir, modules), "", false, true);

  return { paths: [...paths], sources };
}

const below = (path: string, to: string) => (to ? `${path}/${to}` : path);

function newNode(fields: Partial<RouteNode>): RouteNode {
  return { segment: "", name: "", children: [], isLeaf: false, ...fields };
}

/** Page types a package adds - in a route folder without it, such a file fails rather than going missing. */
const PACKAGES: Record<string, string> = { ".mdx": "@expressive/mdx" };

interface Walk {
  appDir: string;
  modules: Modules;
  // What each index module lists, by its folder.
  lists: Map<string, string[]>;
  found: string[];
  legacy: string[];
  named: boolean;
}

/**
 * The `_` modules in `app/`, each with its path and what is wrong with it: one that would fail generation - named for a route
 * folder, unparsed, a class gate, a gate with nothing to gate - or whose calls would sit under a prefix in `taken`, which
 * says who serves it: `{ assets: "the host serves for assets/" }`. Throws only as generation does.
 */
export async function serverModules(appDir: string, modules: Modules, taken: Record<string, string> = {}): Promise<ServerModule[]> {
  const root = await scanApp(appDir, modules);
  const listed = await listServer(root, appDir);
  const pages = new Set<string>();

  (function walk(node: RouteNode, path: string[]) {
    if (claims(node)) pages.add(path.join("/"));
    for (const child of node.children) walk(child, [...path, child.param ? `:${child.param.name}` : child.segment]);
  })(root, []);

  for (const module of listed) for (const [prefix, owner] of Object.entries(taken)) module.problems.push(...under(module, prefix, owner));
  for (const module of listed) module.problems.push(...shadows(module, listed, pages));

  return listed.map(({ file, name, path, gate, problems }) => ({ file, name, path, gate, problems }));
}

/** What a module serves, by the segment it is served at - its calls, and its classes in kebab case. */
const servedBy = ({ calls, classes }: Listed) => new Map([...calls.map(call => [call, `${call}()`] as const), ...classes.map(name => [kebab(name), name] as const)]);

/**
 * The calls and classes a module's static segment takes from one beside a param - `/vault/ledger/x` answers what `/vault/:id/x` would for id "ledger".
 * A static name that routes a page, at `pages`, is never the param's, so it takes nothing.
 */
function shadows(module: Listed, listed: Listed[], pages: Set<string>): string[] {
  const { name, path } = module;
  const served = servedBy(module);
  const param = (part: string) => part.startsWith(":");

  return listed.flatMap(other => {
    const taken = (part: string, i: number) => param(part) && !param(path[i]) && !pages.has(path.slice(0, i + 1).join("/"));
    const covers = other.path.length === path.length && other.path.some(taken) && other.path.every((part, i) => param(part) || part === path[i]);
    const shared = covers ? [...servedBy(other)].filter(([at]) => served.has(at)) : [];

    return shared.map(([at, what]) => `${name}: ${served.get(at)} would serve /${[...path, at].join("/")}, which ${other.name}'s ${what} at /${[...other.path, at].join("/")} serves for that value - rename one.`);
  });
}

/** What would put a module's calls under `prefix`, compared on every segment - its folder or name, or a call completing it. */
function under(module: Listed, prefix: string, owner: string): string[] {
  const { file, name, path } = module;
  const at = prefix.toLowerCase().split("/");
  const same = (part: string, i: number) => part.toLowerCase() === at[i];

  if (at.length <= path.length && at.every((part, i) => path[i].toLowerCase() === part)) {
    const end = at.length - 1;
    const what = end == path.length - 1 && !basename(file).startsWith("_index.") ? "it" : `\`(${path[end]})\``;

    return [`${name} would serve /${path.join("/")}, under /${prefix}, which ${owner} - rename ${what}.`];
  }

  if (at.length != path.length + 1 || !path.every(same)) return [];

  return [...servedBy(module)].filter(([at]) => same(at, path.length)).map(([at, what]) => `${name}: ${what} would serve /${[...path, at].join("/")}, under /${prefix}, which ${owner} - rename it.`);
}

async function scanApp(appDir: string, modules: Modules): Promise<RouteNode> {
  const lists: Walk["lists"] = new Map();
  const loaded = new Map<string, Loaded>();
  let walk: Walk;
  let root: RouteNode;
  let found: string[];
  let known: number;

  do {
    known = lists.size;
    walk = { appDir, modules, lists, found: [], legacy: [], named: false };
    root = await scanDir(appDir, "", "", walk);
    found = [...walk.found, ...(walk.named ? [] : walk.legacy)];

    const nodes = modulesOf(root);
    const files = nodes.filter(node => !found.length || node.dir).map(node => node.file!).filter(file => !loaded.has(file));

    if (files.length) (await modules.load(files)).forEach((each, i) => loaded.set(files[i], each));

    for (const { dir, file } of nodes) {
      const pages = dir && !lists.has(dir) && listOf(loaded.get(file!));
      if (pages) lists.set(dir, pages);
    }
  } while (lists.size > known);

  if (found.length) throw new Error(found.join("\n"));

  describe(root, walk, loaded);

  if (walk.found.length) throw new Error(walk.found.join("\n"));

  clash(root, walk);
  keyed(root, [], walk);

  if (walk.found.length) throw new Error(walk.found.join("\n"));

  return root;
}

type Listed = ServerModule & { calls: string[]; classes: string[] };

type Read = { gate: boolean; classDefault?: boolean; calls: string[]; classes: string[] } | { error: string };

/** Each `_` module's gate, class default and calls, or why it doesn't parse. */
async function readServer(root: RouteNode): Promise<Map<string, Read>> {
  const files: string[] = [];

  (function list(node: RouteNode) {
    for (const { file } of node.server ?? []) files.push(file);
    node.children.forEach(list);
  })(root);

  return new Map(await Promise.all(files.map(async (file): Promise<[string, Read]> => {
    const source = readFileSync(file, "utf8");

    try {
      const { exports, classDefault } = await scanExports(source, file);

      const classes = [...moduleOf(file, source).exports].filter(([name, value]) => name !== "default" && isClass(value) && value.superClass && !(value.superClass.type === "Identifier" && value.superClass.name === "Error")).map(([name]) => name);

      return [file, { gate: exports.includes("default"), classDefault, classes, calls: asyncExports(file, source, exports.filter(key => key !== "default")) }];
    } catch (error) {
      return [file, { error: message(error) }];
    }
  })));
}

/** Each `_` module with its path - its folders' segments, a param as `:name` - and what is wrong with it: named for a route folder beside it, unparsed, a class gate, or a gate with no call to gate. */
async function listServer(root: RouteNode, appDir: string): Promise<Listed[]> {
  const modules: Listed[] = [];
  const read = await readServer(root);

  (function visit(node: RouteNode, path: string[]): boolean {
    const own = (node.server ?? []).map(({ file, module }) => {
      const name = nameOf(appDir, file);
      const scan = read.get(file)!;
      const { gate, classDefault, calls, classes } = "error" in scan ? { gate: false, classDefault: false, calls: [], classes: [] } : scan;
      const at = module ? [...path, module] : path;
      const folder = module && node.children.find(child => child.dir && child.segment.toLowerCase() === module.toLowerCase())?.dir;
      const problems: string[] = [];

      if ("error" in scan) problems.push(`${name}: it doesn't parse - ${scan.error}`);
      if (folder) problems.push(`${name}: \`${basename(folder)}\` is a folder: its server module is \`${nameOf(appDir, join(folder, `_index${extname(file)}`))}\`.`);
      if (classDefault) problems.push(notGate(name, "a class"));

      const listed = { file, name, path: at, gate, calls, classes, problems };

      modules.push(listed);

      return { listed, module, calls: !!calls.length || !!classes.length || "error" in scan };
    });

    const below = node.children.filter(child => !child.isLeaf).map(child => visit(child, [...path, child.param ? `:${child.param.name}` : child.segment])).some(Boolean);
    const any = below || own.some(({ calls }) => calls);

    for (const { listed, module, calls } of own)
      if (listed.gate && !(module ? calls : any)) listed.problems.push(`${listed.name}: \`_\` names are server modules, and its default gates nothing - ${module ? "the module exports no async function or remote class" : "no `_` module at or below its folder exports an async function or a remote class"}. Export a call, or remove the gate.`);

    return any;
  })(root, []);

  return modules;
}

/** The nodes whose module generation loads. */
const modulesOf = (node: RouteNode): RouteNode[] => [...(node.file && !node.data ? [node] : []), ...node.children.flatMap(modulesOf)];

/** The `pages` a Route class lists - none for another module, or one `read` will fail. */
function listOf(loaded?: Loaded): string[] | undefined {
  if (!loaded || "error" in loaded) return;

  const type = loaded.module.default;

  if (!routing(type, loaded.route)) return;

  try {
    const sample = new (type as new () => { pages?: string[]; set(value: null): void })();
    const { pages } = sample;

    sample.set(null);

    return unlistable(pages) ? undefined : pages;
  } catch {}
}

/** Whether a value is a class extending `route` - the `Route` loaded beside it. */
const routing = (type: unknown, route?: Function): boolean => !!route && typeof type == "function" && (type === route || type.prototype instanceof route);

/** The getters that tell a class extending any copy of `Route`, without loading one to compare. */
export const MEMBERS = ["anchor", "matched", "matches"];

export const extendsRoute = (type: unknown): boolean => typeof type == "function" && MEMBERS.every(key => key in (type.prototype ?? {}));

/** What is wrong with a `pages` value. */
function unlistable(pages: unknown): string | undefined {
  if (pages === undefined) return;
  if (!Array.isArray(pages) || !pages.every(name => name && typeof name == "string")) return "pages lists the folder's files and folders by name - an array of strings.";
  if (pages.includes("index")) return "pages can't list index - it is the folder's own page, shown without being listed.";

  const wrapped = pages.find(name => /^\(.*\)$/.test(name));

  if (wrapped) return `pages lists "${wrapped}" - leave out the parentheses, "${wrapped.slice(1, -1)}".`;

  const twice = pages.find((name, i) => pages.indexOf(name) != i);

  if (twice) return `pages lists "${twice}" twice.`;
}

const FIELDS: Record<string, (value: unknown) => boolean> = {
  label: value => typeof value == "string",
  meta: value => !!value && typeof value == "object" && !Array.isArray(value),
  pages: () => true,
};

/** An `index.json` as its folder's Route - its `label`, `meta` and `pages`. */
function dataOf(file: string, walk: Walk): NonNullable<RouteNode["data"]> {
  const fail = (problem: string) => (walk.found.push(`${nameOf(walk.appDir, file)}: ${problem}`), {});
  let data: Record<string, unknown>;

  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return fail(`it doesn't parse - ${message(error)}`);
  }

  if (!FIELDS.meta(data)) return fail("an index.json is its folder's Route, an object with label, meta and pages.");

  const wrong = Object.keys(data).filter(key => !FIELDS[key]?.(data[key]));
  const unlisted = unlistable(data.pages);

  if (wrong.length) return fail(`an index.json is its folder's Route - label a string, meta an object and pages a list; ${wrong.join(", ")} can't be read. For anything else, write index.tsx, or give a data file another name.`);
  if (unlisted) return fail(unlisted);

  return data;
}

/** The name `pages` has a node by, and its route's key - so a page keeps its state when the order changes. */
const listing = ({ param, segment }: RouteNode) => (param ? `[${param.rest ? "..." : ""}${param.name}]` : segment);

/** Each entry `pages` names, by its path - a route by its name first, else a plain file or folder, which the list makes one. */
function listedIn(dir: string, pages: string[], found: Entry[], walk: Walk): Map<string, string> {
  const named = new Map<string, string>();
  const from = `${nameOf(walk.appDir, dir)}/: pages lists`;

  for (const name of pages) {
    const at = found.filter(({ entry, isDir }) => {
      const ext = isDir ? "" : extname(entry);
      return !skipped(entry, isDir) && (isDir || MODULE.has(ext) || walk.modules.types?.has(ext)) && [name, `(${name})`].includes(basename(entry, ext));
    });
    const routes = at.filter(({ entry, isDir }) => routed(entry, isDir, walk));
    const taken = routes.length ? routes : at;

    if (!at.length || name.startsWith("_")) walk.found.push(`${from} "${name}", but no page file or folder there has that name.`);
    else if (!routes.length && at.length > 1) walk.found.push(`${from} "${name}", which ${at.map(({ entry, isDir }) => entry + (isDir ? "/" : "")).join(" and ")} each match - put the route's name in parentheses.`);
    else for (const { full } of taken) named.set(full, name);
  }

  return named;
}

/** Whether an entry routes by its own name - a plugin's page, a `(name)` or a param. */
const routed = (entry: string, isDir: boolean, { modules: { types } }: Walk) => (!isDir && !!types?.has(extname(entry))) || parenthesised(entry, isDir) || !!paramOf(entry, isDir);

/** Whether a node reaches the server's page patterns - a page at or below it. */
function claims(node: RouteNode): boolean {
  return !!node.kind || node.children.some(claims);
}

async function scanDir(dir: string, segment: string, name: string, walk: Walk): Promise<RouteNode> {
  const { appDir } = walk;
  const { types } = walk.modules;
  const node = newNode({ segment, name, dir });
  let content: string | undefined;
  const taken = new Map<string, string>();
  const params: string[] = [];
  const all = entries(dir, walk);
  const data = all.find(({ entry, isDir }) => entry === "index.json" && !isDir)?.full;

  if (data) Object.assign(node, { file: data, data: dataOf(data, walk) }), taken.set("", data);

  const pages = (node.pages = data ? node.data!.pages : walk.lists.get(dir));
  const listed = pages && listedIn(dir, pages, all, walk);

  if (pages) walk.named = true;

  for (const { entry, full, isDir } of all) {
    const ext = extname(entry);
    const plugged = !isDir && !!types?.has(ext);
    const missing = !isDir && !plugged && PACKAGES[ext];

    if (reserved(entry, full, isDir, walk) || skipped(entry, isDir)) continue;
    if (!missing && UNDERSCORE.test(entry) && (isDir || !partial(entry, types))) {
      serverEntry(node, full, isDir, walk);
      continue;
    }
    if (!isDir && !MODULE.has(ext) && !plugged) {
      if (missing) walk.found.push(`${nameOf(appDir, full)}: no plugin makes ${ext} files pages - install ${missing}, and where there is a Vite config, add its plugin from ${missing}/vite. For content a page imports, move it to a plain folder.`);
      continue;
    }

    const named = listed?.get(full);
    const made = named && !routed(entry, isDir, walk) ? `(${named})${isDir ? "" : ext}` : entry;
    const wrong = plugged ? misnamed(entry) : renamed(made, isDir, false);

    if (wrong) {
      walk.found.push(`${nameOf(appDir, full)}: ${wrong}`);
      continue;
    }

    const index = !isDir && basename(entry, ext) === "index";
    const raw = index ? undefined : plugged ? contentOf(entry) : routeOf(made, isDir);
    const param = paramOf(entry, isDir);

    if (listed && !named && (raw || param)) {
      walk.found.push(`${nameOf(appDir, full)}${isDir ? "/" : ""}: the folder's pages doesn't list it - add "${raw ?? basename(entry, ext)}", or ${plugged ? "start its name with `_` if it is a partial" : "give it a plain name if it isn't a route"}.`);
      continue;
    }

    if (!index && !raw && !param) {
      if (!plugged) await plain(full, isDir, walk);
      continue;
    }

    if (param || (raw && !plugged)) walk.named = true;

    const below = name + pascal(raw ?? param?.name ?? "");

    if (param) params.push(nameOf(appDir, full) + (isDir ? "/" : ""));

    if (isDir) {
      const child = await scanDir(full, raw ?? "", below, walk);

      if (param?.rest && child.children.length) walk.found.push(`${nameOf(appDir, full)}/: a rest param takes the rest of the path - nothing routes below it. Keep index alone in it.`);
      else if (param?.rest && child.server) walk.found.push(...child.server.map(({ file }) => `${nameOf(appDir, file)}: [...${param.name}] takes the rest of the path, leaving its calls none - move it to the folder above and take the path as an argument.`));
      else if (!param?.rest || child.file) node.children.push(Object.assign(child, param && { param, isLeaf: param.rest }));
      continue;
    }

    const key = index ? (plugged ? "index" : "") : raw ?? `[${param!.name}]`;
    const other = taken.get(key);

    if (other) {
      walk.found.push(`${nameOf(appDir, other)} and ${nameOf(appDir, full)} serve the same path - keep one.`);
      continue;
    }

    taken.set(key, full);
    if (!plugged) await removed(full, walk);

    if (index && plugged) content = full;
    else if (index) node.file = full;
    else node.children.push(newNode({ segment: raw ?? "", name: below, file: full, isLeaf: true, ...(param && { param }) }));
  }

  if (pages) node.children.sort((a, b) => pages.indexOf(listing(a)) - pages.indexOf(listing(b)));

  if (content && node.file) node.children.unshift(newNode({ name: name + "Content", file: content, isLeaf: true, content: true }));
  else if (content) node.file = content;

  if (params.length > 1) walk.found.push(`${params.join(" and ")} each take the segment after /${nameOf(appDir, dir).split("/").slice(1).map(part => part.replace(/^\((.*)\)$/, "$1")).join("/")} - a folder holds one param; keep one.`);

  return node;
}

/** Fails a route module still exporting a removed named route export, naming what replaced each. */
async function removed(file: string, walk: Walk) {
  const source = readFileSync(file, "utf8");
  const names = [...(await walk.modules.exports(source, file))].filter(name => name in REMOVED);

  if (names.length)
    walk.found.push(`${nameOf(walk.appDir, file)}: only default counts in a route module - ${names.map(name => `${name}: ${REMOVED[name]}`).join("; ")}.`);
}

/** Read each route module's `default` - its kind, and a route class's params, label, meta, `catch()` and `paths()` from a sample instance. */
function describe(root: RouteNode, walk: Walk, loaded: Map<string, Loaded>) {
  modulesOf(root).forEach(node => {
    try {
      const type = walk.modules.types?.get(extname(node.file!));
      const each = loaded.get(node.file!)!;

      const name = nameOf(walk.appDir, node.file!);

      Object.assign(node, read(name, each, node.isLeaf || !!type, walk.modules.name));
      if (type?.describe && "module" in each) Object.assign(node, described(name, type.describe, each.module));
    } catch (error) {
      walk.found.push((error as Error).message);
    }
  });

  (function hoist(node: RouteNode) {
    Object.assign(node, node.data);

    const page = node.children.find(child => child.content);

    if (page) {
      if (node.kind === "function" || node.index) walk.found.push(`${nameOf(walk.appDir, page.file!)} and ${nameOf(walk.appDir, node.file!)} both serve the folder's page - keep one, or frame the first with a Route that has no Index.`);

      node.label ??= page.label;
      node.meta ??= page.meta;
    }

    for (const child of node.pages ? node.children : [])
      if (!child.file && !claims(child)) walk.found.push(`${nameOf(walk.appDir, child.dir!)}/: the folder above lists it in pages, but it has no page.`);

    node.children.forEach(hoist);
  })(root);
}

/** The label and meta a plugin's type gives a page - only what generation can write out. */
function described(name: string, describe: NonNullable<RouteType["describe"]>, module: Record<string, unknown>): Partial<RouteNode> {
  let found: ReturnType<typeof describe>;

  try {
    found = describe(module);
  } catch (error) {
    throw new Error(`${name}: describing it threw: ${message(error)}`);
  }

  const { label } = found;
  const meta = found.meta && Object.fromEntries(Object.entries(found.meta).filter(([, value]) => value !== undefined));
  const lost = Object.keys(meta ?? {}).filter(key => !literal({ [key]: meta![key] }));

  if (label !== undefined && typeof label != "string") throw new Error(`${name}: label must be a string.`);
  if (lost.length) throw new Error(`${name}: meta must be plain JSON - ${lost.join(", ")} can't be written into the routes.`);

  return { label, meta };
}

const LOAD = "route modules load in Node at generation to read params and label";

/** A field's value as a param could take it - a string, a number or a list of strings. */
const GLOBALS = /\b(window|document|navigator|location|localStorage|sessionStorage|HTMLElement|customElements|requestAnimationFrame|matchMedia)\b is not defined/;

/** Why a module failed at generation - naming browser globals only where one was the cause. */
const threw = (error: unknown) => {
  const text = message(error);

  return GLOBALS.test(text) ? `${text} - keep browser globals out of module scope and field initialisers` : text;
};

function read(name: string, loaded: Loaded, leaf: boolean, platform: string): Partial<RouteNode> {
  if ("error" in loaded) throw new Error(`${name}: ${LOAD}. Loading it threw: ${threw(loaded.error)}`);

  const value = loaded.module.default;

  if (value === undefined) {
    if (leaf) throw new Error(`${name}: a route module exports default - a function or Component page, or a class extending Route from ${platform}.`);
    return {};
  }

  if (typeof value != "function") throw new Error(`${name}: default must be a function or Component page, or a class extending Route from ${platform}.`);
  if (!/^class\b/.test(Function.prototype.toString.call(value))) return { kind: "function" };
  if (!routing(value, loaded.route)) {
    if (extendsRoute(value) && !loaded.route) throw new Error(`${name}: ${value.name} extends Route, but ${platform} didn't load to check it against - install it in the app.`);
    if (extendsRoute(value)) throw new Error(`${name}: ${value.name} extends Route from another copy of @expressive/url than the one ${platform} uses, so it isn't a file route - import Route from ${platform}, or install one version of @expressive/url.`);
    if (loaded.component) return { kind: "function" };
    throw new Error(`${name}: the default export ${value.name} is a class but extends neither Route from ${platform} nor Component from @expressive/mvc.`);
  }

  let sample: { label?: unknown; pages?: unknown; meta?: Record<string, unknown>; set(value: null): void };

  try {
    sample = new (value as unknown as new () => typeof sample)();
  } catch (error) {
    throw new Error(`${name}: ${LOAD}. new ${value.name}() threw: ${threw(error)}`);
  }

  try {
    const { label, meta, pages } = sample;
    const unlisted = leaf && pages !== undefined ? "pages lists what is beside a folder's index, and this file is a page of its own - move it to a folder's index." : unlistable(pages);

    if (unlisted) throw new Error(`${name}: ${unlisted}`);
    if (Object.prototype.hasOwnProperty.call(sample, "params"))
      throw new Error(`${name}: a params field is gone - a param is a [name] folder or file on the route's path, [id]/ or [id].tsx, and the route takes it as a field: id = "".`);
    if ("Layout" in sample) throw new Error(`${name}: Layout is now Frame - rename it, and _Layout in its styles.`);
    if (label !== undefined && typeof label != "string") throw new Error(`${name}: label must be a string.`);

    return {
      kind: "class",
      label,
      meta,
      index: overrides(value, "Index", loaded.route!),
      lost: overrides(value, "Default", loaded.route!),
      paths: typeof (value as { paths?: unknown }).paths == "function",
      fields: { ...sample },
    };
  } finally {
    sample.set(null);
  }
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Whether a route class declares `key` below `Route`. */
function overrides(type: Function, key: string, base: Function): boolean {
  for (let proto = type.prototype; proto !== base.prototype; proto = Object.getPrototypeOf(proto))
    if (Object.prototype.hasOwnProperty.call(proto, key)) return true;

  return false;
}

/** Fails a leaf beside a folder of its name that routes anything, or differs from it in case. */
function clash(node: RouteNode, walk: Walk) {
  for (const leaf of node.children) {
    const folder = leaf.isLeaf && !leaf.param && node.children.find(other => !other.isLeaf && !other.param && other.segment.toLowerCase() === leaf.segment.toLowerCase());

    if (!folder) continue;
    if (folder.segment !== leaf.segment) walk.found.push(`${nameOf(walk.appDir, leaf.file!)} and the folder ${basename(folder.dir!)}/ differ only in case - URLs match in any case, so name them alike.`);
    else if (folder.kind) walk.found.push(`${nameOf(walk.appDir, leaf.file!)} and ${nameOf(walk.appDir, folder.file!)} both serve /${leaf.segment} - keep one.`);
    else if (claims(folder)) walk.found.push(`${nameOf(walk.appDir, leaf.file!)} sits beside the folder ${basename(folder.dir!)}/, which routes below /${leaf.segment} - a folder's page is its index; move it to ${basename(folder.dir!)}/index${extname(leaf.file!)}.`);
  }

  node.children.forEach(child => clash(child, walk));
}

/** Each param's key from its module's field, the params above each node, and the static names beside each param. */
function keyed(node: RouteNode, above: Key[], walk: Walk, owners = new Map<Key, string>()) {
  const where = (at: RouteNode) => (at.file ? nameOf(walk.appDir, at.file) : `${nameOf(walk.appDir, at.dir!)}/`);

  node.above = node.key ? above.slice(0, -1) : above;

  for (const [name, value] of Object.entries(node.fields ?? {})) {
    const key = above.find(key => key.name === name);

    if (key && value !== undefined && kindOf(value) !== key.kind) walk.found.push(`${where(node)}: ${name} is the [${name}] param above it, ${owners.get(key)} - declare it ${name} = ${DECLARE[key.kind]}, or change its type there.`);
  }

  for (const child of node.children) {
    const { param } = child;

    if (!param) {
      keyed(child, above, walk, owners);
      continue;
    }

    if (above.some(key => key.name === param.name)) walk.found.push(`${where(child)}: [${param.name}] is a param above it already - rename one.`);

    const key = keyOf(param, child.fields?.[param.name]);

    if (!key) {
      walk.found.push(`${where(child)}: ${param.name} is ${param.rest ? "the rest of the path - declare it " + param.name + ": string[] = []" : "a URL param - declare it " + param.name + ' = "" or ' + param.name + " = 0"}.`);
      continue;
    }

    if (key.value !== undefined && node.kind) walk.found.push(`${where(child)} and ${where(node)} both serve the folder's path - [${param.name}] has a default, so its bare path is the folder's; keep one.`);
    if (key.kind !== "rest") child.taken = node.children.filter(other => !other.param && !other.content && claims(other)).map(other => other.segment.toLowerCase());

    child.key = key;
    owners.set(key, child.kind === "class" ? `typed by ${where(child)}` : child.file ? `a string, as ${where(child)} is not a Route` : `a string, as ${where(child)} has no index to type it`);
    keyed(child, [...above, key], walk, owners);
  }
}

const DECLARE = { string: '""', number: "0", rest: "[] as string[]" };

const kindOf = (value: unknown) => (Array.isArray(value) ? "rest" : typeof value);

/** A param's key from the field its module declares for it - none for a value it can't take. */
function keyOf({ name, rest }: { name: string; rest: boolean }, value: unknown): Key | undefined {
  if (rest) return value === undefined || (Array.isArray(value) && !value.length) ? { name, kind: "rest" } : undefined;
  if (value === undefined) return { name, kind: "string" };
  if (typeof value == "string") return value ? { name, kind: "string", value } : { name, kind: "string" };
  if (typeof value == "number" && Number.isFinite(value)) return value ? { name, kind: "number", value } : { name, kind: "number" };
}

const nameOf = (appDir: string, file: string) => relative(dirname(appDir), file).split(sep).join("/");

/** Fails a `(name)` starting with one `_` - `__name` is left to tools. */
function reserved(entry: string, full: string, dir: boolean, walk: Walk) {
  const taken = /^\(_(?!_)/.test(entry);

  if (taken) walk.found.push(`${nameOf(walk.appDir, full)}${dir ? "/" : ""}: a route name can't start with \`_\` - \`_\` names are server modules; rename it.`);

  return taken;
}

/** A `_` folder's problem: a server module is one file. */
const ONE_FILE = (raw: string) => `\`_\` names are server modules, and a module is one file - ${raw === "_" ? "the folder's own is _index.ts; " : ""}put support code for it in api/.`;

/** A `_` entry in a route folder: `_index.ts` the folder's server module, `_name.ts` a named one - failing a `_` folder, `_.ts`, and a file that is no ES module script. */
function serverEntry(node: RouteNode, full: string, dir: boolean, walk: Walk) {
  const ext = extname(full);
  const raw = dir ? basename(full) : basename(full, ext);
  const fail = (problem: string) => void walk.found.push(`${nameOf(walk.appDir, full)}${dir ? "/" : ""}: ${problem}`);

  if (dir) return fail(ONE_FILE(raw));
  if (isScript(full) && !isServer(full)) return fail(`a \`_\` file is a server module, which is an ES module - rename it ${raw}${ext.replace("c", "")}.`);
  if (!isScript(full)) return fail("a `_` file is a server module, which is a script - rename it without the `_`.");
  if (raw === "_") return fail(`a folder's own server module is _index${ext} - rename it.`);

  const module = raw === "_index" ? "" : raw.slice(1);
  const broken = unsafe(module, "a `_` module's name");

  if (broken) return fail(broken);

  const other = node.server?.find(other => other.module === module);

  if (other) return void walk.found.push(`${nameOf(walk.appDir, other.file)} and ${nameOf(walk.appDir, full)} serve the same path - keep one.`);

  (node.server ??= []).push({ file: full, module });
}

type Entry = { entry: string; full: string; isDir: boolean };

/** A folder's entries, sorted and without dotfiles or `node_modules` - failing a link the walk reads, which `app/` can't hold, and what can't be read. */
function entries(dir: string, walk: Walk): Entry[] {
  const unread = (path: string, error: unknown, slash = "") => void walk.found.push(`${nameOf(walk.appDir, path)}${slash}: it can't be read - ${message(error)}`);
  let names: string[];

  try {
    names = readdirSync(dir).sort();
  } catch (error) {
    return unread(dir, error, "/"), [];
  }

  return names.flatMap(entry => {
    const full = join(dir, entry);

    if (entry.startsWith(".") || entry === "node_modules") return [];

    try {
      const stat = lstatSync(full);

      if (stat.isSymbolicLink() && skipped(entry, false)) return [];
      if (stat.isSymbolicLink()) return walk.found.push(`${nameOf(walk.appDir, full)}: it is a link - app/ can't contain links; move the files in.`), [];

      return [{ entry, full, isDir: stat.isDirectory() }];
    } catch (error) {
      return unread(full, error), [];
    }
  });
}

/** A plain entry - code, never a route: fails on a `(name)` or a plugin's page below it, or a file still exporting a route role. */
async function plain(path: string, dir: boolean, walk: Walk): Promise<void> {
  if (dir) {
    let stray = /(^|\/)__/.test(nameOf(walk.appDir, path));

    for (const { entry, full, isDir } of entries(path, walk)) {
      if (reserved(entry, full, isDir, walk) || skipped(entry, isDir)) continue;
      if (!isDir && !UNDERSCORE.test(entry) && walk.modules.types?.has(extname(entry))) {
        if (stray || entry.startsWith("__")) continue;
        walk.found.push(`${nameOf(walk.appDir, full)}: unreachable page - its folder ${basename(path)}/ isn't a route. Name the folder (${basename(path)})/, or start a partial's name with \`_\`.`);
        stray = true;
        continue;
      }
      if (UNDERSCORE.test(entry) && isDir) walk.found.push(`${nameOf(walk.appDir, full)}/: ${ONE_FILE(entry)}`);
      else if (UNDERSCORE.test(entry) && !partial(entry, walk.modules.types)) walk.found.push(`${nameOf(walk.appDir, full)}: a \`_\` module has no address here - its folder ${basename(path)}/ isn't a route. Move it into a route folder, or name the folder (${basename(path)})/.`);
      else if (!isDir && !MODULE.has(extname(entry))) continue;
      else if (parenthesised(entry, isDir)) walk.found.push(`${nameOf(walk.appDir, full)}${isDir ? "/" : ""}: unreachable route - its folder ${basename(path)}/ isn't a route. Name the folder (${basename(path)})/ or move it.`);
      else await plain(full, isDir, walk);
    }

    return;
  }

  const source = readFileSync(path, "utf8");

  if (!MENTIONS.test(source)) return;

  const exports = new Set(await walk.modules.exports(source, path));

  if (!LEGACY.some(role => exports.has(role))) return;

  const ext = extname(path);
  const raw = basename(path, ext);

  const roles = LEGACY.filter(role => exports.has(role)).map(role => `\`${role}\``).join(", ");

  walk.legacy.push(`${nameOf(walk.appDir, path)}: plain names are code now - ${raw === "index" ? `rename the folder (${basename(dirname(path))})/` : `rename it (${raw})${ext}`}, or rename the export ${roles} if it isn't a route.`);
}

function assignAliases(node: RouteNode, used: Set<string>): void {
  const name = (/^\d/.test(node.name) ? "_" : "") + (node.name || "Index");

  if (node.kind || node.taken?.length) node.alias = unique(name + "Route", used);
  if (page(node) && node.key) node.frame = unique(name + "Level", used);

  for (const child of node.children) assignAliases(child, used);
}

function unique(alias: string, used: Set<string>): string {
  while (used.has(alias)) alias += "_";
  used.add(alias);

  return alias;
}

function collect(root: RouteNode, outDir: string, project: string) {
  const imports: string[] = [];
  const loaders: string[] = [];
  const files: [string, string][] = [];

  (function walk(node: RouteNode) {
    const loader = (alias: string, spec?: string) => {
      const file = sourceOf(node, project);
      const args = [!spec ? "undefined" : node === root ? `${alias}Module` : `() => import(${spec})`, JSON.stringify(file), "used"];

      const names = node.children.filter(child => !child.param && !child.content && claims(child)).map(child => child.segment);

      args.push(node.key || node.above!.length ? `{ level: ${JSON.stringify({ tag: file, ...(node.key && { key: node.key }) })}${node.taken?.length ? `, taken: ${JSON.stringify(node.taken)}` : ""}${node.above!.length ? `, above: ${JSON.stringify(node.above)}` : ""} }` : "undefined");
      args.push(String(node.key?.kind === "rest"));
      if (names.length && !page(node)) args.push(JSON.stringify(names));
      while (args.at(-1) === "undefined" || args.at(-1) === "false") args.pop();

      if (node === root && spec) imports.push(`import * as ${alias}Module from ${spec};`);
      else if (spec) files.push([file, alias]);

      loaders.push(`const ${alias} = route(${args.join(", ")});`);
    };

    if (node.frame) loader(node.frame);
    if (node.alias) loader(node.alias, node.file && !node.data ? JSON.stringify(importRel(outDir, node.file)) : undefined);

    node.children.forEach(walk);
  })(root);

  return { imports, loaders, files };
}

/** The paths a node serves - a param with a default its bare path too, and only the full one holds the routes below. */
function variantsOf({ key, segment }: RouteNode, marked = false): { to: string; full: boolean }[] {
  if (!key) return [{ to: segment, full: true }];
  if (key.kind === "rest") return [{ to: "*", full: true }];

  const to = `:${marked && key.kind === "number" ? "#" : ""}${key.name}`;

  return key.value === undefined ? [{ to, full: true }] : [{ to: "", full: false }, { to, full: true }];
}

const sourceOf = (node: RouteNode, project: string): string => relative(project, node.file ?? node.dir!).split(sep).join("/") + (node.file ? "" : "/");

/** Whether a folder's index is a page only - a function or Component, which frames nothing below. */
const page = (node: RouteNode) => !node.isLeaf && node.kind === "function";

function emitNode(node: RouteNode, isRoot: boolean, depth: number, contend = false, key?: string): string[] {
  const pad = "  ".repeat(depth);
  const label = node.label === undefined ? undefined : JSON.stringify(node.label);
  const meta = literal(node.meta);
  const as = node.alias;

  if (node.content) return route(pad, { label, meta, as }, []);

  const claim = node.lost ? [`${pad}  <Route none as={lost} />`] : node.isLeaf ? [] : [`${pad}  <Route none as={missing} />`];

  if (node.isLeaf) return variantsOf(node).flatMap(({ to, full }) => route(pad, { key: key && JSON.stringify(key), to, label, meta, as }, full && node.lost ? [...route(`${pad}  `, { label, meta, as: "Bare" }, []), ...claim] : []));

  const rivals = node.children.some(child => child.param);
  const content = node.children.find(child => child.content);
  const inner = node.children.filter(child => child !== content).sort((a, b) => Number(!!a.param) - Number(!!b.param) || (node.pages ? 0 : Math.sign(order(a) - order(b)))).flatMap(child => emitNode(child, false, depth + 1, rivals, node.pages && listing(child)));
  const own = page(node);
  const bare = content ? emitNode(content, false, depth + 1) : node.kind ? route(`${pad}  `, { label, meta, as: own ? as : "Bare" }, []) : [];
  const frame = own ? node.frame : as;
  if (!isRoot && !bare.length && !inner.length) return [];

  return variantsOf(node)
    .filter(({ full }) => full || bare.length)
    .flatMap(({ to, full }) => route(
      pad,
      { key: key && JSON.stringify(key), to: isRoot ? undefined : to, label, meta, as: frame ?? (contend ? "Through" : undefined) },
      full ? [...bare, ...inner, ...claim] : bare,
      isRoot ? "Root" : "Route",
    ));
}

/** `meta` as source, unless JSON can't carry it - then its Route class supplies it once mounted. */
function literal(meta: RouteNode["meta"]): string | undefined {
  if (!meta) return;

  try {
    const text = JSON.stringify(meta);
    return isDeepStrictEqual(JSON.parse(text), meta) ? text : undefined;
  } catch {
    return;
  }
}

const order = ({ meta }: RouteNode) => (Number.isFinite(meta?.order) ? (meta!.order as number) : Number.MAX_VALUE);

interface RouteProps {
  key?: string;
  to?: string;
  label?: string;
  meta?: string;
  as?: string;
}

function route(pad: string, attrs: RouteProps, children: string[], tag = "Route"): string[] {
  const props = Object.entries(attrs)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => (k === "to" ? ` ${k}="${v}"` : ` ${k}={${v}}`))
    .join("");

  const head = `${pad}<${tag}${props}`;

  return children.length ? [`${head}>`, ...children, `${pad}</${tag}>`] : [`${head} />`];
}

function pascal(s: string): string {
  return s
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join("");
}
