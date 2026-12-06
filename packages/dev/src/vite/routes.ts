import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep } from "node:path";

import { namesOf, PARAMS, required, segments, variants, type Key } from "./params";
import { isOld, migration, oldNames, renamed, unrouted } from "./names";
import { importRel, UNMATCHED } from "./project";

export const ROUTE_EXT: ReadonlySet<string> = new Set([".tsx", ".jsx", ".ts", ".js"]);
const REMOTE = /^remote\.[cm]?[jt]s$/i;
const VIEW = /\.[jt]sx$/;
const PLACED = ["Page", "Layout", "Loading", "Catch"];
export const CALL = "call.ts";

const ROLES = [
  "Page",
  "Layout",
  "Loading",
  "Catch",
  "default",
] as const;

type Role = (typeof ROLES)[number];

export interface Scan {
  exports: Iterable<string>;
  classDefault?: boolean;
  modelDefault?: boolean;
  label?: string;
  routeParameter?: boolean;
  dropsChildren?: boolean;
  params?: Key[];
  content?: boolean;
  meta?: Record<string, unknown>;
}

export type ExportScanner = ((source: string, path: string) => Scan | Promise<Scan>) & { extensions?: ReadonlySet<string> };

interface RouteNode {
  segment: string;
  name: string;
  file?: string;
  exports: Set<string>;
  classDefault: boolean | undefined;
  modelDefault: boolean;
  dropsChildren?: boolean;
  label?: string;
  meta?: Record<string, unknown>;
  content?: boolean;
  children: RouteNode[];
  isLeaf: boolean;
  alias: Partial<Record<Role, string>>;
  hook?: string;
  params?: Key[];
  rest?: Key[];
  names?: string[];
  taken?: string[];
  level?: string;
}

/** Where a level's `Params` module is imported from - the plugin's virtual module by default. */
export type ParamsAt = (tag: string, file: string) => string;

export async function generateRoutes(appDir: string, outDir: string, scan: ExportScanner, paramsAt: ParamsAt = tag => PARAMS + tag): Promise<string> {
  const root = await scanApp(appDir, scan);

  const warn = (node: RouteNode) => {
    if (leafDefault(node) && node.modelDefault)
      console.warn(`${node.file}: a Model default without Page renders nothing.`);
    if (node.dropsChildren && (node.exports.has("Page") || node.exports.has("Layout") || node.children.some(renders)))
      console.warn(`${node.file}: the default never places its children - its Layout, Page and the routes below never show.`);
    node.children.forEach(warn);
  };
  warn(root);

  assignAliases(root, new Set(["NotFound", "Route", "Router", "DefaultCatch", "missing", "hook", "wrap", "watching", "Through", "Component", "Model"]));

  const { imports, loaders, tracked } = collectImports(root, outDir, dirname(appDir), paramsAt);
  const wrappers = collectWrappers(root, dirname(appDir));
  const tree = emitNode(root, true, 2, "null", outDir).join("\n");
  const pageImports = `{ ${[
    "NotFound",
    "Route",
    !root.exports.has("Router") && "Router",
  ].filter(Boolean).join(", ")} }`;
  const scoped = some(root, node => !!scopeOf(node));
  const either = some(root, node => !!node.hook);

  return [
    `import ${pageImports} from "@expressive/dev";`,
    ...((scoped || either) ? ['import { Model } from "@expressive/mvc";'] : []),
    "",
    ...imports,
    ...(scoped ? ["", `const wrapped = new WeakMap();
const wrap = (Type, children, file) => {
  if (Model.is(Type)) return children;
  if (/^class\\b/.test(String(Type))) throw new Error(file + ": the default export " + Type.name + " is a class but not a Model or Component.");
  let View = wrapped.get(Type);
  if (!View) {
    View = new Proxy(Type, { apply(target, receiver, args) {
      const check = result => { if (typeof result === "string") throw new Error(file + ": a function default is a component and must not return a string. Wrap text in a fragment."); return result; };
      const result = Reflect.apply(target, receiver, args);
      return result instanceof Promise ? result.then(check) : check(result);
    } });
    wrapped.set(Type, View);
  }
  return <View>{children}</View>;
};`] : []),
    ...(either ? [`const hook = (value, file) => { if (Model.is(value)) return value; if (/^class\\b/.test(String(value))) throw new Error(file + ": the default export " + value.name + " is a class but not a Model or Component."); };`] : []),
    ...(either || some(root, node => node.classDefault === true || !!node.names) ? ["const watching = (enter, source, leaf, params) => Object.assign(enter, { source, leaf, current: enter, params });"] : []),
    `const missing = () => { throw Object.assign(new NotFound(), { [Symbol.for("${UNMATCHED}")]: true }); };`,
    ...(!root.exports.has("Catch") ? ['const DefaultCatch = ({ error, retry }) => error instanceof NotFound ? <main><h1>404 - Not found</h1><p>No route matched.</p><a href="/">Home</a></main> : (console.error(error), <main><h1>Something went wrong</h1>{import.meta.env.DEV && <p>{error.message}</p>}<button onClick={retry}>Try again</button><a href="/">Home</a></main>);'] : []),
    ...(loaders.length ? ["", ...(tracked ? [LOAD] : []), ...loaders] : []),
    ...(wrappers.length ? ["", ...wrappers] : []),
    ...(tree.includes("as={Through}") ? ["", "const Through = props => props.children;"] : []),
    'if (import.meta.hot) import.meta.hot.on("vite:afterUpdate", payload => window.dispatchEvent(new CustomEvent("expressive:route-update", { detail: payload.updates.map(update => update.path) })));',
    "",
    "const App = (props) => (\n  <Router {...props}>", tree, "  </Router>\n);\n",
    "export default App;\n",
  ].join("\n");
}

