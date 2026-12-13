import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { moduleOf, type Value } from "@expressive/rpc/vite";

import type { Key } from "./params";
import { paramOf, parenthesised, renamed, routeOf, skipped } from "./names";
import { importRel, UNMATCHED } from "./project";
import { STYLE } from "./private";
import { scanExports } from "./scan";

const ROUTE_EXT = new Set([".tsx", ".jsx", ".ts", ".js"]);
const LEGACY = ["Page", "Layout", "Loading", "Catch", "Params"];
const MENTIONS = new RegExp(`\\b(${LEGACY.join("|")})\\b`);
const MARK = Symbol.for("@expressive/dev#route");
export const CALL = "call.ts";

/** Named route exports that no longer count, and what replaced each. */
const REMOVED: Record<string, string> = {
  Page: "protected Index() on the Route",
  Layout: "protected Layout() on the Route",
  Loading: "protected Fallback() on the Route",
  Catch: "protected Catch() on the Route",
  Params: "a [name] folder or file on the route's path - [id]/ or [id].tsx",
  label: "a label field",
  paths: "static paths()",
  Router: "removed - the root renders Router from @expressive/dev",
};

/** A module loaded at generation - its exports, or what loading it threw. */
export type Loaded = { module: Record<string, unknown>; component?: boolean } | { error: unknown };

/** How generation reads route modules: the names a source exports, and the modules themselves, imported in Node. */
export interface Modules {
  exports(source: string, path: string): Promise<Iterable<string>>;
  load(files: string[]): Promise<Loaded[]>;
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
  dir?: string;
  server?: Hidden[];
}

/** A `_` module in a folder: its file, and its name - `""` for `_/index.ts`. */
interface Hidden {
  file: string;
  module: string;
}

/** A `_` module: its file and name from the project, its calls' path below `base`, and whether it exports a gate. */
export interface ServerModule {
  file: string;
  name: string;
  path: string[];
  gate: boolean;
}

const RESERVED = ["NotFound", "Route", "Router", "Root", "Bare", "Through", "missing", "lost", "route", "used", "loads", "preload", "App"];

const ROOT_CATCH = `class Root extends Route {
  catch(error) {
    if (error instanceof NotFound) {
      this.fallback = <main><h1>404 - Not found</h1><p>No route matched.</p><a href="/">Home</a></main>;
      return;
    }
    console.error(error);
    return new Promise(retry => {
      this.fallback = <main><h1>Something went wrong</h1>{import.meta.env.DEV && <p>{error.message}</p>}<button onClick={() => retry()}>Try again</button><a href="/">Home</a></main>;
    });
  }
}`;

