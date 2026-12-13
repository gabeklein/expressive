import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep } from "node:path";

import { namesOf, paramKeys, required, segments, variants, type Key } from "./params";
import { parenthesised, renamed, routeOf, skipped } from "./names";
import { importRel, UNMATCHED } from "./project";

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
  Params: 'a params field - params = { id: "" }',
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
  isLeaf: boolean;
  children: RouteNode[];
  kind?: "class" | "function";
  label?: string;
  lost?: boolean;
  paths?: boolean;
  keys?: Key[];
  names?: string[];
  taken?: string[];
  alias?: string;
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
  const patterns: string[] = [];

  (function walk(node: RouteNode, path: string, full: boolean) {
    const own = !node.isLeaf && hasRest(node) ? `${path}/*` : path;

    if (node.kind) patterns.push(...(own.endsWith("/*") ? [own.slice(0, -2) || "/", own] : [own || "/"]));
    if (!full) return;

    for (const child of node.children)
      for (const { to, full } of variantsOf(child, true)) walk(child, below(path, to), full);
  })(await scanApp(appDir, modules), "", true);

  return patterns;
}

/**
 * Pages a build tries to render ahead. Fixed paths are listed;
 * below a `:param` or `*`, modules whose route class has `static paths()` are returned to list their own.
 */
export async function staticPaths(appDir: string, modules: Modules): Promise<{ paths: string[]; sources: string[] }> {
  const paths: string[] = [];
  const sources: string[] = [];

  (function walk(node: RouteNode, path: string, dynamic: boolean, full: boolean) {
    if ((dynamic || hasRest(node)) && node.paths && !sources.includes(node.file!)) sources.push(node.file!);
    if (!dynamic && node.kind) paths.push(path || "/");
    if (!full) return;

    for (const child of node.children)
      for (const { to, full } of variantsOf(child)) walk(child, below(path, to), dynamic || /(^|\/)[:*]/.test(to), full);
  })(await scanApp(appDir, modules), "", false, true);

  return { paths, sources };
}

const below = (path: string, to: string) => `${path}/${to}`;

const hasRest = (node: RouteNode) => node.keys?.at(-1)?.kind === "rest";

/** The keys a node's own segments carry - a folder's rest is claimed below it instead. */
const ownKeys = (node: RouteNode): Key[] => (node.isLeaf ? node.keys ?? [] : (node.keys ?? []).filter(key => key.kind !== "rest"));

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

async function scanApp(appDir: string, modules: Modules): Promise<RouteNode> {
  const walk: Walk = { appDir, modules, found: [], legacy: [], named: false };
  const root = await scanDir(appDir, "", "", walk);
  const found = [...walk.found, ...(walk.named ? [] : walk.legacy)];

  if (found.length) throw new Error(found.join("\n"));

  await describe(root, walk);

  if (walk.found.length) throw new Error(walk.found.join("\n"));

  arrange(root);
  name(root, new Set());

  (function reserve(node: RouteNode, dynamic: boolean) {
    const own = dynamic || !!ownKeys(node).length;

    for (const child of node.children) {
      if (child.taken && child.keys![0].kind !== "rest")
        child.taken = node.children.filter(other => other !== child && claims(other, own)).map(other => other.segment.toLowerCase());

      reserve(child, own);
    }
  })(root, false);

  return root;
}

/** Whether a node's segment reaches the server's page patterns - a page at or below it. */
function claims(node: RouteNode, dynamic: boolean): boolean {
  const own = dynamic || !!ownKeys(node).length;

  return !!node.kind || node.children.some(child => claims(child, own));
}