/** Every page route's pattern, as the router matches it - `/blog/:slug`, `/docs/*` beside its bare `/docs` - and `!/shop/*` where a folder's `Catch` claims the rest. */
export async function pagePatterns(appDir: string, scan: ExportScanner): Promise<string[]> {
  const patterns: string[] = [];

  (function walk(node: RouteNode, path: string, full: boolean) {
    const own = node.rest ? `${path}/*` : path;

    if (hasPage(node)) patterns.push(...(own.endsWith("/*") ? [own.slice(0, -2) || "/", own] : [own || "/"]));
    if (!full) return;
    if (path && !path.includes(":") && !node.isLeaf && !node.rest && node.exports.has("Catch")) patterns.push(`!${path}/*`);

    for (const child of node.children)
      for (const { to, full } of variantsOf(child, true)) walk(child, below(path, to), full);
  })(await scanApp(appDir, scan), "", true);

  return patterns;
}

/**
 * Pages a build tries to render ahead. Fixed paths are listed;
 * below a `:param` or `*`, modules exporting `paths()` are returned to list their own.
 */
export async function staticPaths(appDir: string, scan: ExportScanner): Promise<{ paths: string[]; sources: string[] }> {
  const paths: string[] = [];
  const sources: string[] = [];

  (function walk(node: RouteNode, path: string, dynamic: boolean, full: boolean) {
    if ((dynamic || node.rest) && node.exports.has("paths") && !sources.includes(node.file!)) sources.push(node.file!);
    if (!dynamic && hasPage(node)) paths.push(path || "/");
    if (!full) return;

    for (const child of node.children)
      for (const { to, full } of variantsOf(child)) walk(child, below(path, to), dynamic || /(^|\/)[:*]/.test(to), full);
  })(await scanApp(appDir, scan), "", false, true);

  return { paths, sources };
}

const below = (path: string, to: string) => (to ? `${path}/${to}` : path);

const some = (node: RouteNode, test: (node: RouteNode) => boolean): boolean => test(node) || node.children.some(child => some(child, test));

function newNode(fields: Partial<RouteNode>): RouteNode {
  return { segment: "", name: "", exports: new Set(), classDefault: false, modelDefault: false, children: [], isLeaf: false, alias: {}, ...fields };
}

interface Walk {
  appDir: string;
  scan: ExportScanner;
  old: string[];
  routing: string[];
  found: string[];
}

async function scanApp(appDir: string, scan: ExportScanner): Promise<RouteNode> {
  const walk: Walk = { appDir, scan, old: oldNames(dirname(appDir)), routing: [], found: [] };
  const root = await scanDir(appDir, "", "", walk);
  const found = [...(walk.old.length ? [migration(walk.old, walk.routing)] : []), ...walk.found];

  if (found.length) throw new Error(found.join("\n"));

  (function reserve(node: RouteNode, dynamic: boolean) {
    const own = dynamic || !!node.params;

    for (const child of node.children) {
      if (child.taken && child.params![0].kind !== "rest")
        child.taken = node.children.filter(other => other !== child && claims(other, own)).map(other => other.segment.toLowerCase());

      reserve(child, own);
    }
  })(root, false);

  return root;
}