export async function generateRoutes(appDir: string, outDir: string, modules: Modules): Promise<string> {
  const root = await scanApp(appDir, modules);

  assignAliases(root, new Set(RESERVED));

  const { imports, loaders, files } = collect(root, outDir, dirname(appDir));
  const tree = emitNode(root, true, 2).join("\n");

  return [
    'import { NotFound, Route, Router } from "@expressive/dev";',
    ...imports,
    "",
    'const route = Route[Symbol.for("@expressive/dev#route")];',
    `const missing = Object.assign(() => { throw Object.assign(new NotFound(), { [Symbol.for("${UNMATCHED}")]: true }); }, { [Symbol.for("${UNMATCHED}")]: true });`,
    ...(tree.includes("as={lost}") ? ["const lost = () => { throw new NotFound(); };"] : []),
    "const Bare = () => null;",
    ...(tree.includes("as={Through}") ? ["const Through = props => props.children;"] : []),
    ROOT_CATCH,
    "",
    "export const used = new Set();",
    ...loaders,
    `const loads = { ${files.map(([file, alias]) => `${JSON.stringify(file)}: ${alias}`).join(", ")} };`,
    "export const preload = files => Promise.allSettled(files.map(file => loads[file]?.preload()));",
    "",
    'if (import.meta.hot) import.meta.hot.on("vite:afterUpdate", payload => window.dispatchEvent(new CustomEvent("expressive:route-update", { detail: payload.updates.map(update => update.path) })));',
    "",
    "const App = (props) => (\n  <Router {...props}>", tree, "  </Router>\n);\n",
    "export default App;\n",
  ].join("\n");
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

interface Walk {
  appDir: string;
  modules: Modules;
  found: string[];
  legacy: string[];
  named: boolean;
}

/**
 * The `_` modules in `app/`, each module's calls served at its path. Fails as generation does, and on a module whose calls
 * would sit under a prefix in `hosted` - `"assets"` for `build.assetsDir` - or `api`.
 */
export async function serverModules(appDir: string, modules: Modules, hosted: string[] = []): Promise<ServerModule[]> {
  const { list } = await scanApp(appDir, modules);
  const found: string[] = [];

  for (const { name, path, calls } of list)
    for (const first of path.length ? [path[0]] : calls) {
      const prefix = hosted.find(prefix => prefix.split("/")[0].toLowerCase() === first.toLowerCase());

      if (prefix) found.push(`${name}${path.length ? "" : `: ${first}()`} would serve /${first}, which the host serves for ${prefix}/ - rename it.`);
    }

  if (found.length) throw new Error(found.join("\n"));

  return list.map(({ file, name, path, gate }) => ({ file, name, path, gate }));
}

async function scanApp(appDir: string, modules: Modules): Promise<RouteNode & { list: Listed[] }> {
  const walk: Walk = { appDir, modules, found: [], legacy: [], named: false };
  const root = await scanDir(appDir, "", "", walk);
  const found = [...walk.found, ...(walk.named ? [] : walk.legacy)];

  if (found.length) throw new Error(found.join("\n"));

  await describe(root, walk);

  if (walk.found.length) throw new Error(walk.found.join("\n"));

  clash(root, walk);
  keyed(root, [], walk);

  if (walk.found.length) throw new Error(walk.found.join("\n"));

  const list = await listServer(root, appDir);

  if (list.found.length) throw new Error(list.found.join("\n"));

  return Object.assign(root, { list: list.modules });
}

type Listed = ServerModule & { calls: string[] };

const FUNCTION = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

const isAsync = (value: Value) => FUNCTION.has(value?.type ?? "") && !!(value as { async?: boolean }).async;

type Read = { gate: boolean; classDefault?: boolean; calls: string[] } | { error: string };

/** Each `_` module's gate, class default and async exports, or why it doesn't parse. */
async function readServer(root: RouteNode): Promise<Map<string, Read>> {
  const files: string[] = [];

  (function list(node: RouteNode) {
    for (const { file } of node.server ?? []) files.push(file);
    node.children.forEach(list);
  })(root);

  return new Map(await Promise.all(files.map(async (file): Promise<[string, Read]> => {
    const source = readFileSync(file, "utf8");

    try {
      const { exports: names, classDefault } = await scanExports(source, file);
      const { exports } = moduleOf(file, source);

      return [file, { gate: names.includes("default"), classDefault, calls: [...exports].filter(([key, value]) => key !== "default" && isAsync(value)).map(([key]) => key) }];
    } catch (error) {
      return [file, { error: message(error) }];
    }
  })));
}

/** Each `_` module with its path, failing one below params, one named like a route beside it, one that would serve `/api`, one that doesn't parse, and a gate with no call to gate. */
async function listServer(root: RouteNode, appDir: string) {
  const found: string[] = [];
  const modules: Listed[] = [];
  const read = await readServer(root);

  (function visit(node: RouteNode, path: string[], dynamic: boolean): boolean {
    const params = dynamic || !!ownKeys(node).length;
    const own = (node.server ?? []).map(({ file, module }) => {
      const name = nameOf(appDir, file);
      const scan = read.get(file)!;
      const { gate, classDefault, calls } = "error" in scan ? { gate: false, classDefault: false, calls: [] } : scan;
      const at = module ? [...path, module] : path;
      const child = module && node.children.find(child => child.segment.toLowerCase() === module.toLowerCase());

      if ("error" in scan) found.push(`${name}: it doesn't parse - ${scan.error}`);
      if (params) found.push(`${name}: its folder sits below params, which its calls have no page URL to fill from - move it to a folder without params and take ids as arguments.`);
      if (child) found.push(`${name} would serve /${at.join("/")}, which ${nameOf(appDir, child.dir ?? child.file!)}${child.dir ? "/" : ""} routes - rename one.`);
      if (!at.length) for (const call of calls.filter(call => call.toLowerCase() === "api")) found.push(`${name}: ${call}() would serve /api, which belongs to api/ - rename it.`);
      if (at[0]?.toLowerCase() === "api") found.push(`${name} would serve /api, which belongs to api/ - rename it.`);
      if (classDefault) found.push(`${name}: a \`_\` module's default is its gate - a function, not a class: export default () => { Session.new() }`);

      modules.push({ file, name, path: at, gate, calls });

      return { name, module, gate, calls: !!calls.length || "error" in scan };
    });

    const below = node.children.filter(child => !child.isLeaf).map(child => visit(child, [...path, child.segment], params)).some(Boolean);
    const any = below || own.some(({ calls }) => calls);

    for (const { name, module, gate, calls } of own)
      if (gate && !(module ? calls : any)) found.push(`${name}: its default gates nothing - ${module ? "the module exports no async function" : "no `_` module at or below its folder exports an async function"}. Export a call, or remove the gate.`);

    return any;
  })(root, [], false);

  return { found, modules };
}

/** Whether a node reaches the server's page patterns - a page at or below it. */
function claims(node: RouteNode): boolean {
  return !!node.kind || node.children.some(claims);
}

async function scanDir(dir: string, segment: string, name: string, walk: Walk): Promise<RouteNode> {
  const { appDir } = walk;
  const node = newNode({ segment, name, dir });
  const taken = new Map<string, string>();
  const params: string[] = [];

  for (const { entry, full, isDir } of entries(dir, walk)) {
    const ext = extname(entry);

    if (reserved(entry, full, isDir, walk) || skipped(entry, isDir)) continue;
    if (UNDERSCORE.test(entry) && !partial(entry, isDir)) {
      hidden(node, full, isDir, walk);
      continue;
    }
    if (!isDir && !ROUTE_EXT.has(ext)) continue;

    const wrong = renamed(entry, isDir, false);

    if (wrong) {
      walk.found.push(`${nameOf(appDir, full)}: ${wrong}`);
      continue;
    }

    const index = !isDir && basename(entry, ext) === "index";
    const raw = routeOf(entry, isDir);
    const param = paramOf(entry, isDir);

    if (!index && !raw && !param) {
      await plain(full, isDir, walk);
      continue;
    }

    if (raw || param) walk.named = true;

    const below = name + pascal(raw ?? param?.name ?? "");

    if (param) params.push(nameOf(appDir, full) + (isDir ? "/" : ""));

    if (isDir) {
      const child = await scanDir(full, raw ?? "", below, walk);

      if (param?.rest && child.children.length) walk.found.push(`${nameOf(appDir, full)}/: a rest param takes the rest of the path - nothing routes below it. Keep index alone in it.`);
      else if (!param?.rest || child.file) node.children.push(Object.assign(child, param && { param, isLeaf: param.rest }));
      continue;
    }

    const other = taken.get(index ? "" : raw ?? `[${param!.name}]`);

    if (other) {
      walk.found.push(`${nameOf(appDir, other)} and ${nameOf(appDir, full)} serve the same path - keep one.`);
      continue;
    }

    taken.set(index ? "" : raw ?? `[${param!.name}]`, full);
    await removed(full, walk);

    if (index) node.file = full;
    else node.children.push(newNode({ segment: raw ?? "", name: below, file: full, isLeaf: true, ...(param && { param }) }));
  }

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

/** Read each route module's `default` - its kind, and a route class's params, label, `catch()` and `paths()` from a sample instance. */
async function describe(root: RouteNode, walk: Walk) {
  const nodes: RouteNode[] = [];

  (function list(node: RouteNode) {
    if (node.file) nodes.push(node);
    node.children.forEach(list);
  })(root);

  const loaded = await walk.modules.load(nodes.map(node => node.file!));

  nodes.forEach((node, i) => {
    try {
      Object.assign(node, read(nameOf(walk.appDir, node.file!), loaded[i], node.isLeaf));
    } catch (error) {
      walk.found.push((error as Error).message);
    }
  });
}

const LOAD = "route modules load in Node at generation to read params and label";

/** A field's value as a param could take it - a string, a number or a list of strings. */
const GLOBALS = /\b(window|document|navigator|location|localStorage|sessionStorage|HTMLElement|customElements|requestAnimationFrame|matchMedia)\b is not defined/;

/** Why a module failed at generation - naming browser globals only where one was the cause. */
const threw = (error: unknown) => {
  const text = message(error);

  return GLOBALS.test(text) ? `${text} - keep browser globals out of module scope and field initialisers` : text;
};

function read(name: string, loaded: Loaded, leaf: boolean): Partial<RouteNode> {
  if ("error" in loaded) throw new Error(`${name}: ${LOAD}. Loading it threw: ${threw(loaded.error)}`);

  const value = loaded.module.default;

  if (value === undefined) {
    if (leaf) throw new Error(`${name}: a route module exports default - a function or Component page, or a class extending Route from @expressive/dev.`);
    return {};
  }

  if (typeof value != "function") throw new Error(`${name}: default must be a function or Component page, or a class extending Route from @expressive/dev.`);
  if (!/^class\b/.test(Function.prototype.toString.call(value))) return { kind: "function" };
  if (!(MARK in value)) {
    if (loaded.component) return { kind: "function" };
    throw new Error(`${name}: the default export ${value.name} is a class but extends neither Route from @expressive/dev nor Component from @expressive/mvc.`);
  }

  let sample: { label?: unknown; set(value: null): void };

  try {
    sample = new (value as unknown as new () => typeof sample)();
  } catch (error) {
    throw new Error(`${name}: ${LOAD}. new ${value.name}() threw: ${threw(error)}`);
  }

  try {
    const { label } = sample;

    if (Object.prototype.hasOwnProperty.call(sample, "params"))
      throw new Error(`${name}: a params field is gone - a param is a [name] folder or file on the route's path, [id]/ or [id].tsx, and the route takes it as a field: id = "".`);
    if (label !== undefined && typeof label != "string") throw new Error(`${name}: label must be a string.`);

    return {
      kind: "class",
      label,
      lost: overrides(value, "Default"),
      paths: typeof (value as { paths?: unknown }).paths == "function",
      fields: { ...sample },
    };
  } finally {
    sample.set(null);
  }
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Whether a route class declares `key` below `Route`. */
function overrides(type: Function, key: string): boolean {
  for (let proto = type.prototype; !Object.prototype.hasOwnProperty.call(proto.constructor, MARK); proto = Object.getPrototypeOf(proto))
    if (Object.prototype.hasOwnProperty.call(proto, key)) return true;

  return false;
}

/** Fails a leaf beside a folder of its name that routes anything, or differs from it in case. */
function clash(node: RouteNode, walk: Walk) {
  for (const leaf of node.children) {
    const folder = leaf.isLeaf && !leaf.param && node.children.find(other => !other.isLeaf && !other.param && other.segment.toLowerCase() === leaf.segment.toLowerCase());

    if (!folder) continue;
    if (folder.segment !== leaf.segment) walk.found.push(`${nameOf(walk.appDir, leaf.file!)} and the folder (${folder.segment})/ differ only in case - URLs match in any case, so name them alike.`);
    else if (folder.kind) walk.found.push(`${nameOf(walk.appDir, leaf.file!)} and ${nameOf(walk.appDir, folder.file!)} both serve /${leaf.segment} - keep one.`);
    else if (claims(folder)) walk.found.push(`${nameOf(walk.appDir, leaf.file!)} sits beside the folder (${folder.segment})/, which routes below /${leaf.segment} - a folder's page is its index; move it to (${folder.segment})/index${extname(leaf.file!)}.`);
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
    if (key.kind !== "rest") child.taken = node.children.filter(other => !other.param && claims(other)).map(other => other.segment.toLowerCase());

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

const UNDERSCORE = /^_(?!_)/;

/** A `_name` style file - a partial, plain code wherever it sits. */
const partial = (entry: string, dir: boolean) => !dir && STYLE.test(entry);

const INDEX = /^index\.[jt]sx?$/;

/** A `_` entry in a route folder: `_.ts` or `_/index.ts` the folder's server module, `_name.ts` or `_name/index.ts` a named one - failing another file, a file beside a folder of its name, and a `_` name inside. */
function hidden(node: RouteNode, full: string, dir: boolean, walk: Walk) {
  const name = nameOf(walk.appDir, full) + (dir ? "/" : "");
  const ext = extname(full);
  const raw = dir ? basename(full) : basename(full, ext);
  const fail = (problem: string) => void walk.found.push(`${name}: ${problem}`);

  if (!dir && !ROUTE_EXT.has(ext)) return fail("a `_` file is a server module, which is a script - keep other files in a `_` folder.");
  if (!dir && raw === "_" && existsSync(join(dirname(full), "_"))) return void walk.found.push(`${name} and ${nameOf(walk.appDir, join(dirname(full), "_"))}/ are one module - a \`_\` name is a file or a folder, never both; keep one.`);

  const below = dir ? entries(full, walk) : [];
  const index = below.filter(({ entry, isDir }) => INDEX.test(entry) && !isDir).map(({ entry }) => entry);

  inside(below, walk);
  if (dir && !index.length && raw !== "_") return fail(`a named module's folder holds it as index.ts - add one, or move these helpers into _/.`);
  if (index.length > 1) return void walk.found.push(`${name}${index[0]} and ${name}${index[1]} serve the same path - keep one.`);
  if (dir && !index.length) return;

  const file = dir ? join(full, index[0]) : full;
  const module = raw.slice(1);
  const other = node.server?.find(other => other.module === module);

  if (other) return void walk.found.push(`${nameOf(walk.appDir, other.file)} and ${nameOf(walk.appDir, file)} ${dirname(other.file) === dirname(file) ? "serve the same path -" : "are one module - a `_` name is a file or a folder, never both;"} keep one.`);

  (node.server ??= []).push({ file, module });
}

/** Fails a `_` name below a `_` folder - everything there is a helper. */
function inside(below: Entry[], walk: Walk) {
  for (const { entry, full, isDir } of below) {
    if (UNDERSCORE.test(entry) && !partial(entry, isDir)) walk.found.push(`${nameOf(walk.appDir, full)}${isDir ? "/" : ""}: a \`_\` name inside a \`_\` folder means nothing - everything there is a helper; rename it.`);
    if (isDir) inside(entries(full, walk), walk);
  }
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

/** A plain entry - code, never a route: fails on a `(name)` below it, or a file still exporting a route role. */
async function plain(path: string, dir: boolean, walk: Walk): Promise<void> {
  if (dir) {
    for (const { entry, full, isDir } of entries(path, walk)) {
      if (reserved(entry, full, isDir, walk) || skipped(entry, isDir)) continue;
      if (UNDERSCORE.test(entry) && !partial(entry, isDir)) walk.found.push(`${nameOf(walk.appDir, full)}${isDir ? "/" : ""}: a \`_\` module has no address here - its folder ${basename(path)}/ isn't a route. Move it into a route folder, or name the folder (${basename(path)})/.`);
      else if (!isDir && !ROUTE_EXT.has(extname(entry))) continue;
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

      const names = node.children.filter(child => !child.param && claims(child)).map(child => child.segment);

      args.push(node.key || node.above!.length ? `{ level: ${JSON.stringify({ tag: file, ...(node.key && { key: node.key }) })}${node.taken?.length ? `, taken: ${JSON.stringify(node.taken)}` : ""}${node.above!.length ? `, above: ${JSON.stringify(node.above)}` : ""} }` : "undefined");
      args.push(String(node.key?.kind === "rest"));
      if (names.length && !page(node)) args.push(JSON.stringify(names));
      while (args.at(-1) === "undefined" || args.at(-1) === "false") args.pop();

      if (node === root && spec) imports.push(`import * as ${alias}Module from ${spec};`);
      else if (spec) files.push([file, alias]);

      loaders.push(`const ${alias} = route(${args.join(", ")});`);
    };

    if (node.frame) loader(node.frame);
    if (node.alias) loader(node.alias, node.file && JSON.stringify(importRel(outDir, node.file)));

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

function emitNode(node: RouteNode, isRoot: boolean, depth: number, contend = false): string[] {
  const pad = "  ".repeat(depth);
  const label = node.label === undefined ? undefined : JSON.stringify(node.label);
  const as = node.alias;

  const claim = node.lost ? [`${pad}  <Route none as={lost} />`] : node.isLeaf ? [] : [`${pad}  <Route none as={missing} />`];

  if (node.isLeaf) return variantsOf(node).flatMap(({ to, full }) => route(pad, { to, label, as }, full && node.lost ? [`${pad}  <Route as={Bare} />`, ...claim] : []));

  const rivals = node.children.some(child => child.param);
  const inner = [...node.children].sort((a, b) => Number(!!a.param) - Number(!!b.param)).flatMap(child => emitNode(child, false, depth + 1, rivals));
  const own = page(node);
  const bare = node.kind ? [`${pad}  <Route as={${own ? as : "Bare"}} />`] : [];
  const frame = own ? node.frame : as;
  if (!isRoot && !bare.length && !inner.length) return [];

  return variantsOf(node)
    .filter(({ full }) => full || bare.length)
    .flatMap(({ to, full }) => route(
      pad,
      { to: isRoot ? undefined : to, label, as: frame ?? (contend ? "Through" : undefined) },
      full ? [...bare, ...inner, ...claim] : bare,
      isRoot ? "Root" : "Route",
    ));
}

interface RouteProps {
  to?: string;
  label?: string;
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