async function scanDir(dir: string, segment: string, name: string, walk: Walk): Promise<RouteNode> {
  const { appDir } = walk;
  const node = newNode({ segment, name });
  const taken = new Map<string, string>();

  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const isDir = statSync(full).isDirectory();
    const ext = extname(entry);

    if (reserved(entry, full, isDir, walk)) continue;
    if ((!isDir && !ROUTE_EXT.has(ext)) || skipped(entry, isDir)) continue;

    const wrong = renamed(entry, isDir, false, dir === appDir);

    if (wrong) {
      walk.found.push(`${nameOf(appDir, full)}: ${wrong}`);
      continue;
    }

    const index = !isDir && basename(entry, ext) === "index";
    const raw = routeOf(entry, isDir);

    if (!index && !raw) {
      await plain(full, isDir, walk);
      continue;
    }

    if (raw) walk.named = true;

    if (isDir) {
      node.children.push(await scanDir(full, raw!, name + pascal(raw!), walk));
      continue;
    }

    const other = taken.get(index ? "" : raw!);

    if (other) {
      walk.found.push(`${nameOf(appDir, other)} and ${nameOf(appDir, full)} serve the same path - keep one.`);
      continue;
    }

    taken.set(index ? "" : raw!, full);
    await removed(full, walk);

    if (index) node.file = full;
    else node.children.push(newNode({ segment: raw!, name: name + pascal(raw!), file: full, isLeaf: true }));
  }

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

  if (root.keys?.some(key => key.kind !== "rest"))
    walk.found.push(`${nameOf(walk.appDir, root.file!)}: the root can't declare named params - it has no segment of its own. Declare them on a folder's index or a leaf, or a rest param here: params = { path: [] as string[] }.`);
}