/** Whether a node's segment reaches the server's page patterns - a page at or below it, or a folder `Catch` claiming its unmatched paths off a param. */
function claims(node: RouteNode, dynamic: boolean): boolean {
  const own = dynamic || !!node.params;

  return hasPage(node) || (!own && !node.isLeaf && !node.rest && node.exports.has("Catch")) || node.children.some(child => claims(child, own));
}

async function scanDir(dir: string, segment: string, name: string, walk: Walk, taken = new Set<string>()): Promise<RouteNode> {
  const { appDir, scan } = walk;
  const node = newNode({ segment, name });
  const above = new Set(taken);
  const entries = readdirSync(dir);
  const index = entries.find(entry => ROUTE_EXT.has(extname(entry)) && basename(entry, extname(entry)) === "index");
  const own = index && (await scan(readFileSync(join(dir, index), "utf8"), join(dir, index))).params;

  if (own) {
    const rest = own.some(key => key.kind === "rest");

    if (rest && own.length > 1) throw new Error(`${join(dir, index)}: a rest param in an index stands alone - it takes what the routes below leave. Declare the other params on the folder above, or on a page.`);
    if (!rest && dir === appDir) throw new Error(`${join(dir, index)}: the root can't declare named Params - it has no segment of its own. Declare them on a folder's index or a page, or a rest param here: { path: [] as string[] }.`);

    node[rest ? "rest" : "params"] = own;
    node.names = namesOf(own, above);
  }

  const remote = entries.find(entry => REMOTE.test(entry) || (/^remote$/i.test(entry) && statSync(join(dir, entry)).isDirectory()));

  if (remote && !(await routable(join(dir, remote), scan))) throw new Error(moved(appDir, join(dir, remote)));

  for (const entry of entries) {
    const full = join(dir, entry);
    const isDir = statSync(full).isDirectory();
    const ext = extname(entry);

    if ((!isDir && !(scan.extensions ?? ROUTE_EXT).has(ext)) || unrouted(entry, isDir)) continue;

    const wrong = renamed(entry, isDir, false, dir === appDir);

    if (wrong) {
      if (!isOld(entry, isDir)) walk.found.push(`${nameOf(appDir, full)}: ${wrong}`);
      continue;
    }

    if (isDir) {
      node.children.push(await scanDir(full, entry, name + pascal(entry), walk, above));
      continue;
    }

    const raw = basename(entry, ext);
    const source = readFileSync(full, "utf8");
    const scanned = await scan(source, full);
    const exports = new Set(scanned.exports);
    const { classDefault, modelDefault, label, routeParameter, dropsChildren, params, content, meta } = scanned;

    if (raw !== "index" && !ROLES.some(role => exports.has(role))) {
      if (params) walk.found.push(`${nameOf(appDir, full)}: exports Params without a route role - export Page or a default, or name it _${entry}.`);
      else if (STAR.test(source)) console.warn(`${nameOf(appDir, full)}: export * hides what it re-exports, so it isn't routed - list Page, Layout, Loading, Catch or default by name to route it.`);
      continue;
    }

    if (exports.has("NotFound"))
      throw new Error(`${full}: the NotFound route export was removed. Import { NotFound } from "@expressive/dev" and export Catch = ({ error }) => error instanceof NotFound ? ... : ... .`);
    if (routeParameter)
      throw new Error(`${full}: default takes "route" - entry hooks no longer redirect by return value. In a page: import { Redirect } from "@expressive/dev"; throw new Redirect("/path").`);

    if (exports.has("label") && typeof label != "string")
      throw new Error(`${full} exports a label that is not a string literal.`);

    if (raw === "index" && content) {
      node.label ??= label;
      node.meta ??= meta;
    }

    if (raw === "index" && !content) {
      node.file = full;
      node.exports = exports;
      node.classDefault = classDefault;
      node.modelDefault = !!modelDefault;
      node.dropsChildren = dropsChildren;
      node.label = label ?? node.label;
      continue;
    }

    if (walk.old.length) walk.routing.push(`${nameOf(appDir, full)} → ${urlOf(appDir, dir, raw)}`);

    node.children.push(newNode({
      segment: raw === "index" ? "" : raw,
      name: name + pascal(raw),
      file: full,
      exports,
      classDefault,
      modelDefault: !!modelDefault,
      label,
      meta,
      content,
      isLeaf: true,
      ...(params && { params, names: namesOf(params, new Set(above)) }),
    }));
  }

  node.children.sort((a, b) => Math.sign(order(a) - order(b)) || 0);

  if (node.rest && !node.exports.has("Page")) walk.found.push(`${nameOf(appDir, node.file!)}: a rest param on an index is what its Page gets - export Page.`);

  const contents = node.children.filter(child => child.content && !child.segment).map(child => child.file);
  const content = contents[0];

  if (contents.length > 1) throw new Error(`${contents.join(" and ")} both serve the folder's page - keep one.`);
  if (content && (node.exports.has("Page") || node.rest)) throw new Error(`${content} and ${node.file} both serve the folder's page - keep one.`);

  for (const leaf of [...node.children]) {
    const folder = leaf.isLeaf && node.children.find(other => !other.isLeaf && other.segment.toLowerCase() === leaf.segment.toLowerCase());

    if (!folder) continue;
    if (folder.segment !== leaf.segment) throw new Error(`${leaf.file} and the folder ${folder.segment}/ differ only in case - URLs match in any case, so name them alike.`);
    if (leaf.params && (folder.params || folder.rest)) throw new Error(`${leaf.file}: a page with Params beside ${folder.file}, which declares Params too - /${leaf.segment}/… would be either. Declare them in one place.`);
    const other = ROLES.some(role => folder.exports.has(role)) ? folder.file : contentIndex(folder);

    if (!leaf.params?.some(required) && other) throw new Error(`${leaf.file} and ${other} both serve /${leaf.segment} - keep one.`);
    if (!leaf.params) continue;

    node.children.splice(node.children.indexOf(leaf), 1);
    folder.children.push(Object.assign(leaf, { segment: "", taken: [] }));
  }

  return node;
}

const STAR = /\bexport\s*\*\s*from\b/;

const LOAD = `export const used = new Set();
const loads = new Map();
const loadable = (file, run) => loads.set(file, [...(loads.get(file) ?? []), run]);
const load = (get, file, role) => {
  const fetch = () => Lazy.pending ??= get().then(
    m => {
      const value = m[role];
      if (typeof value != "function") Lazy.failed = { error: new Error(file + " resolved no component.") };
      else Lazy.loaded = role == "default" ? props => wrap(value, props.children, file) : value;
    },
    error => { Lazy.failed = { error }; },
  ).finally(() => { Lazy.pending = undefined; });
  const Lazy = props => {
    used.add(file);
    if (Lazy.loaded) return <Lazy.loaded {...props} />;
    if (Lazy.failed) { const { failed } = Lazy; Lazy.failed = undefined; throw failed.error; }
    throw fetch();
  };
  loadable(file, () => Lazy.loaded || fetch());
  return Lazy;
};
const model = (get, file) => {
  loadable(file, get);
  return () => (used.add(file), get().then(m => m.default));
};
export const preload = files => Promise.allSettled(files.flatMap(file => (loads.get(file) ?? []).map(run => run())));`;

const contentIndex = (node: RouteNode): string | undefined => node.children.find(child => child.content && !child.segment)?.file;

function order(node: RouteNode): number {
  if (node.content && !node.segment) return -Infinity;

  const order = node.meta?.order;

  return typeof order == "number" ? order : Number.MAX_SAFE_INTEGER;
}

const nameOf = (appDir: string, file: string) => relative(dirname(appDir), file).split(sep).join("/");

const urlOf = (appDir: string, dir: string, raw: string) => "/" + [...relative(appDir, dir).split(sep).filter(Boolean), raw].join("/");

async function routable(path: string, scan: ExportScanner): Promise<boolean> {
  if (statSync(path).isDirectory()) {
    for (const entry of readdirSync(path))
      if (VIEW.test(entry) || (await routable(join(path, entry), scan))) return true;

    return false;
  }

  if (!ROUTE_EXT.has(extname(path))) return false;

  const { exports } = await scan(readFileSync(path, "utf8"), path);

  return [...exports].some(name => PLACED.includes(name));
}