const LOAD = "route modules load in Node at generation to read params and label";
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

  let sample: { params?: unknown; label?: unknown; set(value: null): void };

  try {
    sample = new (value as unknown as new () => typeof sample)();
  } catch (error) {
    throw new Error(`${name}: ${LOAD}. new ${value.name}() threw: ${threw(error)}`);
  }

  try {
    const { params, label } = sample;

    if (label !== undefined && typeof label != "string") throw new Error(`${name}: label must be a string.`);

    return {
      kind: "class",
      label,
      lost: overrides(value, "Default"),
      paths: typeof (value as { paths?: unknown }).paths == "function",
      ...(params !== undefined && { keys: paramKeys(name, params) }),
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

/** A leaf beside a folder of its name is its detail, moved below it - else they clash. */
function arrange(node: RouteNode) {
  for (const leaf of [...node.children]) {
    const folder = leaf.isLeaf && node.children.find(other => !other.isLeaf && other.segment.toLowerCase() === leaf.segment.toLowerCase());

    if (!folder) continue;
    if (folder.segment !== leaf.segment) throw new Error(`${leaf.file} and the folder (${folder.segment})/ differ only in case - URLs match in any case, so name them alike.`);
    if (leaf.keys && folder.keys) throw new Error(`${leaf.file}: a route with params beside ${folder.file}, which declares params too - /${leaf.segment}/… would be either. Declare them in one place.`);
    if (!leaf.keys?.some(required) && folder.kind) throw new Error(`${leaf.file} and ${folder.file} both serve /${leaf.segment} - keep one.`);
    if (!leaf.keys) continue;

    node.children.splice(node.children.indexOf(leaf), 1);
    folder.children.push(Object.assign(leaf, { segment: "", taken: [] }));
  }

  node.children.forEach(arrange);
}

/** Names for each node's keys that no ancestor's param already took. */
function name(node: RouteNode, taken: Set<string>) {
  const above = new Set(taken);

  if (node.keys) node.names = namesOf(node.keys, node.isLeaf ? new Set(above) : above);

  for (const child of node.children) name(child, above);
}

const nameOf = (appDir: string, file: string) => relative(dirname(appDir), file).split(sep).join("/");

/** Fails an entry whose name, or name in parentheses, starts with one `_`, which `app/` reserves - `__name` is left to tools. */
function reserved(entry: string, full: string, dir: boolean, walk: Walk) {
  const taken = UNDERSCORE.test(entry.replace(/^\(/, ""));

  if (taken) walk.found.push(`${nameOf(walk.appDir, full)}${dir ? "/" : ""}: \`_\` is reserved in app/ - rename it.`);

  return taken;
}

const UNDERSCORE = /^_(?!_)/;

/** A plain entry - code, never a route: fails on a `(name)` below it, or a file still exporting a route role. */
async function plain(path: string, dir: boolean, walk: Walk): Promise<void> {
  if (dir) {
    for (const entry of readdirSync(path).sort()) {
      const full = join(path, entry);
      const isDir = statSync(full).isDirectory();

      if (reserved(entry, full, isDir, walk) || (!isDir && !ROUTE_EXT.has(extname(entry))) || skipped(entry, isDir)) continue;
      if (parenthesised(entry, isDir)) walk.found.push(`${nameOf(walk.appDir, full)}${isDir ? "/" : ""}: unreachable route - its folder ${basename(path)}/ isn't a route. Name the folder (${basename(path)})/ or move it.`);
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
  if (node.kind) node.alias = unique((/^\d/.test(node.name) ? "_" : "") + (node.name || "Index") + "Route", used);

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
    if (node.alias) {
      const spec = JSON.stringify(importRel(outDir, node.file!));
      const file = sourceOf(node, project);
      const args = [node === root ? `${node.alias}Module` : `() => import(${spec})`, JSON.stringify(file), "used"];

      const names = node.children.filter(child => claims(child, false)).map(child => child.segment);

      args.push(node.keys?.length ? `{ level: ${JSON.stringify({ tag: file, keys: node.keys })}, names: ${JSON.stringify(node.names)}${node.taken?.length ? `, taken: ${JSON.stringify(node.taken)}` : ""} }` : "undefined");
      args.push(String(hasRest(node)));
      if (names.length) args.push(JSON.stringify(names));
      while (args.at(-1) === "undefined" || args.at(-1) === "false") args.pop();

      if (node === root) imports.push(`import * as ${node.alias}Module from ${spec};`);
      else files.push([file, node.alias]);

      loaders.push(`const ${node.alias} = route(${args.join(", ")});`);
    }

    node.children.forEach(walk);
  })(root);

  return { imports, loaders, files };
}

/** The paths a node serves - with params, the bare path through the full one, and only the full one holds the routes below. */
function variantsOf(node: RouteNode, marked = false): { to: string; full: boolean }[] {
  const { names, segment } = node;
  const keys = ownKeys(node);

  if (!keys.length) return [{ to: segment, full: true }];

  const named = marked ? keys.map((key, i) => (key.kind === "number" ? "#" + names![i] : names![i])) : names!;

  return variants(keys).map(count => ({ to: [segment, ...segments(keys, named, count)].filter(Boolean).join("/"), full: count === keys.length }));
}

const sourceOf = (node: RouteNode, project: string): string => relative(project, node.file!).split(sep).join("/");

function emitNode(node: RouteNode, isRoot: boolean, depth: number, contend = false): string[] {
  const pad = "  ".repeat(depth);
  const label = node.label === undefined ? undefined : JSON.stringify(node.label);
  const as = node.alias;

  const claim = hasRest(node) ? [`${pad}  <Route to="*" as={Bare} />`] : node.lost ? [`${pad}  <Route none as={lost} />`] : node.isLeaf ? [] : [`${pad}  <Route none as={missing} />`];

  if (node.isLeaf) return variantsOf(node).flatMap(({ to, full }) => route(pad, { to, label, as }, full && node.lost ? [`${pad}  <Route as={Bare} />`, ...claim] : []));

  const rivals = hasRest(node) || node.children.some(child => !!ownKeys(child).length);
  const inner = node.children.flatMap(child => emitNode(child, false, depth + 1, rivals));
  const bare = node.kind ? [`${pad}  <Route as={Bare} />`] : [];
  if (!isRoot && !bare.length && !inner.length) return [];

  return variantsOf(node)
    .filter(({ full }) => full || bare.length)
    .flatMap(({ to, full }) => route(
      pad,
      { to: isRoot ? undefined : to, label, as: as ?? (contend ? "Through" : undefined) },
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