function moved(appDir: string, file: string): string {
  const folders = relative(appDir, dirname(file)).split(sep).filter(Boolean);
  const shown = nameOf(appDir, file) + (statSync(file).isDirectory() ? "/" : "");

  return `${shown}: server calls live in /api now - move it to ${["api", ...folders, "name.ts"].join("/")}`;
}

function assignAliases(node: RouteNode, used: Set<string>): void {
  const base = node.name || "Root";

  for (const role of ROLES) {
    if (!node.exports.has(role)) continue;

    const suffix = role !== "default" ? role : "Scope";

    node.alias[role] = unique(role === "Page" ? base : base + suffix, used);
  }

  if (node.alias.default && node.classDefault === undefined) node.hook = unique(base + "EnterHook", used);
  if (node.names) node.level = unique(base + "Params", used);

  for (const child of node.children) assignAliases(child, used);
}

function unique(alias: string, used: Set<string>): string {
  while (used.has(alias)) alias += "_";
  used.add(alias);

  return alias;
}

function collectImports(root: RouteNode, outDir: string, project: string, paramsAt: ParamsAt) {
  const imports: string[] = [];
  const loaders: string[] = [];
  let tracked = false;

  (function walk(node: RouteNode) {
    const roles = ROLES.filter(role => node.alias[role]);
    const router = node === root && node.exports.has("Router");

    if (node.level) imports.push(`import { level as ${node.level} } from ${JSON.stringify(paramsAt(sourceOf(node, project), node.file!))};`);

    if (node.file && (roles.length || router)) {
      const spec = JSON.stringify(importRel(outDir, node.file));
      if (lazy(node) && roles.length) tracked = true;
      if (lazy(node)) loaders.push(...roles.map(role => loaderFor(node, role, spec, sourceOf(node, project))));
      else imports.push(importFor(node, roles, spec, router));

      if (node.hook) {
        const file = JSON.stringify(sourceOf(node, project));
        loaders.push(`const ${node.hook} = watching(${lazy(node) ? `() => import(${spec}).then(m => hook(m.default, ${file}))` : `() => hook(${node.alias.default}, ${file})`}, ${file}, ${leafDefault(node) && !node.modelDefault}${ownParams(node)});`);
      }
    }

    node.children.forEach(walk);
  })(root);

  return { imports, loaders, tracked };
}

const isRoot = (node: RouteNode): boolean => !node.name;
const paramsOf = (node: RouteNode): string => (node.level ? `, { level: ${node.level}, names: ${JSON.stringify(node.names)}${node.taken?.length ? `, taken: ${JSON.stringify(node.taken)}` : ""} }` : "");

/** A node's own params binding - a rest index binds its page, not its scope. */
const ownParams = (node: RouteNode): string => (node.rest ? "" : paramsOf(node));

/** The paths a node serves - with Params, the bare path through the full one, and only the full one holds the routes below. */
function variantsOf(node: RouteNode, marked = false): { to: string; full: boolean }[] {
  const { params, names, segment } = node;

  if (!params) return [{ to: segment, full: true }];

  const named = marked ? names!.map((name, i) => (params[i].kind === "number" ? "#" + name : name)) : names!;

  return variants(params).map(count => ({ to: [segment, ...segments(params, named, count)].filter(Boolean).join("/"), full: count === params.length }));
}
const sourceOf = (node: RouteNode, project: string): string => relative(project, node.file!).split(sep).join("/");
const lazy = (node: RouteNode): boolean => !isRoot(node) && !node.alias.Loading && !node.alias.Catch;

function loaderFor(node: RouteNode, role: Role, spec: string, file: string): string {
  const call = role === "default" && node.classDefault === true ? "model" : "load";
  const args = [`() => import(${spec})`, JSON.stringify(file), ...(call == "load" ? [JSON.stringify(role)] : [])];

  return `const ${node.alias[role]} = ${call}(${args.join(", ")});`;
}

function importFor(node: RouteNode, roles: Role[], spec: string, router: boolean): string {
  const named = roles.filter(role => role !== "default").map(role => `${role} as ${node.alias[role]}`);
  if (router) named.push("Router");
  const namedClause = named.length ? `{ ${named.join(", ")} }` : undefined;
  const clause = [node.alias.default, namedClause].filter(Boolean).join(", ");

  return `import ${clause} from ${spec};`;
}

const leafDefault = (node: RouteNode): boolean => !!node.file && !node.children.length && !node.exports.has("Page") && node.exports.has("default");

const hasPage = (node: RouteNode): boolean => node.exports.has("Page") || (!!node.file && !node.children.length && node.exports.has("default"));

const renders = (node: RouteNode): boolean => hasPage(node) || node.children.some(renders);

const scopeOf = (node: RouteNode): string | undefined => node.alias.default;


function collectWrappers(root: RouteNode, project: string): string[] {
  const wrappers: string[] = [];

  (function walk(node: RouteNode) {
    node.children.forEach(walk);
    if (!node.alias.default || node.classDefault === true) return;
    const file = JSON.stringify(sourceOf(node, project));
    const alias = node.alias.default + "d";
    const layout = node.alias.Layout ? `<${node.alias.Layout}>{props.children}</${node.alias.Layout}>` : "props.children";
    wrappers.push(`const ${alias} = props => ${lazy(node) ? `<${node.alias.default}>{${layout}}</${node.alias.default}>` : `wrap(${node.alias.default}, ${layout}, ${file})`};`);
  })(root);

  return wrappers;
}

function emitNode(node: RouteNode, isRoot: boolean, depth: number, slot: string, outDir: string, contend = false): string[] {
  const pad = "  ".repeat(depth);
  const { Page, Layout, Loading, Catch } = node.alias;
  const label = node.label === undefined ? undefined : JSON.stringify(node.label);
  const meta = node.meta && JSON.stringify(node.meta);
  const { hook } = node;
  const source = node.file && JSON.stringify(sourceOf(node, dirname(outDir)));
  const params = ownParams(node);
  const enter =
    node.classDefault === true ? `watching(() => ${lazy(node) ? `${node.alias.default}()` : node.alias.default}, ${source}, ${leafDefault(node) && !node.modelDefault}${params})` :
    hook ?? (params ? `watching(() => {}, ${source}, false${params})` : undefined);
  const scope = scopeOf(node);

  const own = Loading ? `<${Loading} />` : undefined;
  const isScope = isRoot || node.children.length > 0 || !!Layout || (!node.isLeaf && !!Catch) || !!scope || !!node.rest;

  if (!isScope)
    return Page ? variantsOf(node).flatMap(({ to }) => route(pad, { to, label, meta, as: Page, enter, fallback: own ?? slot, Catch })) : [];

  const page: string[] = [];
  const inner: string[] = [];
  const childSlot = own ?? (Layout ? "null" : slot);

  const rivals = !!node.rest || node.children.some(child => !!child.params);

  for (const child of node.children)
    inner.push(...emitNode(child, false, depth + 1, childSlot, outDir, rivals));

  if (node.rest) inner.push(...route(pad + "  ", { to: "*", as: Page, enter: `watching(() => {}, ${source}, false${paramsOf(node)})`, fallback: childSlot }));
  else if (Page) page.push(...route(pad + "  ", { as: Page, fallback: childSlot }));

  if (!page.length && !inner.length && !Catch && !isRoot && !scope) return [];

  const as = scope && node.classDefault !== true ? scope + "d" : Layout ?? (contend ? "Through" : undefined);
  if (!node.isLeaf && (Catch || isRoot) && !node.rest) inner.push(`${pad}  <Route none as={missing} fallback={null} />`);

  return variantsOf(node)
    .filter(({ full }) => full || page.length)
    .flatMap(({ to, full }) => route(
      pad,
      { to: isRoot ? undefined : to, label, meta, as, enter, fallback: slot, Catch: Catch ?? (isRoot ? "DefaultCatch" : undefined) },
      full ? [...page, ...inner] : page,
    ));
}

interface RouteProps {
  to?: string;
  label?: string;
  meta?: string;
  as?: string;
  enter?: string;
  fallback?: string;
  Catch?: string;
}

function route(pad: string, attrs: RouteProps, children?: string[]): string[] {
  const props = Object.entries(attrs)
    .filter(([, v]) => v)
    .map(([k, v]) => (k === "to" ? ` ${k}="${v}"` : ` ${k}={${v}}`))
    .join("");

  const head = `${pad}<Route${props}`;

  return children
    ? [`${head}>`, ...children, `${pad}</Route>`]
    : [`${head} />`];
}

function pascal(s: string): string {
  return s
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join("");
}
