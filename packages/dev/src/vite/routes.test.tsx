// @vitest-environment happy-dom
// @vitest-environment-options { "url": "http://localhost/" }

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Component } from "@expressive/mvc";
import { Route } from "@expressive/url";
import { renderToString } from "@expressive/dom/server";
import { jsx } from "@expressive/dom/jsx-runtime";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { location, mount } from "../../test.setup";
import { routed } from "../server/compose";
import { generateRoutes, pagePatterns, routeTypes, serverModules, staticPaths, type Modules } from "./routes";
import { scanExports } from "./scan";

const PRAGMA = "/** @jsxImportSource @expressive/dom */\n";
const BUILD = join(import.meta.dirname, "../../build");

const modules: Modules = {
  name: "@expressive/web",
  exports: async (source, path) => (await scanExports(source, path)).exports,
  load: files =>
    Promise.all(files.map(file =>
      import(/* @vite-ignore */ file).then(module => ({ module, route: Route, component: module.default?.prototype instanceof Component }), error => ({ error })))),
};

const dirs: string[] = [];

beforeAll(() => mkdirSync(BUILD, { recursive: true }));
afterAll(() => rmSync(BUILD, { recursive: true, force: true }));
afterEach(() => {
  vi.restoreAllMocks();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function write(files: Record<string, string>) {
  const root = mkdtempSync(join(BUILD, "routes-"));
  dirs.push(root);

  for (const [file, src] of Object.entries(files)) {
    const full = join(root, /^(app|api|lib)\//.test(file) ? file : `app/${file}`);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, file.endsWith(".json") ? src : PRAGMA + src);
  }

  return root;
}

const generate = (files: Record<string, string>) => {
  const root = write(files);
  return generateRoutes(join(root, "app"), join(root, "out"), modules);
};

const patterns = (files: Record<string, string>) => pagePatterns(join(write(files), "app"), modules);
const listed = (files: Record<string, string>) => staticPaths(join(write(files), "app"), modules);
const servers = async (files: Record<string, string>, taken?: Record<string, string>) => {
  const root = write(files);
  const list = await serverModules(join(root, "app"), modules, taken);
  const problems = list.flatMap(({ problems }) => problems);

  if (problems.length) throw new Error(problems.join("\n"));

  return list.map(({ file, problems: _, ...module }) => ({ ...module, file: file.slice(root.length + 1) }));
};

async function app(files: Record<string, string>, path: string) {
  const root = write(files);
  const out = join(root, "out", "routes.tsx");

  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, PRAGMA + await generateRoutes(join(root, "app"), dirname(out), modules));
  location(path);

  const module = await import(/* @vite-ignore */ out);

  return { view: await mount(module.default), module, root };
}

function go(path: string) {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

const shows = (read: () => unknown, expected: unknown) => vi.waitFor(() => expect(read()).toBe(expected));
const update = (detail?: string[]) => window.dispatchEvent(new CustomEvent("expressive:route-update", { detail }));

const ROUTE = `import { Route } from "@expressive/web";`;
const PAGE = "export default () => <h1>page</h1>;";
const FRAME = `${ROUTE} export default class Home extends Route { Frame(props) { return <main>{props.children}</main>; } Index() { return <h1>home</h1>; } }`;

describe("codegen", () => {
  it("will render a lone root page as the root's index, with a 404 claim", async () => {
    const out = await generate({ "index.tsx": PAGE });

    expect(out).toContain('import * as IndexRouteModule from "../app/index.tsx";');
    expect(out).toContain('const IndexRoute = route(IndexRouteModule, "app/index.tsx", used);');
    expect(out).toMatch(/<Root>\s*<Route as={IndexRoute} \/>\s*<Route none as={missing} \/>\s*<\/Root>/);
    expect(out).toContain("export default App;");
    expect(out).not.toContain("Through");
  });

  it("will load a leaf on first entry, labelled by its class", async () => {
    const out = await generate({
      "index.tsx": PAGE,
      "(about).tsx": `${ROUTE} export default class About extends Route { label = "About us"; }`,
    });

    expect(out).toContain('const AboutRoute = route(() => import("../app/(about).tsx"), "app/(about).tsx", used);');
    expect(out).toContain('<Route to="about" label={"About us"} as={AboutRoute} />');
    expect(out).toContain('const loads = { "app/(about).tsx": AboutRoute };');
  });

  it("will route a [name] leaf below its folder, one route per path a default leaves out, a rest last", async () => {
    const out = await generate({
      "(post)/[slug].tsx": PAGE,
      "(list)/[page].tsx": `${ROUTE} export default class List extends Route { page = 1; }`,
      "(docs)/[...rest].tsx": `${ROUTE} export default class Docs extends Route { rest: string[] = []; }`,
    });

    expect(out).toMatch(/<Route to="post">\s*<Route to=":slug" as={PostSlugRoute} \/>/);
    expect(out).toMatch(/<Route to="list">\s*<Route to="" as={ListPageRoute} \/>\s*<Route to=":page" as={ListPageRoute} \/>/);
    expect(out).toContain('<Route to="*" as={DocsRestRoute} />');
    expect(out).toContain('{ level: {"tag":"app/(post)/[slug].tsx","key":{"name":"slug","kind":"string"}} }');
    expect(out).toContain('{"name":"page","kind":"number","value":1}');
    expect(out).toContain(", true);");
  });

  it("will route a [name] folder's pages below the param, its index the detail beside the folder's own list", async () => {
    const out = await generate({
      "(order)/index.tsx": PAGE,
      "(order)/(new).tsx": PAGE,
      "(order)/[id]/index.tsx": `${ROUTE} export default class Detail extends Route { id = 0; }`,
      "(order)/[id]/(log).tsx": PAGE,
    });

    expect(out).toMatch(/<Route to="order">\s*<Route as={OrderRoute} \/>\s*<Route to="new" as={OrderNewRoute} \/>\s*<Route to=":id" as={OrderIdRoute}>\s*<Route as={Bare} \/>\s*<Route to="log" as={OrderIdLogRoute} \/>/);
    expect(out).toContain('{ level: {"tag":"app/(order)/[id]/index.tsx","key":{"name":"id","kind":"number"}}, taken: ["new"] }');
    expect(out).toContain('{ level: {"tag":"app/(order)/[id]/(log).tsx"}, above: [{"name":"id","kind":"number"}] }');
  });

  it("will make a function index its folder's page alone, a param folder bound by a level of its own", async () => {
    const out = await generate({
      "(order)/[id]/index.tsx": PAGE,
      "(order)/[id]/(log).tsx": PAGE,
    });

    expect(out).toContain('const OrderIdLevel = route(undefined, "app/(order)/[id]/index.tsx", used, { level: {"tag":"app/(order)/[id]/index.tsx","key":{"name":"id","kind":"string"}} });');
    expect(out).toContain('const OrderIdRoute = route(() => import("../app/(order)/[id]/index.tsx"), "app/(order)/[id]/index.tsx", used, { level: {"tag":"app/(order)/[id]/index.tsx","key":{"name":"id","kind":"string"}} });');
    expect(out).toMatch(/<Route to=":id" as={OrderIdLevel}>\s*<Route as={OrderIdRoute} \/>\s*<Route to="log" as={OrderIdLogRoute} \/>/);
  });

  it("will claim the rest for a rest leaf beside a folder's pages, and pass a folder without a default through", async () => {
    const out = await generate({
      "(docs)/index.tsx": PAGE,
      "(docs)/(intro).tsx": PAGE,
      "(docs)/[...rest]/index.tsx": PAGE,
      "(shop)/(cart).tsx": PAGE,
    });

    expect(out).toMatch(/<Route to="docs">\s*<Route as={DocsRoute} \/>\s*<Route to="intro" as={DocsIntroRoute} \/>\s*<Route to="\*" as={DocsRestRoute} \/>\s*<Route none as={missing} \/>\s*<\/Route>/);
    expect(out).toMatch(/<Route to="shop">\s*<Route to="cart"/);
  });

  it("will pass a folder without a default through where a param contends, and guard a param folder without one", async () => {
    const out = await generate({
      "(shop)/(cart).tsx": PAGE,
      "[slug]/(view).tsx": PAGE,
    });

    expect(out).toMatch(/<Route to="shop" as={Through}>\s*<Route to="cart"/);
    expect(out).toContain("const Through = props => props.children;");
    expect(out).toContain('const SlugRoute = route(undefined, "app/[slug]/", used, { level: {"tag":"app/[slug]/","key":{"name":"slug","kind":"string"}}, taken: ["shop"] }, false, ["view"]);');
    expect(out).toMatch(/<Route to=":slug" as={SlugRoute}>\s*<Route to="view"/);
    expect(out).not.toContain('"app/[slug]/": SlugRoute');
  });

  it("will end each folder in a claim throwing NotFound, a Route overriding Default its own, on a leaf too", async () => {
    const out = await generate({
      "(blog)/index.tsx": `${ROUTE} export default class Blog extends Route { Default() { return null; } }`,
      "(blog)/(post).tsx": PAGE,
      "(help).tsx": `${ROUTE} export default class Help extends Route { Default() { return null; } }`,
      "(shop)/index.tsx": `${ROUTE} export default class Shop extends Route { catch() {} }`,
      "(shop)/(cart).tsx": PAGE,
    });

    expect(out).toMatch(/<Route to="post" as={BlogPostRoute} \/>\s*<Route none as={lost} \/>\s*<\/Route>/);
    expect(out).toMatch(/<Route to="help" as={HelpRoute}>\s*<Route as={Bare} \/>\s*<Route none as={lost} \/>\s*<\/Route>/);
    expect(out).toMatch(/<Route to="cart" as={ShopCartRoute} \/>\s*<Route none as={missing} \/>\s*<\/Route>/);
    expect(out).toContain("const lost = () => { throw new NotFound(); };");
  });

  it("will leave out a folder holding nothing to route", async () => {
    const out = await generate({ "index.tsx": PAGE, "(empty)/helper.ts": "export const x = 1;" });

    expect(out).not.toContain("empty");
  });

  it("will suffix an alias another route already took", async () => {
    const out = await generate({ "(a-b).tsx": PAGE, "(a_b).tsx": PAGE });

    expect(out).toMatch(/const ABRoute_? = route\(\(\) => import\("..\/app\/\(a-b\)\.tsx"\)/);
    expect(out).toMatch(/const ABRoute_? = route\(\(\) => import\("..\/app\/\(a_b\)\.tsx"\)/);
    expect(out).toContain("const ABRoute_ = ");
  });

  it("will route only (name) entries, leaving helpers, tests and declarations out", async () => {
    const out = await generate({
      "index.tsx": PAGE,
      "helper.ts": "export const x = 1;",
      "(about).test.tsx": PAGE,
      "(about).d.ts": "",
      "notes.md": "",
    });

    expect(out).not.toMatch(/helper|test|notes/);
  });
});

describe("generation errors", () => {
  const fails = (files: Record<string, string>) => expect(generate(files)).rejects;

  it("will name each removed export and what replaced it", async () => {
    await fails({ "index.tsx": "export const Page = () => null; export const Layout = () => null; export const Loading = null; export const Catch = null; export const Router = null;" })
      .toThrow("app/index.tsx: only default counts in a route module - Page: Index() on the Route; Layout: Frame() on the Route; Loading: Fallback() on the Route; Catch: Catch() on the Route; Router: removed - the generated root renders it.");
    await fails({ "(blog).tsx": 'export const Params = { slug: "" }; export const label = "Blog"; export const paths = () => []; export default () => null;' })
      .toThrow("app/(blog).tsx: only default counts in a route module - Params: a [name] folder or file on the route's path - [id]/ or [id].tsx; label: a label field; paths: static paths().");
  });

  it("will fail a module that can't load in Node, or whose class can't be sampled", async () => {
    const LOAD = "route modules load in Node at generation to read params and label.";
    const GLOBALS = " - keep browser globals out of module scope and field initialisers";

    await fails({ "(a).tsx": "throw new Error('no ledger'); export default () => null;" }).toThrow(`app/(a).tsx: ${LOAD} Loading it threw: no ledger`);
    await fails({ "(c).tsx": "throw new ReferenceError('document is not defined'); export default () => null;" }).toThrow(`app/(c).tsx: ${LOAD} Loading it threw: document is not defined${GLOBALS}`);
    await fails({ "(b).tsx": `${ROUTE} const width = () => { throw new ReferenceError("window is not defined"); }; export default class B extends Route { width = width(); }` }).toThrow(`app/(b).tsx: ${LOAD} new B() threw: window is not defined${GLOBALS}`);
    await expect(generateRoutes(join(write({ "index.tsx": PAGE }), "app"), "out", { ...modules, load: async () => [{ error: "gone" }] })).rejects.toThrow("Loading it threw: gone");
  });

  it("will fail a default that isn't a component or a route class", async () => {
    await fails({ "(a).tsx": "export const x = 1;" }).toThrow("app/(a).tsx: a route module exports default - a function or Component page, or a class extending Route from @expressive/web.");
    await fails({ "(b).tsx": "export default 5;" }).toThrow("app/(b).tsx: default must be a function or Component page, or a class extending Route from @expressive/web.");
    await fails({ "(c).tsx": `import { Model } from "@expressive/mvc"; export default class C extends Model {}` })
      .toThrow("app/(c).tsx: the default export C is a class but extends neither Route from @expressive/web nor Component from @expressive/mvc.");
    await fails({ "(d).tsx": `${ROUTE} export default class D extends Route { label = 5; }` }).toThrow("app/(d).tsx: label must be a string.");
    await fails({ "(e).tsx": `${ROUTE} export default class E extends Route { params = { id: "" }; }` })
      .toThrow('app/(e).tsx: a params field is gone - a param is a [name] folder or file on the route\'s path, [id]/ or [id].tsx, and the route takes it as a field: id = "".');
    await fails({ "(f).tsx": `${ROUTE} export default class F extends Route { Layout({ children }) { return children; } }` })
      .toThrow("app/(f).tsx: Layout is now Frame - rename it, and _Layout in its styles.");
  });

  it("will take Route from @expressive/url, and fail a class extending another copy's", async () => {
    const COPY = `import { Component } from "@expressive/mvc"; class Route extends Component { get anchor() { return ""; } get matched() { return false; } get matches() { return []; } }`;

    await expect(generate({ "(a).tsx": `import { Route } from "@expressive/url"; export default class A extends Route { label = "Ay"; }` })).resolves.toMatch(/<Route to="a" label={"Ay"}/);
    await fails({ "(b)/index.tsx": `${COPY} export default class B extends Route {}` })
      .toThrow("app/(b)/index.tsx: B extends Route from another copy of @expressive/url than the one @expressive/web uses");

    const load = async () => [{ module: { default: class C extends Route {} } }];

    await expect(generateRoutes(join(write({ "(c).tsx": PAGE }), "app"), "out", { ...modules, load })).rejects.toThrow("C extends Route, but @expressive/web didn't load");
  });

  it("will leave an index without a default as a plain folder", async () => {
    await expect(generate({ "(shop)/index.tsx": "export const x = 1;", "(shop)/(cart).tsx": PAGE })).resolves.toMatch(/<Route to="shop">/);
  });

  it("will fail a param its module can't type, one named for an ancestor's, two in a folder, a rest with routes below, and a default its folder's page serves", async () => {
    const error: Error = await generate({
      "index.tsx": PAGE,
      "(a)/[on].tsx": `${ROUTE} export default class A extends Route { on = true; }`,
      "(b)/[...rest].tsx": `${ROUTE} export default class B extends Route { rest = ""; }`,
      "(c)/[id]/[id]/(x).tsx": PAGE,
      "(g)/index.tsx": PAGE,
      "(g)/[page].tsx": `${ROUTE} export default class G extends Route { page = 1; }`,
      "(h)/[n]/index.tsx": `${ROUTE} export default class H extends Route { n = 0; }`,
      "(h)/[n]/(i).tsx": `${ROUTE} export default class I extends Route { n = ""; }`,
      "(j)/[list]/(k).tsx": `${ROUTE} export default class K extends Route { list: string[] = []; }`,
      "(l)/[...rest]/x.ts": "",
      "(m)/[id]/index.tsx": PAGE,
      "(m)/[id]/(o).tsx": `${ROUTE} export default class O extends Route { id = false; }`,
      "(m)/[id]/(p).tsx": `${ROUTE} export default class P extends Route { id = null as string | null; }`,
      "(m)/[id]/(q).tsx": `${ROUTE} export default class Q extends Route { id = undefined as string | undefined; }`,
    }).catch(error => error);

    expect(error.message.split("\n").sort()).toEqual([
      "app/(a)/[on].tsx: on is a URL param - declare it on = \"\" or on = 0.",
      "app/(b)/[...rest].tsx: rest is the rest of the path - declare it rest: string[] = [].",
      "app/(c)/[id]/[id]/: [id] is a param above it already - rename one.",
      "app/(g)/[page].tsx and app/(g)/index.tsx both serve the folder's path - [page] has a default, so its bare path is the folder's; keep one.",
      "app/(h)/[n]/(i).tsx: n is the [n] param above it, typed by app/(h)/[n]/index.tsx - declare it n = 0, or change its type there.",
      "app/(j)/[list]/(k).tsx: list is the [list] param above it, a string, as app/(j)/[list]/ has no index to type it - declare it list = \"\", or change its type there.",
      "app/(m)/[id]/(o).tsx: id is the [id] param above it, a string, as app/(m)/[id]/index.tsx is not a Route - declare it id = \"\", or change its type there.",
      "app/(m)/[id]/(p).tsx: id is the [id] param above it, a string, as app/(m)/[id]/index.tsx is not a Route - declare it id = \"\", or change its type there.",
    ]);
    expect((await generate({ "(d)/[x].tsx": PAGE, "(d)/[y]/(z).tsx": PAGE, "(e)/[...rest]/(f).tsx": PAGE }).catch(error => error)).message.split("\n").sort()).toEqual([
      "app/(d)/[x].tsx and app/(d)/[y]/ each take the segment after /d - a folder holds one param; keep one.",
      "app/(e)/[...rest]/: a rest param takes the rest of the path - nothing routes below it. Keep index alone in it.",
    ]);
  });

  it("will fail a leaf beside a folder of its name that serves the same path, or differs in case", async () => {
    await fails({ "(a).tsx": PAGE, "(a)/index.tsx": PAGE }).toThrow(/\(a\)\.tsx and .*\(a\)\/index\.tsx both serve \/a - keep one\./);
    await fails({ "(b).tsx": PAGE, "(B)/(c).tsx": PAGE }).toThrow(/\(b\)\.tsx and the folder \(B\)\/ differ only in case/);
    await fails({ "(c)/[id].tsx": PAGE, "(c)/[id]/index.tsx": PAGE }).toThrow("app/(c)/[id]/ and app/(c)/[id].tsx each take the segment after /c - a folder holds one param; keep one.");
  });

  it("will prefix an alias that would start with a digit", async () => {
    const out = await generate({ "(404).tsx": PAGE });

    expect(out).toContain("const _404Route = route(");
    expect(out).toContain('<Route to="404" as={_404Route} />');
  });

  it("will fail two modules of one route, a leaf or a folder's index", async () => {
    await fails({ "(about).ts": "export default () => null;", "(about).tsx": PAGE }).toThrow("app/(about).ts and app/(about).tsx serve the same path - keep one.");
    await fails({ "(shop)/index.ts": "export default () => null;", "(shop)/index.tsx": PAGE }).toThrow("app/(shop)/index.ts and app/(shop)/index.tsx serve the same path - keep one.");
  });

  it("will fail a leaf beside a folder of its name that routes anything, and keep one beside a folder of code", async () => {
    const moved = "app/(a).tsx sits beside the folder (a)/, which routes below /a - a folder's page is its index; move it to (a)/index.tsx.";

    await fails({ "index.tsx": PAGE, "(a).tsx": PAGE, "(a)/(b).tsx": PAGE }).toThrow(moved);
    await fails({ "index.tsx": PAGE, "(a).tsx": PAGE, "(a)/[id].tsx": PAGE }).toThrow(moved);

    const { view } = await app({ "index.tsx": FRAME, "(a).tsx": "export default () => <p>a</p>;", "(a)/format.ts": "export const x = 1;" }, "/a");

    await shows(() => view.textContent, "a");
  });

  it("will fail old names, plain files still exporting a route role, and (name) routes no route reaches", async () => {
    await fails({ "[].tsx": PAGE }).toThrow("app/[].tsx: a param needs a name - [id].tsx.");
    await fails({ "about.tsx": "export const Page = () => null;" }).toThrow("app/about.tsx: plain names are code now - rename it (about).tsx, or rename the export `Page` if it isn't a route.");
    await fails({ "shop/index.tsx": "export const Layout = () => null;" }).toThrow("app/shop/index.tsx: plain names are code now - rename the folder (shop)/, or rename the export `Layout` if it isn't a route.");
    await fails({ "shop/(cart).tsx": PAGE }).toThrow("app/shop/(cart).tsx: unreachable route - its folder shop/ isn't a route. Name the folder (shop)/ or move it.");
    await fails({ "shop/(cart)/index.tsx": PAGE }).toThrow("app/shop/(cart)/: unreachable route");
  });

  it("will fail a _ name that is no server module, any _ folder, and a route name starting with one _", async () => {
    const error: Error = await generate({
      "index.tsx": PAGE,
      "_.tsx": PAGE,
      "_/helper.ts": "",
      "(_y).tsx": PAGE,
      "(_z)/index.tsx": PAGE,
      "_notes.md": "",
      "_old.cjs": "",
      "_older.cts": "",
      "util/deep/_x.ts": "",
      "util/_y/a.ts": "",
      "util/(_w).ts": "",
      "_lib/a.ts": "",
      "_r/index.ts": "",
      "_s.ts": "",
      "_s.tsx": "",
      "_:id.ts": "",
      "_100%.ts": "",
      "_a#b.ts": "",
      "_why?.ts": "",
      "_index.ts": "",
      "_index.mts": "",
      "(shop)/__snapshots__/a.snap": "",
      "__mocks__/a.ts": "",
    }).catch(error => error);

    expect(error.message.split("\n").sort()).toEqual([
      "app/(_y).tsx: a route name can't start with `_` - `_` names are server modules; rename it.",
      "app/(_z)/: a route name can't start with `_` - `_` names are server modules; rename it.",
      "app/_.tsx: a folder's own server module is _index.tsx - rename it.",
      "app/_/: `_` names are server modules, and a module is one file - the folder's own is _index.ts; put support code for it in api/.",
      "app/_100%.ts: a `_` module's name can't hold \", :, *, #, ?, % or \\ - they would break its path; rename it.",
      "app/_:id.ts: a `_` module's name can't hold \", :, *, #, ?, % or \\ - they would break its path; rename it.",
      "app/_a#b.ts: a `_` module's name can't hold \", :, *, #, ?, % or \\ - they would break its path; rename it.",
      "app/_index.mts and app/_index.ts serve the same path - keep one.",
      "app/_lib/: `_` names are server modules, and a module is one file - put support code for it in api/.",
      "app/_notes.md: a `_` file is a server module, which is a script - rename it without the `_`.",
      "app/_old.cjs: a `_` file is a server module, which is an ES module - rename it _old.js.",
      "app/_older.cts: a `_` file is a server module, which is an ES module - rename it _older.ts.",
      "app/_r/: `_` names are server modules, and a module is one file - put support code for it in api/.",
      "app/_s.ts and app/_s.tsx serve the same path - keep one.",
      "app/_why?.ts: a `_` module's name can't hold \", :, *, #, ?, % or \\ - they would break its path; rename it.",
      "app/util/(_w).ts: a route name can't start with `_` - `_` names are server modules; rename it.",
      "app/util/_y/: `_` names are server modules, and a module is one file - put support code for it in api/.",
      "app/util/deep/_x.ts: a `_` module has no address here - its folder deep/ isn't a route. Move it into a route folder, or name the folder (deep)/.",
    ]);
  });

  it("will leave a __name to tools", async () => {
    await expect(generate({ "index.tsx": PAGE, "__snapshots__/a.snap": "", "(shop)/__mocks__/a.ts": "", "(shop)/index.tsx": PAGE })).resolves.toBeDefined();
  });

  it("will keep a plain file exporting a role as code once a (name) route exists", async () => {
    await expect(generate({
      "(about).tsx": PAGE,
      "about.tsx": "export const Page = () => null;",
      "x.tsx": "export const Pages = 1; // Page",
      "y.tsx": "export const Other = 1; // Page",
      "util/readme.md": "Page",
      "util/a.test.tsx": "export const Page = 1;",
    })).resolves.toContain("AboutRoute");
  });
});

describe("serverModules", () => {
  const CALL = "export async function save() {}";
  const GATE = "export default () => {};";

  it("will list each _ module at its folder's path, a named one below it, with whether it gates", async () => {
    expect(await servers({
      "index.tsx": PAGE,
      "_index.ts": GATE + CALL,
      "(admin)/index.tsx": PAGE,
      "(admin)/_index.ts": CALL + " export let later;",
      "(admin)/_report.ts": GATE + CALL,
      "(admin)/_named.mts": CALL,
      "(admin)/_report.test.ts": "",
      "(admin)/(claims)/index.tsx": PAGE,
      "(admin)/(users).tsx": PAGE,
      "(admin)/_users.ts": CALL,
      "(claim)/index.tsx": PAGE,
      "(claim)/[id]/index.tsx": `${ROUTE} export default class Claim extends Route { id = ""; }`,
      "(claim)/_index.ts": CALL,
      "(plain)/_index.ts": GATE + CALL,
    })).toEqual([
      { file: "app/_index.ts", name: "app/_index.ts", path: [], gate: true },
      { file: "app/(admin)/_index.ts", name: "app/(admin)/_index.ts", path: ["admin"], gate: false },
      { file: "app/(admin)/_named.mts", name: "app/(admin)/_named.mts", path: ["admin", "named"], gate: false },
      { file: "app/(admin)/_report.ts", name: "app/(admin)/_report.ts", path: ["admin", "report"], gate: true },
      { file: "app/(admin)/_users.ts", name: "app/(admin)/_users.ts", path: ["admin", "users"], gate: false },
      { file: "app/(claim)/_index.ts", name: "app/(claim)/_index.ts", path: ["claim"], gate: false },
      { file: "app/(plain)/_index.ts", name: "app/(plain)/_index.ts", path: ["plain"], gate: true },
    ]);
  });

  it("will keep a _ module beside a root rest param and a gate over calls below it, reading a re-exported default as a gate but not export *", async () => {
    expect((await servers({
      "index.tsx": PAGE,
      "[...rest].tsx": PAGE,
      "_index.ts": GATE,
      "(b)/_index.ts": GATE,
      "(b)/(c)/_x.ts": CALL,
      "(d)/_index.ts": "export { default } from '../../lib/gate';",
      "(d)/_x.ts": CALL,
      "(e)/_index.ts": "export { gate as default } from './_g'; " + CALL,
      "(e)/_g.ts": "export const gate = () => {}; " + CALL,
      "(f)/_index.ts": "export * from './_g'; " + CALL,
      "(f)/_g.ts": GATE + CALL,
    })).map(({ name, gate }) => [name, gate])).toEqual([
      ["app/_index.ts", true],
      ["app/(b)/_index.ts", true],
      ["app/(b)/(c)/_x.ts", false],
      ["app/(d)/_index.ts", true],
      ["app/(d)/_x.ts", false],
      ["app/(e)/_g.ts", false],
      ["app/(e)/_index.ts", true],
      ["app/(f)/_g.ts", true],
      ["app/(f)/_index.ts", false],
    ]);
  });

  it("will serve a _ module in a [name] folder at the param's path, beside the static names there", async () => {
    expect((await servers({
      "index.tsx": PAGE,
      "[...rest].tsx": PAGE,
      "_index.ts": CALL,
      "(order)/index.tsx": PAGE,
      "(order)/_index.ts": CALL,
      "(order)/[id]/index.tsx": `${ROUTE} export default class Order extends Route { id = ""; }`,
      "(order)/[id]/_index.ts": GATE + CALL,
      "(order)/[id]/_notes.ts": CALL,
      "(order)/[id]/(line)/[n]/_index.ts": CALL,
      "(order)/[id]/(line)/[n]/index.tsx": PAGE,
    })).map(({ name, path }) => [name, path.join("/")])).toEqual([
      ["app/_index.ts", ""],
      ["app/(order)/_index.ts", "order"],
      ["app/(order)/[id]/_index.ts", "order/:id"],
      ["app/(order)/[id]/_notes.ts", "order/:id/notes"],
      ["app/(order)/[id]/(line)/[n]/_index.ts", "order/:id/line/:n"],
    ]);
  });

  it("will fail a static module's call that one beside a param serves too, for that value", async () => {
    const error: Error = await servers({
      "index.tsx": PAGE,
      "(vault)/[id]/index.tsx": PAGE,
      "(vault)/[id]/_index.ts": "export async function x() {} export async function y() {}",
      "(vault)/_ledger.ts": "export async function x() {} export async function z() {}",
      "(vault)/(open)/_index.ts": "export async function y() {}",
    }).catch(error => error);

    expect(error.message.split("\n").sort()).toEqual([
      "app/(vault)/(open)/_index.ts: y() would serve /vault/open/y, which app/(vault)/[id]/_index.ts's y() at /vault/:id/y serves for that value - rename one.",
      "app/(vault)/_ledger.ts: x() would serve /vault/ledger/x, which app/(vault)/[id]/_index.ts's x() at /vault/:id/x serves for that value - rename one.",
    ]);
  });

  it("will fail a static module's class where one beside a param, or a call, serves at its address too", async () => {
    const error: Error = await servers({
      "index.tsx": PAGE,
      "(vault)/[id]/index.tsx": PAGE,
      "(vault)/[id]/_index.ts": "import { Table } from 'store'; export class UserNote extends Table {} export class Memo extends Table {}",
      "(vault)/_ledger.ts": "import { Table } from 'store'; export class UserNote extends Table {} export async function memo() {}",
    }).catch(error => error);

    expect(error.message.split("\n").sort()).toEqual([
      "app/(vault)/_ledger.ts: UserNote would serve /vault/ledger/user-note, which app/(vault)/[id]/_index.ts's UserNote at /vault/:id/user-note serves for that value - rename one.",
      "app/(vault)/_ledger.ts: memo() would serve /vault/ledger/memo, which app/(vault)/[id]/_index.ts's Memo at /vault/:id/memo serves for that value - rename one.",
    ]);
  });

  it("will pass a static module's call where its folder routes a page, which a param beside it never takes", async () => {
    const listed = await servers({
      "index.tsx": PAGE,
      "(order)/[id]/index.tsx": PAGE,
      "(order)/[id]/_index.ts": "export async function save() {}",
      "(order)/(new)/index.tsx": PAGE,
      "(order)/(new)/_index.ts": "export async function save() {}",
    });

    expect(listed.map(({ name, path }) => [name, path.join("/")])).toEqual([
      ["app/(order)/(new)/_index.ts", "order/new"],
      ["app/(order)/[id]/_index.ts", "order/:id"],
    ]);
  });

  it("will fail a _ module in a rest folder, which leaves its calls no path", async () => {
    await expect(servers({ "index.tsx": PAGE, "(docs)/[...rest]/index.tsx": PAGE, "(docs)/[...rest]/_index.ts": CALL })).rejects.toThrow("app/(docs)/[...rest]/_index.ts: [...rest] takes the rest of the path, leaving its calls none - move it to the folder above and take the path as an argument.");
  });

  it("will fail a _ module named for a route folder beside it, a class gate, and a gate over nothing", async () => {
    const error: Error = await servers({
      "index.tsx": PAGE,
      "_api.ts": CALL,
      "_index.ts": "export async function api() {}",
      "(api)/_index.ts": CALL,
      "(room)/index.tsx": PAGE,
      "(room)/(chat)/index.tsx": PAGE,
      "(room)/(chat)/_index.ts": CALL,
      "(room)/_chat.ts": CALL,
      "(admin)/(claims)/index.tsx": PAGE,
      "(admin)/_claims.ts": CALL,
      "(admin)/(Pair)/index.tsx": PAGE,
      "(admin)/(Pair)/[id].tsx": PAGE,
      "(admin)/_pair.ts": CALL,
      "(a)/_index.ts": GATE,
      "(a)/_n.ts": GATE,
      "(b)/_n.ts": GATE + "; export class Note extends Table {}",
      "(c)/_n.ts": GATE + "; export class Taken extends Error {}",
      "(e)/_class.ts": "export default class Gate {} " + CALL,
    }).catch(error => error);

    expect(error.message.split("\n").sort()).toEqual([
      "app/(a)/_index.ts: `_` names are server modules, and its default gates nothing - no `_` module at or below its folder exports an async function or a remote class. Export a call, or remove the gate.",
      "app/(a)/_n.ts: `_` names are server modules, and its default gates nothing - the module exports no async function or remote class. Export a call, or remove the gate.",
      "app/(admin)/_claims.ts: `(claims)` is a folder: its server module is `app/(admin)/(claims)/_index.ts`.",
      "app/(admin)/_pair.ts: `(Pair)` is a folder: its server module is `app/(admin)/(Pair)/_index.ts`.",
      "app/(c)/_n.ts: `_` names are server modules, and its default gates nothing - the module exports no async function or remote class. Export a call, or remove the gate.",
      "app/(e)/_class.ts: its default is a class, but a `_` module's default is its gate - a function: export default () => { Session.new() }",
      "app/(room)/_chat.ts: `(chat)` is a folder: its server module is `app/(room)/(chat)/_index.ts`.",
      "app/_api.ts: `(api)` is a folder: its server module is `app/(api)/_index.ts`.",
    ]);
  });

  it("will fail a _ module whose calls would sit under a prefix another server owns, compared on every segment, naming what to rename", async () => {
    const files = {
      "index.tsx": PAGE,
      "_api.ts": CALL,
      "_index.ts": "export async function Static() {} export async function API() {}",
      "(api)/_index.ts": CALL,
      "(Static)/_index.ts": "export async function files() {} export async function other() {}",
      "(Static)/_other.ts": CALL,
      "(cdn)/(assets)/(deep)/_index.ts": CALL,
      "(cdn)/[id]/_index.ts": "export async function assets() {}",
      "(edge)/_files.ts": CALL,
      "(blog)/_assets.ts": CALL,
      "(blog)/(api)/_index.ts": CALL,
    };
    const taken = { api: "belongs to api/", "static/files": "the host serves for static/files/", "cdn/assets": "the host serves for cdn/assets/", "edge/files": "the host serves for edge/files/" };

    expect((await servers(files, taken).catch(error => error)).message.split("\n").sort()).toEqual([
      "app/(Static)/_index.ts: files() would serve /Static/files, under /static/files, which the host serves for static/files/ - rename it.",
      "app/(api)/_index.ts would serve /api, under /api, which belongs to api/ - rename `(api)`.",
      "app/(cdn)/(assets)/(deep)/_index.ts would serve /cdn/assets/deep, under /cdn/assets, which the host serves for cdn/assets/ - rename `(assets)`.",
      "app/(edge)/_files.ts would serve /edge/files, under /edge/files, which the host serves for edge/files/ - rename it.",
      "app/_api.ts would serve /api, under /api, which belongs to api/ - rename it.",
      "app/_api.ts: `(api)` is a folder: its server module is `app/(api)/_index.ts`.",
      "app/_index.ts: API() would serve /API, under /api, which belongs to api/ - rename it.",
    ]);
    expect(await servers(files).catch(error => error.message)).toBe("app/_api.ts: `(api)` is a folder: its server module is `app/(api)/_index.ts`.");
    expect(await servers({ "index.tsx": PAGE })).toEqual([]);
  });

  it("will list a broken _ module with its problems beside the ones that serve, and still generate pages", async () => {
    const root = write({ "index.tsx": PAGE, "(d)/index.tsx": PAGE, "(d)/_broken.ts": "export async function (", "(e)/_index.ts": GATE, "_ok.ts": CALL });
    const list = await serverModules(join(root, "app"), modules);

    expect(list.map(({ name, problems }) => [name, problems.length])).toEqual([["app/_ok.ts", 0], ["app/(d)/_broken.ts", 1], ["app/(e)/_index.ts", 1]]);
    expect(await pagePatterns(join(root, "app"), modules)).toEqual(["/", "/d"]);
  });

  it("will fail a _ module that doesn't parse, in place of judging its gate", async () => {
    const error: Error = await servers({ "index.tsx": PAGE, "(d)/_broken.ts": GATE + " export async function (" }).catch(error => error);

    expect(error.message).toMatch(/^app\/\(d\)\/_broken\.ts: it doesn't parse - /);
    expect(error.message).not.toContain("gates nothing");
  });

  it("will fail a link anywhere under app/, wherever it points", async () => {
    const root = write({ "index.tsx": PAGE, "(a)/index.tsx": PAGE, "(a)/_index.ts": "export async function f() {}", "plain/x.ts": "", "lib/x.ts": "" });

    symlinkSync(join(root, "app/(a)"), join(root, "app/(a)/shared"), "dir");
    symlinkSync(join(root, "lib/x.ts"), join(root, "app/_x.ts"));
    symlinkSync(join(root, "lib"), join(root, "app/plain/lib"), "dir");
    symlinkSync(join(root, "lib/x.ts"), join(root, "app/(a)/_h.ts"));

    const error: Error = await serverModules(join(root, "app"), modules).catch(error => error);

    expect(error.message.split("\n").sort()).toEqual(["app/(a)/_h.ts", "app/(a)/shared", "app/_x.ts", "app/plain/lib"].map(name => `${name}: it is a link - app/ can't contain links; move the files in.`));
  });

  it("will pass over _ style files - partials - in route and plain folders", async () => {
    const root = write({ "index.tsx": PAGE, "_vars.scss": "", "(a)/index.tsx": PAGE, "(a)/_p.css": "", "(a)/_index.ts": "export async function f() {}", "lib/_x.less": "", "lib/x.ts": "" });

    expect((await serverModules(join(root, "app"), modules)).map(({ name }) => name)).toEqual(["app/(a)/_index.ts"]);
  });

  it("will pass over links the walk never reads - dotfiles, an editor's dangling lock, node_modules, tests - and skip dot and node_modules folders", async () => {
    const root = write({ "index.tsx": PAGE, "(a)/index.tsx": PAGE, "(a)/_index.ts": "export async function f() {}", ".cache/(x).tsx": PAGE, "node_modules/pkg/(y).tsx": PAGE, "lib/x.ts": "" });

    symlinkSync("gabe@host.1234:1700000000", join(root, "app/(a)/.#index.tsx"));
    symlinkSync(join(root, "lib"), join(root, "app/.hidden"), "dir");
    symlinkSync(join(root, "lib"), join(root, "app/node_modules/linked"), "dir");
    symlinkSync(join(root, "lib/x.ts"), join(root, "app/(a)/x.test.ts"));

    expect((await serverModules(join(root, "app"), modules)).map(({ name }) => name)).toEqual(["app/(a)/_index.ts"]);
  });

  it.skipIf(process.getuid?.() === 0)("will fail a folder under app/ that can't be read, or whose entries can't be", async () => {
    const root = write({ "index.tsx": PAGE, "(locked)/index.tsx": PAGE, "(blind)/index.tsx": PAGE });

    chmodSync(join(root, "app/(locked)"), 0o000);
    chmodSync(join(root, "app/(blind)"), 0o444);

    try {
      const error: Error = await serverModules(join(root, "app"), modules).catch(error => error);

      expect(error.message.split("\n").sort()).toEqual([expect.stringMatching(/^app\/\(blind\)\/index\.tsx: it can't be read - .*EACCES/), expect.stringMatching(/^app\/\(locked\)\/: it can't be read - .*EACCES/)]);
    } finally {
      chmodSync(join(root, "app/(locked)"), 0o755);
      chmodSync(join(root, "app/(blind)"), 0o755);
    }
  });

  it("will fail as generation does", async () => {
    await expect(servers({ "[...path].tsx": PAGE })).rejects.toThrow("app/[...path].tsx: [...path] would set the route's own `path` prop - rename it.");
  });
});

describe("pagePatterns", () => {
  it("will list each page's pattern and a bare path beside a rest, leaving out what a Default shows", async () => {
    expect((await patterns({
      "index.tsx": PAGE,
      "(about).tsx": PAGE,
      "(issue)/[number].tsx": `${ROUTE} export default class Issue extends Route { number = 0; }`,
      "(docs)/[...rest].tsx": PAGE,
      "(blog)/index.tsx": `${ROUTE} export default class Blog extends Route { catch() {} }`,
      "(blog)/(post)/[slug].tsx": PAGE,
      "(news)/index.tsx": `${ROUTE} export default class News extends Route { Default() { return null; } }`,
      "(news)/(item).tsx": PAGE,
      "(help).tsx": `${ROUTE} export default class Help extends Route { Default() { return null; } }`,
      "(shop)/(cart).tsx": PAGE,
      "(space)/[id]/index.tsx": `${ROUTE} export default class Space extends Route { id = "lobby"; }`,
      "(space)/[id]/(notes).tsx": PAGE,
      "(convoy)/index.tsx": PAGE,
      "(convoy)/[id].tsx": PAGE,
      "(convoy)/(fleet)/(list).tsx": PAGE,
    })).sort()).toEqual([
      "/", "/about", "/blog", "/blog/post/:slug", "/convoy", "/convoy/:id", "/convoy/fleet/list", "/docs", "/docs/*",
      "/help", "/issue/:#number", "/news", "/news/item", "/shop/cart", "/space", "/space/:id", "/space/:id/notes",
    ]);
  });

  it("will claim every path for a rest param on the root", async () => {
    expect((await patterns({ "index.tsx": PAGE, "[...rest].tsx": PAGE })).sort()).toEqual(["/", "/*"]);
  });
});

describe("staticPaths", () => {
  it("will list fixed and defaulted paths, and the modules listing their own below a param", async () => {
    const found = await listed({
      "index.tsx": PAGE,
      "(about).tsx": PAGE,
      "(space)/[id]/index.tsx": `${ROUTE} export default class Space extends Route { id = "lobby"; }`,
      "(space)/[id]/(notes).tsx": PAGE,
      "(blog)/[slug].tsx": `${ROUTE} export default class Post extends Route { static paths() { return []; } }`,
      "(docs)/index.tsx": PAGE,
      "(docs)/[...rest].tsx": `${ROUTE} export default class Docs extends Route { static paths() { return []; } }`,
      "(plain)/[id].tsx": PAGE,
    });

    expect(found.paths.sort()).toEqual(["/", "/about", "/docs", "/space"]);
    expect(found.sources.map(file => file.split("/app/")[1]).sort()).toEqual(["(blog)/[slug].tsx", "(docs)/[...rest].tsx"]);
  });
});

describe("app", () => {
  it("will render a class route with params, its frame and children, and a code route at its bare path", async () => {
    const { view } = await app({
      "index.tsx": `${ROUTE} export default class Home extends Route { render() { return <main>{this.children}<Route as={() => <h1>home</h1>} /></main>; } }`,
      "(room)/[id]/index.tsx": `${ROUTE} export default class Room extends Route { id = ""; seen = ""; new() { this.seen = this.id; } render() { return <section><h2>room {this.seen}</h2>{this.children}<Route as={() => <h1>overview</h1>} /></section>; } }`,
      "(room)/[id]/(notes).tsx": `export default ({ id }) => <h1>notes {id}</h1>;`,
    }, "/room/7");

    await shows(() => view.textContent, "room 7overview");
    go("/room/7/notes");
    await shows(() => view.textContent, "room 7notes 7");
    go("/room/8/notes");
    await shows(() => view.textContent, "room 8notes 8");
    go("/");
    await shows(() => view.textContent, "home");
  });

  it("will render a function index as its folder's page alone, the routes below rendering without it", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(shop)/index.tsx": `export default props => <section>shop{String(props.children ?? "")}</section>;`,
      "(shop)/(cart).tsx": `export default () => <>cart</>;`,
      "(order)/[id]/index.tsx": `export default props => <>order {props.id}</>;`,
      "(order)/[id]/(log).tsx": `export default props => <>log {props.id}</>;`,
      "(order)/(new).tsx": `export default () => <>new</>;`,
      "(f)/[...rest].tsx": `export default props => <>{props.rest.join("|")}</>;`,
    }, "/shop");

    await shows(() => view.textContent, "shop");
    go("/shop/cart");
    await shows(() => view.textContent, "cart");
    go("/shop/nope");
    await shows(() => view.querySelector("h1")?.textContent, "404 - Not found");
    go("/order/7");
    await shows(() => view.textContent, "order 7");
    go("/order/7/log");
    await shows(() => view.textContent, "log 7");
    go("/order/new");
    await shows(() => view.textContent, "new");
    go("/order/a%20b%2Fc");
    await shows(() => view.textContent, "order a b/c");
    go("/order/%2541");
    await shows(() => view.textContent, "order %41");
    go("/order/%ZZ");
    await shows(() => view.textContent, "order %ZZ");
    go("/f/a%2Fb/c%20d/%ZZ");
    await shows(() => view.textContent, "a/b|c d|%ZZ");
  });

  it("will render a Component class default as a leaf page, and as its folder's page alone", async () => {
    const COMPONENT = `import { Component } from "@expressive/mvc"; ${ROUTE}`;
    const { view } = await app({
      "index.tsx": FRAME,
      "(shop)/index.tsx": `${COMPONENT} export default class Shop extends Component { title = "shop"; render() { return <section>{this.title}</section>; } }`,
      "(shop)/(cart).tsx": `${COMPONENT} export default class Cart extends Component { items = 2; render() { return <button onClick={() => this.items++}>cart {this.items}</button>; } }`,
    }, "/shop");

    await shows(() => view.textContent, "shop");
    go("/shop/cart");
    await shows(() => view.textContent, "cart 2");
    view.querySelector("button")!.click();
    await shows(() => view.textContent, "cart 3");
  });

  it("will show a 404 for an unmatched path, and a folder's catch() in place of its Default for one below it", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(blog)/index.tsx": `import { NotFound, Route } from "@expressive/web"; export default class Blog extends Route { catch(error) { this.fallback = <p>{error instanceof NotFound ? "no post" : "broke"}</p>; } Default() { return <p>unseen</p>; } render() { return <>{this.children}</>; } }`,
      "(blog)/(post).tsx": PAGE,
    }, "/nope");

    await shows(() => view.querySelector("h1")?.textContent, "404 - Not found");
    go("/blog/nope");
    await shows(() => view.textContent, "no post");
    go("/blog/post");
    await shows(() => view.textContent, "page");
  });

  it("will build no route again on leaving a caught error that it no longer matches", async () => {
    const built: unknown[] = [];

    (globalThis as any).built = built;

    const { view } = await app({
      "index.tsx": FRAME,
      "(o)/[id].tsx": `${ROUTE} export default class Order extends Route { id = 0; new() { globalThis.built.push(this.id); } render() { return <p>order {this.id}</p>; } }`,
      "(g)/[id].tsx": `import { NotFound, Route } from "@expressive/web"; export default class Gone extends Route { id = ""; new() { globalThis.built.push(this.id); if (this.id == "x") throw new NotFound(); } render() { return <p>g {this.id}</p>; } }`,
    }, "/o/6");

    const settled = () => new Promise(done => setTimeout(done, 50));

    await shows(() => view.textContent, "order 6");
    go("/o/abc");
    await shows(() => view.querySelector("h1")?.textContent, "404 - Not found");
    go("/");
    await shows(() => view.textContent, "home");
    await settled();
    expect(built).toEqual([6]);
    go("/g/x");
    await shows(() => view.querySelector("h1")?.textContent, "404 - Not found");
    await settled();

    const before = built.length;

    go("/");
    await shows(() => view.textContent, "home");
    await settled();
    expect(built.length).toBe(before);
    delete (globalThis as any).built;
  });

  it("will 404 for a segment that isn't a number, and set params in place", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(issue)/[number].tsx": `${ROUTE} export default class Issue extends Route { number = 0; render() { const { number } = this; return <button onClick={() => this.go({ number: number + 1 })}>{typeof number} {number}</button>; } }`,
    }, "/issue/seven");

    await shows(() => view.querySelector("h1")?.textContent, "404 - Not found");
    go("/issue/7");
    await shows(() => view.textContent, "number 7");
    view.querySelector("button")!.click();
    await shows(() => window.location.pathname, "/issue/8");
    await shows(() => view.textContent, "number 8");
  });

  it("will fill a default into a relative link below its bare path, and refuse a key it doesn't declare", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(space)/[id]/index.tsx": `import { Link, Route } from "@expressive/web";
        export default class Space extends Route {
          id = "lobby";
          note = "";
          render() {
            const bad = () => { try { this.go({ nope: 1 }); } catch (error) { this.note = error.message; } };
            return <>{this.children}<Route as={() => <><h1>{this.id}</h1><p>{this.note}</p><Link to="notes">Notes</Link><button onClick={bad}>bad</button></>} /></>;
          }
        }`,
      "(space)/[id]/(notes).tsx": `import Space from "."; export default () => <h1>notes for {Space.get().id}</h1>;`,
    }, "/space");

    await shows(() => view.querySelector("h1")?.textContent, "lobby");
    expect(view.querySelector("a")!.getAttribute("href")).toBe("/space/lobby/notes");
    view.querySelector("button")!.click();
    await shows(() => view.querySelector("p")?.textContent, 'app/(space)/[id]/index.tsx: go() sets the route\'s own param - "nope" isn\'t it, id is.');
    view.querySelector("a")!.click();
    await shows(() => view.querySelector("h1")?.textContent, "notes for lobby");
  });

  it("will hand a rest leaf the path below it", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(files)/[...rest].tsx": `${ROUTE} export default class Files extends Route { rest: string[] = []; render() { return <h1>{this.rest.join("|") || "none"}</h1>; } }`,
    }, "/files/a/b");

    await shows(() => view.textContent, "a|b");
    go("/files");
    await shows(() => view.textContent, "none");
  });

  it("will hand a rest leaf the path below it, beside the routes there, and a function page its params, through a param folder", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(docs)/index.tsx": `${ROUTE} export default class Docs extends Route { Index() { return <h1>docs</h1>; } }`,
      "(docs)/(intro).tsx": `export default () => <h1>intro</h1>;`,
      "(docs)/[...rest].tsx": `export default ({ rest }) => <h1>docs {rest.join("/")}</h1>;`,
      "[team]/(about).tsx": `export default ({ team }) => <h1>about {team}</h1>;`,
    }, "/docs");

    await shows(() => view.textContent, "docs");
    go("/docs/intro");
    await shows(() => view.textContent, "intro");
    go("/docs/a/b");
    await shows(() => view.textContent, "docs a/b");
    go("/core/about");
    await shows(() => view.textContent, "about core");
  });

  it("will show the root's error screen for a render error, logging it, and render again on retry", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { view } = await app({
      "index.tsx": FRAME,
      "(broke).tsx": `export default () => { if (!globalThis.fixed) throw new Error("broke"); return <h1>fixed</h1>; };`,
    }, "/broke");

    await shows(() => view.querySelector("h1")?.textContent, "Something went wrong");
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: "broke" }));
    (globalThis as any).fixed = true;
    view.querySelector("button")!.click();
    await shows(() => view.querySelector("h1")?.textContent, "fixed");
    delete (globalThis as any).fixed;
  });

  it("will record the lazy files a render used, and preload them", async () => {
    const { view, module } = await app({ "index.tsx": FRAME, "(about).tsx": PAGE }, "/about");

    await shows(() => view.textContent, "page");
    expect([...module.used]).toEqual(["app/(about).tsx"]);
    await expect(module.preload(["app/(about).tsx", "app/(gone).tsx"])).resolves.toHaveLength(2);
  });

  it("will render a preloaded file without suspending", async () => {
    const root = write({ "index.tsx": `${ROUTE} export default props => <main>{props.children}</main>;`, "(about).tsx": PAGE });
    const out = join(root, "out", "routes.tsx");

    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, PRAGMA + await generateRoutes(join(root, "app"), dirname(out), modules));
    location("/about");

    const module = await import(/* @vite-ignore */ out);

    await Promise.all([module.preload(["app/(about).tsx"]), module.preload(["app/(about).tsx"])]);
    await module.preload(["app/(about).tsx"]);

    const { render } = await import("@expressive/dom");
    const { jsx } = await import("@expressive/dom/jsx-runtime");
    const container = document.createElement("div");

    document.body.append(container);

    const release = render(jsx(module.default, {}), container);

    expect(container.textContent).toBe("page");
    release();
  });

  it("will hand a file that resolves no component, or a class neither a Route nor a Component, to the catch() above", async () => {
    const swap = (value: string) => `let value = () => null; export { value as default }; globalThis.swaps = [...(globalThis.swaps ?? []), () => (value = ${value})];`;
    const root = write({
      "index.tsx": `${ROUTE} export default class Home extends Route { catch(error) { this.fallback = <p>{error.message}</p>; } render() { return <main>{this.children}</main>; } }`,
      "(none).tsx": swap("5"),
      "(model).tsx": `import { Model } from "@expressive/mvc"; ${swap("class Thing extends Model {}")}`,
    });
    const out = join(root, "out", "routes.tsx");

    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, PRAGMA + await generateRoutes(join(root, "app"), dirname(out), modules));

    for (const each of (globalThis as any).swaps) each();
    delete (globalThis as any).swaps;
    location("/none");

    const view = await mount((await import(/* @vite-ignore */ out)).default);

    await shows(() => view.textContent, "app/(none).tsx resolved no component.");
    go("/model");
    await shows(() => view.textContent, "app/(model).tsx: the default export Thing is a class but extends neither a Route nor Component from @expressive/mvc.");
  });

  it("will follow a Redirect a route class throws while built", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(login).tsx": `export default () => <h1>login</h1>;`,
      "(admin).tsx": `import { Redirect, Route } from "@expressive/web"; export default class Admin extends Route { new() { throw new Redirect("/login"); } render() { return <h1>admin</h1>; } }`,
    }, "/admin");

    await shows(() => window.location.pathname, "/login");
    await shows(() => view.textContent, "login");
  });

  it("will give a route's catch() the errors of its data, holding its fallback until what it returns settles", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(tally).tsx": `import { Route } from "@expressive/web"; import { set } from "@expressive/mvc";
        export default class Tally extends Route {
          count = set(async () => { if (!globalThis.counts) throw new Error("closed"); return 3; }, true);
          catch(error) { return new Promise(done => { globalThis.retry = done; this.fallback = <p>{error.message}</p>; }); }
          render() { return <h1>{this.count}</h1>; }
        }`,
    }, "/tally");

    await shows(() => view.textContent, "closed");
    (globalThis as any).counts = true;
    (globalThis as any).retry();
    await shows(() => view.textContent, "3");
    delete (globalThis as any).counts;
    delete (globalThis as any).retry;
  });

  it("will frame Index or the matched route below in Frame, hooks bound to the route", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(room)/[id]/index.tsx": `${ROUTE}
        export default class Room extends Route {
          id = "";
          name = "room";
          Frame({ children }) { return <section><button onClick={() => (this.name = "hall")}>{this.name} {this.id}</button>:{children}</section>; }
          Index = () => <>overview {this.id}</>;
        }`,
      "(room)/[id]/(notes).tsx": `export default () => <>notes</>;`,
      "(tally).tsx": `${ROUTE} export default class Tally extends Route { count = 3; Index() { return <h1>{this.count}</h1>; } }`,
    }, "/room/7");

    await shows(() => view.textContent, "room 7:overview 7");
    go("/room/7/notes");
    await shows(() => view.textContent, "room 7:notes");
    view.querySelector("button")!.click();
    await shows(() => view.textContent, "hall 7:notes");
    go("/tally");
    await shows(() => view.textContent, "3");
  });

  it("will show Fallback inside Frame while what it wraps suspends, and in place of the route while its own data does", async () => {
    const later = () => new Promise(done => (globalThis as any).waits = [...((globalThis as any).waits ?? []), done]);
    (globalThis as any).later = later;
    const { view } = await app({
      "index.tsx": FRAME,
      "(desk)/index.tsx": `import { Route } from "@expressive/web"; import { set } from "@expressive/mvc";
        export default class Desk extends Route {
          owner = set(() => globalThis.later().then(() => "ada"), true);
          Frame({ children }) { return <section>{this.owner}:{children}</section>; }
          Fallback() { return <p>waiting</p>; }
        }`,
      "(desk)/(list).tsx": `import { Route } from "@expressive/web"; import { set } from "@expressive/mvc";
        export default class List extends Route { items = set(() => globalThis.later().then(() => "a,b"), true); Index() { return <>{this.items}</>; } }`,
    }, "/desk/list");

    const release = async () => {
      await vi.waitFor(() => expect((globalThis as any).waits?.length).toBeTruthy());
      (globalThis as any).waits.shift()();
    };

    await shows(() => view.textContent, "waiting");
    await release();
    await shows(() => view.textContent, "ada:waiting");
    await release();
    await shows(() => view.textContent, "ada:a,b");
    delete (globalThis as any).later;
    delete (globalThis as any).waits;
  });

  it("will show Catch for an error below in place of the route, until reset() builds it afresh", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(shop)/index.tsx": `${ROUTE}
        export default class Shop extends Route {
          protected new() { globalThis.opened = (globalThis.opened ?? 0) + 1; }
          Frame({ children }) { return <section>shop{globalThis.opened}:{children}</section>; }
          Catch({ error }) { return <button onClick={() => this.reset()}>{error.message}</button>; }
        }`,
      "(shop)/(cart).tsx": `export default () => { if (!globalThis.stocked) throw new Error("empty"); return <>cart</>; };`,
    }, "/shop/cart");

    await shows(() => view.textContent, "empty");
    (globalThis as any).stocked = true;
    view.querySelector("button")!.click();
    await shows(() => view.textContent, "shop2:cart");
    delete (globalThis as any).stocked;
    go("/shop/none");
    await shows(() => view.textContent, "404 - Not foundNo route matched.Home");
    delete (globalThis as any).opened;
  });

  it("will build a Route afresh where it stands on reset(), and leave one whose path no longer matches", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(counter).tsx": `${ROUTE}
        export default class Counter extends Route {
          count = 0;
          protected new() { globalThis.counter = this; }
          Index() { return <button onClick={() => this.count++}>{this.count}</button>; }
        }`,
      "(other).tsx": `export default () => <>other</>;`,
    }, "/counter");

    await shows(() => view.textContent, "0");
    view.querySelector("button")!.click();
    await shows(() => view.textContent, "1");

    const first = (globalThis as any).counter;

    first.reset();
    await shows(() => view.textContent, "0");
    expect((globalThis as any).counter).not.toBe(first);
    go("/other");
    await shows(() => view.textContent, "other");
    (globalThis as any).counter.reset();
    await shows(() => view.textContent, "other");
    delete (globalThis as any).counter;
  });

  it("will follow a Redirect past Catch, and leave Catch and Fallback to a catch() and fallback the class declares", async () => {
    const { view, root } = await app({
      "index.tsx": FRAME,
      "(old).tsx": `import { Redirect, Route } from "@expressive/web";
        export default class Old extends Route {
          Index() { throw new Redirect("/desk"); }
          Catch() { return <p>caught</p>; }
        }`,
      "(shop).tsx": `import { Route } from "@expressive/web"; import { set } from "@expressive/mvc";
        export default class Shop extends Route {
          fallback = <p>own fallback</p>;
          stock = set(() => new Promise(() => {}), true);
          Frame() { return <>{this.stock}</>; }
          Fallback() { return <p>hook fallback</p>; }
        }`,
      "(desk).tsx": `${ROUTE}
        export default class Desk extends Route {
          catch(error) { this.fallback = <p>own {error.message}</p>; return new Promise(() => {}); }
          Catch() { return <p>hook</p>; }
          Index() { throw new Error("broke"); }
        }`,
    }, "/old");

    await shows(() => window.location.pathname, "/desk");
    await shows(() => view.textContent, "own broke");
    location("/shop");
    const shop = await mount((await import(/* @vite-ignore */ join(root, "out", "routes.tsx"))).default);
    await shows(() => shop.textContent, "own fallback");
  });

  it("will mount a placed file route where Frame places it, leaving it out of children, and label it", async () => {
    const files = {
      "index.tsx": FRAME,
      "(room)/[id]/index.tsx": `${ROUTE}
        export default class Room extends Route {
          id = "";
          Frame({ children }) { return <section><b>room</b>[{children}]<Route to="notes" label="Notes" /></section>; }
          Index() { return <>overview</>; }
          Default({ path }) { return <>no {path}</>; }
        }`,
      "(room)/[id]/(notes)/index.tsx": `${ROUTE} export default class Notes extends Route { Frame({ children }) { return <>notes {this.parent.parent.label}{children}</>; } Index() { return <>:all</>; } }`,
      "(room)/[id]/(notes)/(draft).tsx": `export default () => <>:draft</>;`,
      "(room)/[id]/(log).tsx": `export default () => <>log</>;`,
    };
    const { view } = await app(files, "/room/1");

    await shows(() => view.textContent, "room[overview]");
    go("/room/1/notes");
    await shows(() => view.textContent, "room[]notes Notes:all");
    go("/room/1/notes/draft");
    await shows(() => view.textContent, "room[]notes Notes:draft");
    go("/room/1/log");
    await shows(() => view.textContent, "room[log]");
    go("/room/1/nope");
    await shows(() => view.textContent, "room[no nope]");

    const { view: cold } = await app(files, "/room/2/notes/draft");

    await shows(() => cold.textContent, "room[]notes Notes:draft");

    const { view: hall } = await app({
      "index.tsx": FRAME,
      "(hall)/[id]/index.tsx": `${ROUTE}
        export default class Hall extends Route {
          id = "lobby";
          Frame({ children }) { return <section>[{children}]<Route to="notes" /></section>; }
          Index() { return <>hall {this.id}</>; }
        }`,
      "(hall)/[id]/(notes).tsx": `export default () => <>notes</>;`,
    }, "/hall");

    await shows(() => hall.textContent, "[hall lobby]");
    go("/hall/lobby/notes");
    await shows(() => hall.textContent, "[]notes");
  });

  it.each([
    ["an element", "<main>", "</main>"],
    ["a document", "<html><head />", "</html>"],
  ])("will keep a placed page as what is ahead of it in %s comes and goes", async (_, open, close) => {
    const { view } = await app({
      "index.tsx": `${ROUTE}
        const Frame = ({ children }) => <>{children}</>;
        export default class Site extends Route {
          menu = false;
          Frame({ children }) {
            return ${open}<body><button onClick={() => { this.menu = !this.menu; }} />{this.menu && <b>menu</b>}<Route as={Frame}><Route to="notes" /></Route>{children}{this.menu && <i>end</i>}</body>${close};
          }
          Index() { return <>home</>; }
        }`,
      "(notes).tsx": `export default () => <input name="notes" />;`,
      "(other).tsx": `export default () => <input name="other" />;`,
    }, "/notes");

    for (const name of ["notes", "other"]) {
      go("/" + name);
      await shows(() => view.querySelector("input")?.name, name);

      const input = view.querySelector("input");

      for (const text of ["menuend", ""]) {
        view.querySelector("button")!.click();
        await shows(() => view.textContent, text);
        expect(view.querySelector("input")).toBe(input);
      }
    }
  });

  it("will render a pathless group only where a placement inside it matches, and a plain wrapper always", async () => {
    const room = `${ROUTE}
      const Staff = ({ children }) => <>staff:{children};</>;
      const Plain = ({ children }) => <>plain:{children};</>;
      export default class Room extends Route {
        Frame({ children }) {
          return <section>[{children}]<Route as={Staff}><Route to="a" /></Route><Plain><Route to="b" /></Plain></section>;
        }
        Index() { return <>overview</>; }
      }`;
    const { view } = await app({
      "index.tsx": FRAME,
      "(room)/index.tsx": room,
      "(room)/(a).tsx": `export default () => <>a</>;`,
      "(room)/(b).tsx": `export default () => <>b</>;`,
      "(hall)/index.tsx": room,
      "(hall)/[...rest].tsx": `export default () => <>overview</>;`,
      "(hall)/(a).tsx": `export default () => <>a</>;`,
      "(hall)/(b).tsx": `export default () => <>b</>;`,
      "(hall)/(c).tsx": `export default () => <>c</>;`,
    }, "/room");

    await shows(() => view.textContent, "[overview]plain:;");
    go("/room/a");
    await shows(() => view.textContent, "[]staff:a;plain:;");
    go("/room/b");
    await shows(() => view.textContent, "[]plain:b;");
    go("/hall/a");
    await shows(() => view.textContent, "[]staff:a;plain:;");
    go("/hall/c");
    await shows(() => view.textContent, "[c]plain:;");
    go("/hall/elsewhere");
    await shows(() => view.textContent, "[overview]plain:;");
  });

  it("will render a placement outside a group holding the outlet, the group's routes, Index and Default beside it", async () => {
    const admin = (own: string) => `${ROUTE}
      const Staff = ({ children }) => <>staff:{children};</>;
      export default class Admin extends Route {
        Frame({ children }) {
          return <>
            <Route to="claimant" />
            <Route as={Staff}>
              <Route to="claims" label="Claims" />
              {children}
            </Route>
          </>;
        }
        Index() { return <>home</>; }
        ${own}
      }`;
    const claimant = `${ROUTE} export default class Claimant extends Route { id = ""; Index() { return <>claimant {this.id}</>; } }`;
    const { view } = await app({
      "index.tsx": FRAME,
      "(admin)/index.tsx": admin("Default({ path }) { return <>lost {path}</>; }"),
      "(admin)/(claimant)/[id].tsx": claimant,
      "(admin)/(claims).tsx": `export default () => <>claims</>;`,
      "(admin)/(audit).tsx": `export default () => <>audit</>;`,
      "(desk)/index.tsx": admin(""),
      "(desk)/(claimant)/[id].tsx": claimant,
      "(desk)/(claims).tsx": `export default () => <>claims</>;`,
    }, "/admin/claimant/260001");

    await shows(() => view.textContent, "claimant 260001");
    go("/admin");
    await shows(() => view.textContent, "staff:home;");
    go("/admin/claimant/9");
    await shows(() => view.textContent, "claimant 9");
    go("/admin/claims");
    await shows(() => view.textContent, "staff:claims;");
    go("/admin/audit");
    await shows(() => view.textContent, "staff:audit;");
    go("/admin/nope/deeper");
    await shows(() => view.textContent, "staff:lost nope/deeper;");
    go("/admin/claims");
    await shows(() => view.textContent, "staff:claims;");
    go("/admin/claimant/7");
    await shows(() => view.textContent, "claimant 7");
    go("/desk/claimant/8");
    await shows(() => view.textContent, "claimant 8");
    go("/desk/nope");
    await shows(() => view.textContent, "404 - Not foundNo route matched.Home");
  });

  it("will fail a placement naming no file route", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(room)/index.tsx": `${ROUTE} export default class Room extends Route { Frame() { return <Route to="nope" />; } }`,
      "(room)/(notes).tsx": PAGE,
      "(hall)/index.tsx": `${ROUTE} export default class Hall extends Route { render() { return <Route to="nope" />; } }`,
    }, "/room/notes");

    await shows(() => view.textContent, 'Something went wrongapp/(room)/index.tsx: <Route to="nope" /> places no file route - its file routes are notes.Try againHome');
    go("/hall");
    await shows(() => view.textContent, 'Something went wrongapp/(hall)/index.tsx: <Route to="nope" /> places no file route - it has none.Try againHome');
  });

  it("will show the nearest Default inside its Frame where nothing below matches, given the rest of the path", async () => {
    const files = {
      "index.tsx": FRAME,
      "(docs)/index.tsx": `import { NotFound, Redirect, Route } from "@expressive/web";
        export default class Docs extends Route {
          Frame({ children }) { return <section>docs:{children}</section>; }
          Index() { return <>index</>; }
          Default({ path }) {
            if (path == "old") throw new Redirect("/docs/notes");
            if (path == "older") throw new Redirect("/docs/gone");
            return <>missing {path}</>;
          }
        }`,
      "(docs)/(notes).tsx": `export default () => <>notes</>;`,
      "(docs)/(guide)/index.tsx": `${ROUTE} export default class Guide extends Route { Frame({ children }) { return <>guide:{children}</>; } }`,
      "(docs)/(guide)/(start).tsx": `import { NotFound } from "@expressive/web"; export default () => { if (globalThis.gone) throw new NotFound(); return <>start</>; };`,
      "(help).tsx": `${ROUTE} export default class Help extends Route { Index() { return <>help</>; } Default({ path }) { return <>no help on {path}</>; } }`,
    };
    const { view } = await app(files, "/docs");

    await shows(() => view.textContent, "docs:index");
    go("/docs/a/b");
    await shows(() => view.textContent, "docs:missing a/b");
    go("/docs/guide/start");
    await shows(() => view.textContent, "docs:guide:start");
    go("/docs/guide/end");
    await shows(() => view.textContent, "docs:missing guide/end");
    (globalThis as any).gone = true;
    go("/docs/guide/start");
    await shows(() => view.textContent, "docs:missing guide/start");
    delete (globalThis as any).gone;
    go("/docs/notes");
    await shows(() => view.textContent, "docs:notes");
    go("/help/x");
    await shows(() => view.textContent, "no help on x");
    go("/help");
    await shows(() => view.textContent, "help");
    go("/docs/old");
    await shows(() => window.location.pathname, "/docs/notes");
    await shows(() => view.textContent, "docs:notes");
    go("/docs/older");
    await shows(() => window.location.pathname, "/docs/gone");
    await shows(() => view.textContent, "docs:missing gone");
    go("/nowhere");
    await shows(() => view.textContent, "404 - Not foundNo route matched.Home");

    const { view: folder } = await app(files, "/docs/guide/end");

    await shows(() => folder.textContent, "docs:missing guide/end");

    const { view: leaf } = await app(files, "/help/me/out");

    await shows(() => leaf.textContent, "no help on me/out");
  });

  it("will answer paths no file serves with a 404, booting the app there for a code route or a Default", async () => {
    const files = {
      "index.tsx": FRAME,
      "(docs)/index.tsx": `${ROUTE} export default class Docs extends Route { Default({ path }) { return <>missing {path}</>; } }`,
      "(docs)/(notes).tsx": PAGE,
      "(desk)/index.tsx": `${ROUTE} export default class Desk extends Route { render() { return <>{this.children}<Route to="a"><>a</></Route></>; } }`,
    };
    const listed = await patterns(files);

    expect(["/docs/notes", "/docs/a/b", "/desk", "/desk/a", "/nowhere"].map(path => routed(listed, path))).toEqual([true, false, true, false, false]);

    const { view: code } = await app(files, "/desk/a");

    await shows(() => code.textContent, "a");

    const { view: lost } = await app(files, "/docs/a/b");

    await shows(() => lost.textContent, "missing a/b");
  });

  it("will warn of code routes in Frame, Index or Default, never in an overridden render()", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const said = () => warn.mock.calls.filter(([message]) => typeof message == "string");
    const files = {
      "index.tsx": FRAME,
      "(hall)/index.tsx": `${ROUTE} export default class Hall extends Route { Frame({ children }) { return <section>[{children}]<Route to="staff" as={() => <>staff</>} /></section>; } }`,
      "(hall)/(notes).tsx": `export default () => <>notes</>;`,
      "(desk)/index.tsx": `${ROUTE} export default class Desk extends Route { render() { return <>{this.children}<Route to="a"><>a</></Route></>; } }`,
      "(till)/index.tsx": `${ROUTE} export default class Till extends Route { render() { return <>{this.children}<Route to="a" as={() => <>a</>} /></>; } Default() { return <>none</>; } }`,
    };
    const { view } = await app(files, "/hall/notes");

    await shows(() => view.textContent, "[notes]");
    expect(warn).toHaveBeenCalledWith('Hall: <Route to="staff"> in Frame is a code route - routes in code belong to an overridden render(). Make it a file route, or place one with <Route to="staff" />.');
    go("/hall");
    await shows(() => view.textContent, "[]");
    go("/hall/staff");
    await shows(() => view.textContent, "[]staff");
    go("/desk/a");
    await shows(() => view.textContent, "a");
    go("/desk/b");
    await shows(() => view.textContent, "404 - Not foundNo route matched.Home");
    go("/till/a");
    await shows(() => view.textContent, "a");
    go("/till/b");
    await shows(() => view.textContent, "none");
    expect(said()).toHaveLength(1);
    warn.mockRestore();
  });

  it("will warn of a placement in Index or Default, which places nothing, leaving the file route routed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const files = {
      "index.tsx": FRAME,
      "(hall)/index.tsx": `${ROUTE} export default class Hall extends Route { Index() { return <>home<Route to="notes" /></>; } Default() { return <>lost<Route to="notes" /></>; } }`,
      "(hall)/(notes).tsx": `export default () => <>notes</>;`,
    };
    const { view } = await app(files, "/hall");

    await shows(() => view.textContent, "home");
    go("/hall/notes");
    await shows(() => view.textContent, "notes");
    go("/hall/nope");
    await shows(() => view.textContent, "lost");
    go("/hall");
    await shows(() => view.textContent, "home");
    expect(warn.mock.calls).toEqual([
      [`Hall: <Route to="notes" /> in Index places nothing - Index shows only on its Route's own path. Place it in Frame or render().`],
      ['Hall: <Route to="notes" /> in Default places nothing - Default shows only where no route below matches. Place it in Frame or render().'],
    ]);
    warn.mockRestore();
  });

  it("will warn once per Frame that renders without its children where a file route below matched, never of a function index", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { view } = await app({
      "index.tsx": FRAME,
      "(admin)/index.tsx": "export default function Admin() { return <nav>admin</nav>; }",
      "(admin)/(claims).tsx": PAGE,
      "(hall)/index.tsx": `${ROUTE} export default class Hall extends Route { Frame() { return <section>hall</section>; } }`,
      "(hall)/(deep)/(x).tsx": PAGE,
      "(hall)/(notes).tsx": PAGE,
    }, "/admin");

    await shows(() => view.textContent, "admin");
    go("/admin/claims");
    await shows(() => view.textContent, "page");
    go("/hall/notes");
    await shows(() => view.textContent, "hall");
    await shows(() => warn.mock.calls.length, 1);
    expect(warn.mock.calls).toEqual([
      [`Hall: Frame rendered without its children - /hall/notes matched below and isn't shown. Render children, or place the route with <Route to="notes" />.`],
    ]);
  });

  it("will not warn of a frame at its own path or a 404 below it, a leaf, a placement, an overridden render(), or a child suspended or redirecting", async () => {
    const later = () => new Promise(done => (globalThis as any).waits = [...((globalThis as any).waits ?? []), done]);
    const warn = vi.spyOn(console, "warn");
    const MVC = `import { Redirect, Route } from "@expressive/web"; import { set } from "@expressive/mvc";`;

    (globalThis as any).later = later;

    const { view } = await app({
      "index.tsx": FRAME,
      "(hall)/index.tsx": `${ROUTE} export default class Hall extends Route { Frame() { return <section>hall</section>; } Index() { return <p>index</p>; } Default() { return <p>lost</p>; } }`,
      "(hall)/(notes).tsx": PAGE,
      "(desk)/index.tsx": `${ROUTE} export default class Desk extends Route { Frame() { return <section>desk:<Route to="notes" /></section>; } }`,
      "(desk)/(notes).tsx": "export default () => <>notes</>;",
      "(till)/index.tsx": `${ROUTE} export default class Till extends Route { Frame() { return <section>till</section>; } render() { return <>by hand</>; } }`,
      "(till)/(cash).tsx": PAGE,
      "(room).tsx": `${ROUTE} export default class Room extends Route { Frame() { return <section>room</section>; } }`,
      "(shop)/index.tsx": `${ROUTE} export default class Shop extends Route { Frame({ children }) { return <section>shop:{children}</section>; } Fallback() { return <p>waiting</p>; } }`,
      "(shop)/(cart).tsx": `${MVC} export default class Cart extends Route { items = set(() => globalThis.later().then(() => "two"), true); render() { return <>{this.items}</>; } }`,
      "(shop)/(away).tsx": `${MVC} export default class Away extends Route { new() { throw new Redirect("/room"); } }`,
      "(mall)/index.tsx": "export default () => <main>mall</main>;",
      "(mall)/(cart).tsx": `${MVC} export default class Cart extends Route { items = set(() => globalThis.later().then(() => "three"), true); render() { return <>{this.items}</>; } }`,
      "(gate)/index.tsx": `${MVC} export default class Gate extends Route { owner = set(() => globalThis.later().then(() => "ada"), true); Frame({ children }) { return <section>{this.owner}:{children}</section>; } }`,
      "(gate)/(a).tsx": "export default () => <>a</>;",
    }, "/hall");

    const release = async () => {
      await vi.waitFor(() => expect((globalThis as any).waits?.length).toBeTruthy());
      (globalThis as any).waits.shift()();
    };

    await shows(() => view.textContent, "hall");
    go("/hall/nope");
    await shows(() => view.querySelector("section")?.textContent, "hall");
    go("/desk/notes");
    await shows(() => view.textContent, "desk:notes");
    go("/till/cash");
    await shows(() => view.textContent, "by hand");
    go("/room");
    await shows(() => view.textContent, "room");
    go("/shop/cart");
    await shows(() => view.textContent, "shop:waiting");
    await release();
    await shows(() => view.textContent, "shop:two");
    go("/shop/away");
    await shows(() => view.textContent, "room");
    go("/mall/cart");
    await shows(() => (globalThis as any).waits?.length, 1);
    await release();
    await shows(() => view.textContent, "three");
    go("/gate");
    await shows(() => (globalThis as any).waits?.length, 1);
    go("/gate/a");
    await release();
    await shows(() => view.textContent, "ada:a");
    expect(warn).not.toHaveBeenCalled();
    delete (globalThis as any).later;
    delete (globalThis as any).waits;
  });

  it("will not warn of a Frame that reads its children but shows them only sometimes", async () => {
    const warn = vi.spyOn(console, "warn");
    const MVC = `import { Route } from "@expressive/web";`;
    const { view } = await app({
      "index.tsx": FRAME,
      "(menu)/index.tsx": `${MVC} export default class Menu extends Route { open = false; new() { globalThis.open = () => (this.open = true); } Frame({ children }) { return <section>menu:{this.open && children}</section>; } }`,
      "(menu)/(x).tsx": "export default () => <>items</>;",
    }, "/menu/x");

    await shows(() => view.textContent, "menu:");
    (globalThis as any).open();
    await shows(() => view.textContent, "menu:items");
    expect(warn).not.toHaveBeenCalled();
    delete (globalThis as any).open;
  });

  it("will style Frame and Index by their keys in their Route's map", async () => {
    const warn = vi.spyOn(console, "warn");
    const { view } = await app({
      "index.tsx": FRAME,
      "(room).tsx": `import { Route, style } from "@expressive/web";
        export default class Room extends Route {
          Frame({ children }) { return <section _frame>{children}</section>; }
          Index() { return <p _line>room</p>; }
        }

        style(Room, { _Frame: { _frame: { color: "red" } }, _Index: { _line: { color: "blue" } } });`,
    }, "/room");

    await shows(() => view.textContent, "room");
    expect(getComputedStyle(view.querySelector("section")!).color).toBe("red");
    expect(getComputedStyle(view.querySelector("p")!).color).toBe("blue");
    expect(warn).not.toHaveBeenCalled();
  });

  it("will hand a nested param folder's rest to a page below it, and unmatched paths to the root's Default", async () => {
    const files = {
      "index.tsx": `import { Route } from "@expressive/web";
        export default class App extends Route {
          Frame({ children }) { return <main>{children}</main>; }
          Index() { return <>home</>; }
          Default() { return <p>lost</p>; }
        }`,
      "(admin)/index.tsx": `${ROUTE} export default class Admin extends Route { Frame({ children }) { return <section>admin:{children}</section>; } }`,
      "(admin)/(claim)/[id]/index.tsx": `${ROUTE}
        export default class Claim extends Route {
          id = "";
          Frame({ children }) { return <>claim {this.id}:{children}</>; }
          Index() { return <>summary</>; }
        }`,
      "(admin)/(claim)/[id]/[...tab].tsx": `export default ({ tab }) => <>{tab.join("/")}</>;`,
      "(admin)/(claim)/[id]/(notes).tsx": `export default () => <>notes</>;`,
    };
    const { view } = await app(files, "/admin/claim/7");

    await shows(() => view.textContent, "admin:claim 7:summary");
    go("/admin/claim/7/documents");
    await shows(() => view.textContent, "admin:claim 7:documents");
    go("/admin/claim/7/notes");
    await shows(() => view.textContent, "admin:claim 7:notes");
    go("/admin/nowhere");
    await shows(() => view.textContent, "lost");
    go("/nowhere");
    await shows(() => view.textContent, "lost");
    go("/");
    await shows(() => view.textContent, "home");

    const { view: cold } = await app(files, "/admin/claim/8/documents/2");

    await shows(() => cold.textContent, "admin:claim 8:documents/2");

    const { view: lost } = await app(files, "/admin/nowhere");

    await shows(() => lost.textContent, "lost");
  });

  it("will end Catch when the path changes, without a retry", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(shop)/index.tsx": `${ROUTE}
        export default class Shop extends Route {
          Frame({ children }) { return <section>shop:{children}</section>; }
          Catch({ error }) { return <button onClick={() => this.go("/shop")}>{error.message}</button>; }
        }`,
      "(shop)/(cart).tsx": `export default () => { throw new Error("empty"); };`,
      "(shop)/(till).tsx": `export default () => <>till</>;`,
    }, "/shop/cart");

    await shows(() => view.textContent, "empty");
    view.querySelector("button")!.click();
    await shows(() => window.location.pathname, "/shop");
    await shows(() => view.textContent, "shop:");
    go("/shop/cart");
    await shows(() => view.textContent, "empty");
    go("/shop/till");
    await shows(() => view.textContent, "shop:till");
  });

  it("will end a caught error when the path changes", async () => {
    const { view } = await app({
      "index.tsx": `${ROUTE} export default class Home extends Route { catch(error) { this.fallback = <p>{error.message}</p>; return new Promise(() => {}); } render() { return <main>{this.children}<Route as={() => <h1>home</h1>} /></main>; } }`,
      "(broke).tsx": `export default () => { throw new Error("broke"); };`,
    }, "/broke");

    await shows(() => view.textContent, "broke");
    go("/");
    await shows(() => view.textContent, "home");
  });

  it("will end a caught error on a hot update", async () => {
    const { view } = await app({
      "index.tsx": `${ROUTE} export default class Home extends Route { catch(error) { this.fallback = <p>{error.message}</p>; return new Promise(() => {}); } render() { return <main>{this.children}</main>; } }`,
      "(broke).tsx": `export default () => { if (!globalThis.fixed) throw new Error("broke"); return <h1>fixed</h1>; };`,
    }, "/broke");

    await shows(() => view.textContent, "broke");
    (globalThis as any).fixed = true;
    update([]);
    await shows(() => view.textContent, "fixed");
    delete (globalThis as any).fixed;
  });

  it("will hand an error its catch() throws or rejects with to the catch() above", async () => {
    const { view } = await app({
      "index.tsx": `${ROUTE} export default class Home extends Route { catch(error) { this.fallback = <p>outer {error.message}</p>; } render() { return <main>{this.children}</main>; } }`,
      "(a)/index.tsx": `${ROUTE} export default class A extends Route { catch(error) { throw new Error("thrown " + error.message); } render() { return <>{this.children}</>; } }`,
      "(a)/(x).tsx": `export default () => { throw new Error("x"); };`,
      "(b)/index.tsx": `${ROUTE} export default class B extends Route { catch(error) { return Promise.reject(new Error("rejected " + error.message)); } render() { return <>{this.children}</>; } }`,
      "(b)/(y).tsx": `export default () => { throw new Error("y"); };`,
    }, "/a/x");

    await shows(() => view.textContent, "outer thrown x");
    go("/b/y");
    await shows(() => view.textContent, "outer rejected y");
  });

  it("will add and drop a route's hooks as hot updates do, keeping its state", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(room)/index.tsx": `import { accept } from "@expressive/mvc/hot"; ${ROUTE}
        const frame = { Frame({ children }) { return <section>frame:{children}<Route to="notes" /></section>; } };
        const index = { Index() { return <>index {this.name}</>; } };
        const lost = { Default() { return <>lost {this.name}</>; } };
        const edit = (...hooks) => {
          class Room extends Route { name = "hall"; new() { globalThis.room = this.is; } }
          for (const each of hooks) Object.defineProperties(Room.prototype, Object.getOwnPropertyDescriptors(each));
          return accept("hooks", { Room }).Room;
        };
        globalThis.edits = { all: () => edit(frame, index, lost), none: () => edit(), index: () => edit(index) };
        export default edit(frame, index, lost);`,
      "(room)/(notes).tsx": `export default () => <>notes</>;`,
    }, "/room/nope");

    await shows(() => view.textContent, "frame:lost hall");

    const { edits, room } = globalThis as any;

    room.name = "den";
    go("/room/notes");
    await shows(() => view.textContent, "frame:notes");

    const { Frame } = room;

    edits.none();
    expect(Frame({})).toBe(null);
    await shows(() => view.textContent, "notes");
    edits.index();
    go("/room");
    await shows(() => view.textContent, "index den");

    edits.all();
    await shows(() => view.textContent, "frame:index den");
    go("/room/notes");
    await shows(() => view.textContent, "frame:notes");
    go("/room/nope");
    await shows(() => view.textContent, "frame:lost den");
    delete (globalThis as any).edits;
    delete (globalThis as any).room;
  });

  it("will rebuild a route class when its new() changes in a hot update, and keep it for other edits", async () => {
    const { view, root } = await app({
      "index.tsx": FRAME,
      "(count).tsx": `${ROUTE} export default class Count extends Route { built = 0; new() { this.built = globalThis.builds = (globalThis.builds ?? 0) + 1; } render() { return <h1>{this.built}</h1>; } }`,
      "(plain).tsx": `export default () => <h1>plain</h1>;`,
    }, "/count");

    await shows(() => view.textContent, "1");

    const { default: Count } = await import(/* @vite-ignore */ join(root, "app/(count).tsx"));

    update(["/app/(count).tsx"]);
    update(["/app/(other).tsx"]);
    update();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(view.textContent).toBe("1");

    Object.defineProperty(Count.prototype, "new", {
      configurable: true,
      value(this: { built: number }) {
        this.built = ++(globalThis as any).builds;
      },
    });
    update(["/app/(count).tsx"]);
    await shows(() => view.textContent, "2");

    go("/plain");
    await shows(() => view.textContent, "plain");
    update(["/app/(plain).tsx"]);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(view.textContent).toBe("plain");
    delete (globalThis as any).builds;
  });

  it("will set an index's params from a page below it, through the route that built it, going to its path", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(room)/[id]/index.tsx": `${ROUTE} export default class Room extends Route { id = ""; render() { return <>{this.children}</>; } }`,
      "(room)/[id]/(notes).tsx": `import Room from "."; export default () => { const room = Room.get(); return <button onClick={() => room.go({ id: "9" })}>notes {room.id}</button>; };`,
    }, "/room/1/notes");

    await shows(() => view.textContent, "notes 1");
    view.querySelector("button")!.click();
    await shows(() => window.location.pathname, "/room/9");
  });
});

describe("app errors", () => {
  const GUARD = (body: string) => `import { NotFound, Redirect, Route } from "@expressive/web"; import { Model, set } from "@expressive/mvc"; ${body}`;
  const CAUGHT = `${ROUTE} export default class Home extends Route { catch(error) { this.fallback = <p>caught {error.message}</p>; } render() { return <main>{this.children}<Route as={() => <h1>home</h1>} /></main>; } }`;

  it("will follow a Redirect an async new() throws, and give the catch() above a NotFound or another error", async () => {
    const { view } = await app({
      "index.tsx": CAUGHT,
      "(login).tsx": `export default () => <h1>login</h1>;`,
      "(admin).tsx": GUARD(`export default class Admin extends Route { async new() { throw new Redirect("/login"); } render() { return <h1>admin</h1>; } }`),
      "(gone).tsx": GUARD(`export default class Gone extends Route { async new() { throw new NotFound("gone"); } render() { return <h1>gone?</h1>; } }`),
      "(broke).tsx": GUARD(`export default class Broke extends Route { async new() { throw new Error("broke"); } render() { return <h1>broke?</h1>; } }`),
      "(owned).tsx": GUARD(`class Child extends Model { async new() { throw new NotFound("owned"); } } export default class Owned extends Route { child = new Child(); render() { return <h1>owned?</h1>; } }`),
    }, "/admin");

    await shows(() => window.location.pathname, "/login");
    await shows(() => view.textContent, "login");
    go("/gone");
    await shows(() => view.textContent, "caught gone");
    go("/broke");
    await shows(() => view.textContent, "caught broke");
    go("/owned");
    await shows(() => view.textContent, "caught owned");
  });

  it("will give a catch() the NotFound a required field rejects with on a cold load", async () => {
    const { view } = await app({
      "index.tsx": CAUGHT,
      "(gone).tsx": GUARD(`export default class Gone extends Route { row = set(async () => { throw new NotFound("gone"); }, true); render() { return <h1>{this.row}</h1>; } }`),
    }, "/gone");

    await shows(() => view.textContent, "caught gone");
  });

  it("will show the nearest Default for a NotFound a required field rejects with on a cold load", async () => {
    const { view } = await app({
      "index.tsx": FRAME.replace("Index()", "Default({ path }) { return <>lost {path}</>; } Index()"),
      "(gone).tsx": GUARD(`export default class Gone extends Route { row = set(async () => { throw new NotFound("gone"); }, true); render() { return <h1>{this.row}</h1>; } }`),
    }, "/gone");

    await shows(() => view.textContent, "lost gone");
  });

  it("will give a route its own NotFound when it declares catch(), and settle one reported twice once", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(gone).tsx": GUARD(`class Twice extends Model { async new() { throw new NotFound("twice"); } } export default class Gone extends Route { a = new Twice(); b = new Twice(); catch(error) { this.fallback = <p>own {error.message}</p>; } render() { return <h1>gone?</h1>; } }`),
    }, "/gone");

    await shows(() => view.textContent, "own twice");
    go("/");
    await shows(() => view.textContent, "home");
  });

  it("will drop what a left route's async new() throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { view } = await app({
      "index.tsx": CAUGHT,
      "(slow).tsx": GUARD(`
        const late = () => new Promise(done => (globalThis.fails = [...(globalThis.fails ?? []), done]));
        class Child extends Model { async new() { await late(); throw new NotFound("child"); } }
        export default class Slow extends Route { child = new Child(); async new() { await late(); throw new Error("late"); } render() { return <h1>slow</h1>; } }`),
    }, "/slow");

    await shows(() => view.textContent, "slow");
    go("/");
    await shows(() => view.textContent, "home");
    for (const fail of (globalThis as any).fails) fail();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(view.textContent).toBe("home");
    expect(error).not.toHaveBeenCalled();
    delete (globalThis as any).fails;
  });

  it("will pass a NotFound up past router Routes to the root's 404, and from a Route's own Default", async () => {
    const files = {
      "index.tsx": `import { Route as Plain } from "@expressive/url"; import { Component, Model } from "@expressive/mvc"; import { NotFound } from "@expressive/web";
        class Empty extends Model { async new() { throw new NotFound("empty"); } }
        class Odd extends Component { empty = new Empty(); render() { return <h1>odd</h1>; } }
        export default props => <main>{props.children}<Plain to="odd" as={Odd} /></main>;`,
      "(shop).tsx": `${ROUTE} export default class Shop extends Route { render() { return <this.Default path="" />; } }`,
    };
    const { view } = await app(files, "/odd");

    await shows(() => view.textContent, "404 - Not foundNo route matched.Home");

    const { view: shop } = await app(files, "/shop");

    await shows(() => shop.textContent, "404 - Not foundNo route matched.Home");
  });

  it("will warn once of what only a file route has on a Route class rendered in code", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { view } = await app({
      "index.tsx": FRAME,
      "(code).tsx": GUARD(`
        const Missing = () => { throw new NotFound(); };
        class Code extends Route { pages = ["a"]; Index() { return <p>index</p>; } Default({ path }) { return <p>lost {path}</p>; } render() { return <Missing />; } }
        export default () => <><Code to="*" /><Code to="x" /></>;`),
    }, "/code");

    await shows(() => view.textContent, "404 - Not foundNo route matched.Home");
    expect(warn.mock.calls.flat().filter(text => String(text).startsWith("Code:"))).toEqual([expect.stringContaining("Code: Index, Default, pages on a Route rendered in code")]);
    warn.mockRestore();
  });

  it("will reach a file route's own behavior through super", async () => {
    const files = {
      "index.tsx": `${ROUTE} export default class Home extends Route { Frame(props) { return <main>{props.children}</main>; } }`,
      "[id].tsx": `${ROUTE} export default class Item extends Route {
        id = ""; sent = []; static built = 0; n = ++Item.built;
        new() { globalThis.item = this.is; }
        go(to, replace) { globalThis.sent = to; super.go(to, replace); }
        async reset() { await null; super.reset(); }
        Index() { return <p>{this.id} {this.n}</p>; }
      }`,
    };
    const { view } = await app(files, "/a");
    const item = () => (globalThis as any).item;

    await shows(() => view.textContent!.slice(0, 2), "a ");

    const { n } = item();

    item().reset();
    await shows(() => view.textContent, `a ${n + 1}`);

    const { reset } = item();

    void reset();
    await shows(() => view.textContent, `a ${n + 2}`);
    item().go({ id: "b c" });
    await shows(() => view.textContent, `b c ${n + 3}`);
    expect((globalThis as any).sent).toBe("/b%20c");
  });

  it("will leave a Route rendered in code, and one from before, as the router made it", async () => {
    const { Route, Router } = await import("@expressive/url");
    const { view } = await app({
      "index.tsx": FRAME,
      "(code).tsx": `import { Route } from "@expressive/web"; class Plain extends Route { new() { globalThis.plain = this.is; } render() { return <p>plain</p>; } } export default () => <Plain to="*" />;`,
    }, "/code");

    await shows(() => view.textContent, "plain");

    const plain = (globalThis as any).plain;
    const keys = (of: object) => [Symbol.for("@expressive/url#built")].filter(key => key in of);
    const other = await mount(() => <Router path="/x"><Route to="x"><p>other</p></Route></Router>);

    expect(keys(plain)).toEqual([]);
    expect(Object.getOwnPropertyDescriptor(plain, "catch")?.value?.name).not.toBe("guarded");
    expect(other.textContent).toBe("other");
  });

  it("will pass on other errors - an effect's, and one outside any route", async () => {
    const { Model } = await import("@expressive/mvc");
    const { NotFound } = await import("@expressive/rpc");
    const seen: string[] = [];
    const stop = Model.on({
      catch(error) {
        seen.push((error as Error).message);
      },
    });
    const { view } = await app({
      "index.tsx": FRAME,
      "(tick).tsx": GUARD(`
        export default class Tick extends Route {
          n = 0;
          late = set(async () => { throw new Error("field"); });
          new() { this.get(state => { if (state.n) throw new Error("effect"); }); }
          render() { return <button onClick={() => this.n++}>tick</button>; }
        }`),
    }, "/tick");

    await shows(() => view.textContent, "tick");
    view.querySelector("button")!.click();
    await vi.waitFor(() => expect(seen).toEqual(["effect"]));

    class Stray extends Model {
      async new() {
        throw new NotFound("stray");
      }
    }

    class Broke extends Model {
      async new() {
        throw new Error("broke");
      }
    }

    Stray.new();
    Broke.new();
    await vi.waitFor(() => expect(seen).toEqual(["effect", "stray", "broke"]));
    stop();
  });

  it("will leave a NotFound from another app's route to that app", async () => {
    const root = write({
      "index.tsx": CAUGHT,
      "(gone).tsx": GUARD(`export default class Gone extends Route { async new() { throw new NotFound("gone"); } render() { return <h1>gone?</h1>; } }`),
    });
    const out = join(root, "out", "routes.tsx");

    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, PRAGMA + await generateRoutes(join(root, "app"), dirname(out), modules));
    location("/gone");

    const App = (await import(/* @vite-ignore */ out)).default;
    const { render } = await import("@expressive/dom");
    const { jsx } = await import("@expressive/dom/jsx-runtime");
    const view = await mount(App);
    const other = document.createElement("div");

    document.body.append(other);

    const release = render(jsx(App, {}), other);

    await shows(() => view.textContent, "caught gone");
    await shows(() => other.textContent, "caught gone");
    release();
  });

  it("will hand a redirect immediately followed by another to catch()", async () => {
    const { view } = await app({
      "index.tsx": CAUGHT,
      "(a).tsx": GUARD(`export default class A extends Route { new() { throw new Redirect("/b"); } }`),
      "(b).tsx": GUARD(`export default class B extends Route { new() { throw new Redirect("/c"); } }`),
      "(c).tsx": PAGE,
    }, "/a");

    await shows(() => view.textContent, "caught /c");
    expect(window.location.pathname).toBe("/b");
  });

  it("will show Catch for a redirect it can't follow", async () => {
    const { view } = await app({
      "index.tsx": `${ROUTE} export default class Home extends Route { Catch({ error }) { return <p>Catch {error.location}</p>; } }`,
      "(mail).tsx": GUARD(`export default class Mail extends Route { new() { throw new Redirect("mailto:a@b.test"); } }`),
    }, "/mail");

    await shows(() => view.textContent, "Catch mailto:a@b.test");
  });

  it("will hand a redirect it can't follow to catch(), and follow the router's own", async () => {
    const { view } = await app({
      "index.tsx": CAUGHT,
      "(c).tsx": PAGE,
      "(bad).tsx": GUARD(`export default class Bad extends Route { new() { throw new Redirect("http://[bad"); } }`),
      "(mail).tsx": GUARD(`export default class Mail extends Route { new() { throw new Redirect("mailto:a@b.test"); } }`),
      "(router).tsx": `import { Redirect } from "@expressive/url"; ${ROUTE} export default class Routed extends Route { new() { throw new Redirect("/c"); } }`,
    }, "/bad");

    await shows(() => view.textContent, "caught http://[bad");
    go("/mail");
    await shows(() => view.textContent, "caught mailto:a@b.test");
    go("/router");
    await shows(() => window.location.pathname, "/c");
    await shows(() => view.textContent, "page");
  });

  it("will load a Redirect's target in full when it is another origin or a path no file route serves", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const { view } = await app({
      "index.tsx": FRAME,
      "(away).tsx": GUARD(`export default class Away extends Route { new() { throw new Redirect("https://elsewhere.test/x"); } }`),
      "(lost).tsx": GUARD(`export default class Lost extends Route { new() { throw new Redirect("/nowhere"); } }`),
      "(docs)/[...rest].tsx": `export default ({ rest }) => <h1>docs {rest.join("/")}</h1>;`,
      "(deep).tsx": GUARD(`export default class Deep extends Route { new() { throw new Redirect("/docs/a/b"); } }`),
    }, "/away");

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("https://elsewhere.test/x"));
    go("/lost");
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("http://localhost/nowhere"));
    go("/deep");
    await shows(() => view.textContent, "docs a/b");
    expect(new Set(assign.mock.calls.flat())).toEqual(new Set(["https://elsewhere.test/x", "http://localhost/nowhere"]));
  });

  it("will settle a caught error once, however it ends", async () => {
    const { view } = await app({
      "index.tsx": `${ROUTE} export default class Home extends Route { catch(error) { this.fallback = <p>{error.message}</p>; return new Promise(done => (globalThis.settle = done)); } render() { return <main>{this.children}<Route as={() => <h1>home</h1>} /></main>; } }`,
      "(broke).tsx": `export default () => { throw new Error("broke"); };`,
    }, "/broke");

    await shows(() => view.textContent, "broke");
    go("/");
    await shows(() => view.textContent, "home");
    (globalThis as any).settle();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(view.textContent).toBe("home");
    delete (globalThis as any).settle;
  });

  it("will find a catch() a route class inherits, past a router Route between", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(shop)/index.tsx": `${ROUTE}
        class Caught extends Route { catch(error) { this.fallback = <p>inherited {error.message}</p>; } }
        export default class Shop extends Caught { render() { return <section>{this.children}</section>; } }`,
      "(shop)/(cart).tsx": GUARD(`class Empty extends Model { async new() { throw new NotFound("empty"); } } export default class Cart extends Route { empty = new Empty(); render() { return <h1>cart</h1>; } }`),
    }, "/shop/cart");

    await shows(() => view.textContent, "inherited empty");
  });

  it("will refuse params set on a rest or defaulted route once it no longer matches, and a value a URL would drop", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(d)/[tab].tsx": `${ROUTE} export default class Tab extends Route { tab = "all"; new() { globalThis.tab = this; } render() { return <p>tab {this.tab}</p>; } }`,
      "(f)/[...rest].tsx": `${ROUTE} export default class Files extends Route { rest: string[] = []; new() { globalThis.files = this; } render() { return <p>files {this.rest.join("/")}</p>; } }`,
    }, "/d");

    await shows(() => view.textContent, "tab all");

    const tab = (globalThis as any).tab;

    expect(() => tab.go({ tab: ".." })).toThrow(`app/(d)/[tab].tsx: go() can't set tab to ".." - a URL drops an empty, "." or ".." segment.`);
    expect(() => tab.go({ tab: "" })).toThrow(`can't set tab to ""`);
    go("/f/a");
    await shows(() => view.textContent, "files a");

    const files = (globalThis as any).files;

    expect(() => files.go({ rest: ["x", "."] })).toThrow(`app/(f)/[...rest].tsx: go() can't set rest to ["x","."] - a URL drops an empty, "." or ".." segment.`);
    go("/");
    await shows(() => view.textContent, "home");
    expect(() => tab.go({ tab: "x" })).toThrow("app/(d)/[tab].tsx: params are set while its route matches - this one no longer does.");
    expect(() => files.go({ rest: ["z"] })).toThrow("app/(f)/[...rest].tsx: params are set while its route matches - this one no longer does.");
    delete (globalThis as any).tab;
    delete (globalThis as any).files;
  });

  it("will check a param's decoded segment against static names and numbers", async () => {
    const { view } = await app({
      "index.tsx": FRAME,
      "(shop)/(cart).tsx": "export default () => <p>cart</p>;",
      "[slug]/(view).tsx": "export default props => <p>view {props.slug}</p>;",
      "(n)/[n].tsx": `${ROUTE} export default class N extends Route { n = 0; render() { return <p>n {this.n + 1}</p>; } }`,
    }, "/%73hop/view");

    await shows(() => view.querySelector("h1")?.textContent, "404 - Not found");
    go("/x%20y/view");
    await shows(() => view.textContent, "view x y");
    go("/n/%36");
    await shows(() => view.textContent, "n 7");
  });

  it("will build what a path below a caught error holds once on leaving it", async () => {
    const built: string[] = [];

    (globalThis as any).built = built;

    const { view } = await app({
      "index.tsx": FRAME,
      "(o)/[id]/index.tsx": `${ROUTE} export default class Order extends Route { id = 0; new() { globalThis.built.push("order " + this.id); } catch() { this.fallback = <p>bad</p>; } Frame({ children }) { return <>{children}</>; } }`,
      "(o)/[id]/(bad).tsx": `export default () => { throw new Error("bad"); };`,
      "(o)/[id]/(log).tsx": `${ROUTE} export default class Log extends Route { new() { globalThis.built.push("log"); } render() { return <p>log</p>; } }`,
    }, "/o/1/bad");

    await shows(() => view.textContent, "bad");
    built.length = 0;
    go("/o/1/log");
    await shows(() => view.textContent, "log");
    await new Promise(done => setTimeout(done, 50));
    expect(built).toEqual(["log"]);
    delete (globalThis as any).built;
  });

  it("will refuse params set on a route that no longer matches, go to its own path with \".\", do nothing for a falsy target and move history for a number", async () => {
    const { view } = await app({
      "index.tsx": `import { Link, Route } from "@expressive/web"; export default class Home extends Route { Frame(props) { return <main><Link to="about">about</Link>{props.children}</main>; } Index() { return <h1>home</h1>; } }`,
      "(about).tsx": PAGE,
      "(room)/[id]/(log).tsx": `${ROUTE} export default class Log extends Route { new() { globalThis.log = this; } }`,
      "(room)/[id]/index.tsx": `import { Link, Route } from "@expressive/web"; export default class Room extends Route { id = ""; new() { globalThis.room = this; } render() { return <><Link to="notes">notes</Link>{this.children}<Route as={() => <h1>room</h1>} /></>; } }`,
      "(files)/[...rest].tsx": `${ROUTE} export default class Files extends Route { rest: string[] = []; render() { return <button onClick={() => this.go({ rest: ["x", "y"] })}>{this.rest.join("/")}</button>; } }`,
    }, "/room/1");

    await shows(() => view.querySelector("h1")?.textContent, "room");
    expect([...view.querySelectorAll("a")].map(a => a.getAttribute("href"))).toEqual(["/about", "/room/1/notes"]);
    go("/room/1/log");
    await vi.waitFor(() => expect((globalThis as any).log).toBeDefined());
    (globalThis as any).log.go({});
    await shows(() => window.location.pathname, "/room/1/log");
    expect(() => (globalThis as any).log.go({ id: "2" })).toThrow(`app/(room)/[id]/(log).tsx: go() sets the route's own param - "id" isn't it; it has none.`);
    go("/room/1");

    const room = (globalThis as any).room;

    room.go(".");
    room.go(null);
    room.go("");
    await shows(() => window.location.pathname, "/room/1");

    const back = vi.spyOn(window.history, "go").mockImplementation(() => {});

    room.go(-1);
    expect(back).toHaveBeenCalledWith(-1);
    back.mockRestore();
    go("/files/a");
    await shows(() => view.textContent, "abouta");
    expect(() => room.go({ id: "2" })).toThrow("app/(room)/[id]/index.tsx: params are set while its route matches - this one no longer does.");
    view.querySelector("button")!.click();
    await shows(() => window.location.pathname, "/files/x/y");
    delete (globalThis as any).room;
    delete (globalThis as any).log;
  });

  it("will show the root's error screen for a root module that resolves no component", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const root = write({ "index.tsx": `let value = () => null; export { value as default }; globalThis.swap = () => (value = 5);` });
    const out = join(root, "out", "routes.tsx");

    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, PRAGMA + await generateRoutes(join(root, "app"), dirname(out), modules));
    (globalThis as any).swap();
    delete (globalThis as any).swap;
    location("/");

    const view = await mount((await import(/* @vite-ignore */ out)).default);

    await shows(() => view.querySelector("p")?.textContent, "app/index.tsx resolved no component.");
    view.querySelector("button")!.click();
    await shows(() => view.querySelector("p")?.textContent, "app/index.tsx resolved no component.");
  });
});

describe("plugin route types", () => {
  const describe = ({ about }: Record<string, any>) => ({ ...about });
  const types = routeTypes([{}, { api: {} }, { api: { expressiveRoutes: { extensions: [".mts", ".mdx", ".tsx"], describe } } }]);
  const typed = { ...modules, types };
  const content = (text: string, about = {}) => `import { jsx } from "@expressive/web/jsx-runtime"; export default () => jsx("p", { children: "${text}" }); export const about = ${JSON.stringify(about)};`;
  const bare = "export default () => null;";
  const frame = `${ROUTE} export default class Docs extends Route { Frame(props) { return <main>{props.children}</main>; } }`;

  const build = (files: Record<string, string>) => {
    const root = write(files);
    return generateRoutes(join(root, "app"), join(root, "out"), typed);
  };

  it("will take no module extension from a plugin", () => {
    expect([...types.keys()]).toEqual([".mts", ".mdx"]);
  });

  it("will list their files by name, a partial left out", async () => {
    const files = (pages: string) => ({ "index.json": `{ "pages": ${pages} }`, "b.mts": content("b"), "a.mts": content("a"), "_note.mts": content("note") });

    expect([...(await build(files(`["b", "a"]`))).matchAll(/<Route key={"(.*?)"}/g)].map(match => match[1])).toEqual(["b", "a"]);
    await expect(build(files(`["b"]`))).rejects.toThrow(`app/a.mts: the folder's pages doesn't list it - add "a", or start its name with \`_\` if it is a partial.`);
  });

  it("will show an index beside an index.json at the folder's path, under its label", async () => {
    const files = { "index.tsx": PAGE, "(docs)/index.json": `{ "label": "Docs", "pages": ["a"] }`, "(docs)/index.mts": content("home", { label: "Home" }), "(docs)/a.mts": content("a") };
    const root = write(files);
    const out = await generateRoutes(join(root, "app"), join(root, "out"), typed);

    expect(await pagePatterns(join(root, "app"), typed)).toEqual(["/", "/docs", "/docs/a"]);
    expect(out).toMatch(/<Route to="docs" label={"Docs"}>\s*<Route label={"Home"} as={\w+} \/>/);
  });

  it("will route their files by name with a label and meta, sorted by meta.order", async () => {
    const files = {
      "index.tsx": PAGE,
      "(guide)/index.mts": content("guide", { label: "Guide", meta: { order: 2 } }),
      "(guide)/usage.mts": content("usage", { label: "Usage", meta: { order: 2 } }),
      "(guide)/install.mts": content("install", { meta: { order: 1 } }),
      "(guide)/api.mts": content("api"),
      "(guide)/__draft.mts": "export const Page = <not a module",
      "(guide)/_partial.mdx": content("partial"),
      "ui/_note.mdx": content("partial"),
      "ui/__fixtures__/sample.mts": content("sample"),
      "about.mts": content("about", { meta: { order: 1 } }),
    };
    const out = await build(files);
    const at = (name: string) => out.indexOf(`<Route to="${name}"`);

    expect(out).toMatch(/<Route to="guide" label={"Guide"} meta={{"order":2}}>\s*<Route label={"Guide"} meta={{"order":2}} as={GuideRoute} \/>/);
    expect(out).toContain('<Route to="usage" label={"Usage"} meta={{"order":2}} as={GuideUsageRoute} />');
    expect([at("about"), at("guide"), at("install"), at("usage"), at("api")]).toEqual([at("about"), at("guide"), at("install"), at("usage"), at("api")].sort((a, b) => a - b));
    expect(out).not.toMatch(/draft|partial|note|sample/i);

    const root = write(files);

    expect((await staticPaths(join(root, "app"), typed)).paths.sort()).toEqual(["/", "/about", "/guide", "/guide/api", "/guide/install", "/guide/usage"]);
  });

  it("will show an index inside the Route of the index.tsx beside it", async () => {
    const root = write({
      "(docs)/index.tsx": frame,
      "(docs)/index.mts": content("intro", { label: "Docs", meta: { icon: "book" } }),
      "(docs)/install.mts": content("install"),
      "(docs)/[id]/index.tsx": PAGE,
    });
    const out = join(root, "out", "routes.tsx");
    const code = await generateRoutes(join(root, "app"), dirname(out), typed);

    expect(code).toMatch(/<Route to="docs" label={"Docs"} meta={{"icon":"book"}} as={DocsRoute}>\s*<Route label={"Docs"} meta={{"icon":"book"}} as={DocsContentRoute} \/>\s*<Route to="install"/);
    expect(code).toContain('taken: ["install"]');

    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, PRAGMA + code);
    location("/docs");

    const view = await mount((await import(/* @vite-ignore */ out)).default);

    await shows(() => view.querySelector("main p")?.textContent, "intro");
    go("/docs/install");
    await shows(() => view.querySelector("main p")?.textContent, "install");
    expect(view.querySelectorAll("p")).toHaveLength(1);
  });

  it("will sort and emit by a Route class's own meta, over its content index's", async () => {
    const section = (meta: string) => `${ROUTE} export default class Section extends Route { meta = ${meta}; }`;
    const out = await build({
      "index.tsx": PAGE,
      "(a)/index.tsx": section('{ order: 3, icon: "a" }'),
      "(b)/index.tsx": section("{ order: 2, badge: () => 1 }"),
      "(c)/index.tsx": section("{ order: 1, count: 1n }"),
      "(c)/index.mts": content("c", { meta: { order: 9 } }),
    });
    const at = (name: string) => out.indexOf(`<Route to="${name}"`);

    expect(at("c")).toBeGreaterThan(-1);
    expect(at("c")).toBeLessThan(at("b"));
    expect(at("b")).toBeLessThan(at("a"));
    expect(out).toContain('<Route to="a" meta={{"order":3,"icon":"a"}} as={ARoute}>');
    expect(out).toContain('<Route to="b" as={BRoute}>');
    expect(out).toContain('<Route to="c" as={CRoute}>');
  });

  it("will keep the label of a Route over its content index's", async () => {
    const out = await build({
      "(docs)/index.tsx": `${ROUTE} export default class Docs extends Route { label = "Own"; }`,
      "(docs)/index.mts": content("intro", { label: "Title" }),
    });

    expect(out).toContain('<Route to="docs" label={"Own"} as={DocsRoute}>');
  });

  it("will throw where two files serve one path", async () => {
    await expect(build({ "(a)/index.tsx": PAGE, "(a)/index.mts": bare })).rejects.toThrow("both serve the folder's page");
    await expect(build({ "index.tsx": FRAME, "index.mts": bare })).rejects.toThrow("app/index.mts and app/index.tsx both serve the folder's page");
    await expect(build({ "(a).tsx": PAGE, "a.mts": bare })).rejects.toThrow("serve the same path");
    await expect(build({ "a.mts": bare, "(a)/index.mts": bare })).rejects.toThrow("both serve /a");
  });

  it("will throw for one unreachable below a plain folder, without a default, or that fails to load", async () => {
    const stray = await build({ "index.tsx": PAGE, "ui/a.mts": bare, "ui/b.mts": bare }).catch(error => error.message);

    expect(stray).toBe("app/ui/a.mts: unreachable page - its folder ui/ isn't a route. Name the folder (ui)/, or start a partial's name with `_`.");
    await expect(build({ "index.mts": "export const a = 1;" })).rejects.toThrow("app/index.mts: a route module exports default");
    await expect(build({ "a.mts": "throw new Error('broke');" })).rejects.toThrow("Loading it threw: broke");
  });

  it("will throw for a page whose package's plugin is missing, but not in a plain folder", async () => {
    const generate = (files: Record<string, string>) => {
      const root = write({ "index.tsx": PAGE, ...files });
      return generateRoutes(join(root, "app"), join(root, "out"), modules);
    };

    await expect(generate({ "(docs)/guide.mdx": "# Hi" })).rejects.toThrow("app/(docs)/guide.mdx: no plugin makes .mdx files pages - install @expressive/mdx");
    await expect(generate({ "(docs)/_note.mdx": "# Hi" })).rejects.toThrow("app/(docs)/_note.mdx: no plugin makes .mdx files pages");
    expect(await generate({ "content/guide.mdx": "# Hi", "notes.txt": "Hi" })).not.toContain("guide");
  });

  it("will throw for a name that is not a plain one", async () => {
    await expect(build({ "(a).mts": bare })).rejects.toThrow("app/(a).mts: .mts files are pages by their plain names - rename it a.mts.");
    await expect(build({ "_a.mjs": bare, "ui/_a.mts": bare })).rejects.toThrow("app/ui/_a.mts: a `_` module has no address here");
    await expect(build({ "a(b).mts": bare })).rejects.toThrow("can't hold parentheses or brackets");
    await expect(build({ "a#b.mts": bare })).rejects.toThrow("a page's name can't hold");
    await expect(build({ "[].mts": bare })).rejects.toThrow("a param needs a name");
  });

  it("will route a [name] file as a param", async () => {
    expect(await build({ "[id].mts": bare })).toContain('to=":id"');
  });

  it("will show an index at the bare path of a param with a default", async () => {
    const out = await build({
      "[lang]/index.tsx": `${ROUTE} export default class Lang extends Route { lang = "en"; }`,
      "[lang]/index.mts": content("intro"),
    });

    expect(out.match(/<Route as={\w*ContentRoute} \/>/g)).toHaveLength(2);
    expect(out).not.toContain("as={Bare}");
  });

  it("will throw for a label or meta the routes can't hold, and where describing fails", async () => {
    const about = (source: string) => ({ "a.mts": `${bare} export const about = ${source};` });

    expect(await build(about('{ meta: { icon: "a", date: undefined } }'))).toContain('meta={{"icon":"a"}}');
    await expect(build(about("{ label: 2024 }"))).rejects.toThrow("app/a.mts: label must be a string.");
    await expect(build(about("{ meta: { icon: 'a', date: new Date(0) } }"))).rejects.toThrow("app/a.mts: meta must be plain JSON - date can't");
    await expect(build(about("{ get label() { throw new Error('broke'); } }"))).rejects.toThrow("app/a.mts: describing it threw: broke");
  });

  it("will leave a route unlabelled by a type that describes nothing", async () => {
    const root = write({ "a.mts": bare });
    const plain = { ...modules, types: routeTypes([{ api: { expressiveRoutes: { extensions: [".mts"] } } }]) };

    expect(await generateRoutes(join(root, "app"), join(root, "out"), plain)).toContain('<Route to="a" as={ARoute} />');
  });
});

describe("pages", () => {
  const LIST = (pages: string, rest = "") => `${ROUTE} export default class Docs extends Route { pages = ${pages}; ${rest} }`;
  const fails = (files: Record<string, string>) => expect(generate(files)).rejects;
  const order = (out: string) => [...out.matchAll(/<Route key={"(.*?)"}/g)].map(match => match[1]);

  it("will route what an index lists, plain files and folders included, in its order", async () => {
    const files = {
      "(docs)/index.tsx": LIST(`["setup", "[id]", "guides", "about"]`),
      "(docs)/(about).tsx": `${ROUTE} export default class About extends Route { meta = { order: 1 }; Index() { return <p>about</p>; } }`,
      "(docs)/[id].tsx": PAGE,
      "(docs)/setup.tsx": PAGE,
      "(docs)/helper.tsx": "export const Page = 1;",
      "(docs)/guides/index.tsx": LIST(`["deep"]`),
      "(docs)/guides/deep.tsx": PAGE,
      "(docs)/guides/code.tsx": PAGE,
    };

    expect(order(await generate(files))).toEqual(["setup", "guides", "deep", "about", "[id]"]);
    expect(await patterns(files)).toEqual(["/docs", "/docs/setup", "/docs/:id", "/docs/guides", "/docs/guides/deep", "/docs/about"]);
  });

  it("will take a route by name over a plain file or folder beside it", async () => {
    const out = await generate({
      "index.tsx": LIST(`["setup"]`),
      "(setup).tsx": PAGE,
      "setup.tsx": "export const Demo = () => null;",
      "setup/part.tsx": "export const part = 1;",
      "setup.css": "",
    });

    expect(out).toContain("app/(setup).tsx");
    expect(out).not.toContain("app/setup.tsx");
  });

  it("will list a rest param by its name", async () => {
    const files = { "index.tsx": LIST(`["[...rest]", "a"]`), "[...rest].tsx": PAGE, "a.tsx": PAGE };

    expect(order(await generate(files))).toEqual(["a", "[...rest]"]);
  });

  it("will fail a list it can't read or match, and a route it leaves out", async () => {
    await fails({ "index.tsx": LIST(`"setup"`) }).toThrow("app/index.tsx: pages lists the folder's files and folders by name - an array of strings.");
    await fails({ "index.tsx": LIST(`["index"]`) }).toThrow("app/index.tsx: pages can't list index");
    await fails({ "index.tsx": LIST(`["(a)"]`), "(a).tsx": PAGE }).toThrow(`app/index.tsx: pages lists "(a)" - leave out the parentheses, "a".`);
    await fails({ "index.tsx": LIST(`["a"]`), "a.tsx": `throw new Error("boom");` }).toThrow(/a\.tsx.*boom/);
    await fails({ "index.tsx": LIST(`["a"]`), "a.tsx": "export const x = 1;" }).toThrow("app/a.tsx: a route module exports default");
    await fails({ "index.tsx": LIST(`["a", "a"]`) }).toThrow(`app/index.tsx: pages lists "a" twice.`);
    await fails({ "index.tsx": LIST(`["gone"]`), "gone.css": "" }).toThrow(`app/: pages lists "gone", but no page file or folder there has that name.`);
    await fails({ "index.tsx": LIST(`["a"]`), "a.tsx": PAGE, "a/index.tsx": PAGE }).toThrow(`app/: pages lists "a", which a/ and a.tsx each match - put the route's name in parentheses.`);
    await fails({ "index.tsx": LIST(`["a"]`), "a/part.ts": "export const part = 1;" }).toThrow("app/a/: the folder above lists it in pages, but it has no page.");
    await fails({ "index.tsx": LIST(`[]`), "(old).tsx": PAGE }).toThrow(`app/(old).tsx: the folder's pages doesn't list it - add "old", or give it a plain name if it isn't a route.`);
    await fails({ "index.tsx": LIST(`[]`), "[id]/index.tsx": PAGE }).toThrow(`app/[id]/: the folder's pages doesn't list it - add "[id]"`);
    await fails({ "(about).tsx": LIST(`["a"]`) }).toThrow("app/(about).tsx: pages lists what is beside a folder's index");
  });

  it("will label and order a folder by its index.json, its own path a 404", async () => {
    const files = {
      "index.tsx": PAGE,
      "(docs)/index.json": `{ "label": "Docs", "meta": { "icon": "book" }, "pages": ["b", "a"] }`,
      "(docs)/a.tsx": PAGE,
      "(docs)/b.tsx": PAGE,
    };
    const out = await generate(files);

    expect(out).toContain(`<Route to="docs" label={"Docs"} meta={{"icon":"book"}}>`);
    expect(order(out)).toEqual(["b", "a"]);
    expect(await patterns(files)).toEqual(["/", "/docs/b", "/docs/a"]);

    const nav = `import { NavLinks, Route } from "@expressive/web"; class Nav extends NavLinks { Group({ label, children }) { return <li><b>{label}</b>{children}</li>; } } export default class Home extends Route { Frame({ children }) { return <main><Nav /><section>{children}</section></main>; } Index() { return <p>home</p>; } Default() { return <p>lost</p>; } }`;
    const { view } = await app({ ...files, "index.tsx": nav }, "/docs");
    const text = (selector: string) => [...view.querySelectorAll(selector)].map(each => each.textContent).join();

    await shows(() => text("section"), "lost");
    expect(text("b")).toBe("Docs");
    expect(text("a[href^='/docs']")).toBe("/docs/b,/docs/a");
    go("/docs/a");
    await shows(() => text("section"), "page");
    expect(text("b")).toBe("Docs");
  });

  it("will fail an index.json that isn't a Route's fields, or sits beside an index.tsx", async () => {
    await fails({ "(a)/index.json": "{" }).toThrow("app/(a)/index.json: it doesn't parse");
    await fails({ "(a)/index.json": "[]" }).toThrow("app/(a)/index.json: an index.json is its folder's Route, an object with label, meta and pages.");
    await fails({ "(a)/index.json": `{ "label": 1, "rows": [] }` }).toThrow("label, rows can't be read");
    await fails({ "(a)/index.json": `{ "pages": 1 }` }).toThrow("app/(a)/index.json: pages lists the folder's files");
    await fails({ "(a)/index.json": "{}", "(a)/index.tsx": PAGE }).toThrow("app/(a)/index.json and app/(a)/index.tsx serve the same path - keep one.");
  });

  it("will load no module twice, and fail one whose class throws once", async () => {
    const root = write({ "index.tsx": LIST(`["a"]`), "a/index.tsx": LIST(`["b"]`), "a/b.tsx": PAGE });
    const load = vi.fn(modules.load);

    await generateRoutes(join(root, "app"), join(root, "out"), { ...modules, load });

    const files = load.mock.calls.flatMap(([files]) => files);

    expect(files).toHaveLength(3);
    expect(new Set(files).size).toBe(3);
    await fails({ "index.tsx": `${ROUTE} export default class Docs extends Route { pages = nope(); }` }).toThrow("new Docs() threw");
  });

  it("will follow pages as it changes, withholding and reordering without a remount", async () => {
    const files = {
      "(docs)/index.tsx": `import { NavLinks, Route } from "@expressive/web"; export default class Docs extends Route { pages = ["a", "b", "[id]"]; new() { globalThis.docs = this.is; } Frame({ children }) { return <main><nav><NavLinks /></nav><section>{children}</section></main>; } Default() { return <p>lost</p>; } }`,
      "(docs)/a.tsx": `import { Component } from "@expressive/mvc"; export default class A extends Component { n = Math.random(); render() { return <i>{this.n}</i>; } }`,
      "(docs)/b.tsx": `export default () => <i>b</i>;`,
      "(docs)/[id].tsx": `export default ({ id }) => <i>{id}</i>;`,
    };
    const { view } = await app(files, "/docs/a");
    const docs = () => (globalThis as any).docs as { pages?: string[] };
    const nav = () => [...view.querySelectorAll("nav a")].map(a => a.getAttribute("href")).join();
    const body = () => view.querySelector("section")!.textContent;

    await shows(() => /^0\./.test(body()!), true);
    const state = body();

    expect(nav()).toBe("/docs,/docs/a,/docs/b");

    docs().pages = ["[id]", "b", "a"];
    await shows(nav, "/docs,/docs/b,/docs/a");
    expect(body()).toBe(state);

    docs().pages = ["b", "[id]"];
    await shows(nav, "/docs,/docs/b");
    await shows(body, "lost");

    docs().pages = undefined;
    await shows(nav, "/docs,/docs/a,/docs/b");
    go("/docs/7");
    await shows(body, "7");
  });

  it("will take pages set where none were at first, and go back to them on reset()", async () => {
    const { view } = await app({
      "(docs)/index.tsx": `import { NavLinks, Route } from "@expressive/web"; export default class Docs extends Route { new() { globalThis.docs = this.is; } Frame({ children }) { return <main><nav><NavLinks /></nav>{children}</main>; } }`,
      "(docs)/(a).tsx": PAGE,
      "(docs)/(b).tsx": PAGE,
    }, "/docs/b");
    const docs = () => (globalThis as any).docs;
    const nav = () => [...view.querySelectorAll("nav a")].map(a => a.getAttribute("href")).filter(href => href != "/docs").join();

    await shows(nav, "/docs/a,/docs/b");

    const first = docs();

    first.pages = ["b", "a"];
    await shows(nav, "/docs/b,/docs/a");
    first.reset();
    await shows(nav, "/docs/a,/docs/b");
    expect(docs()).not.toBe(first);
  });

  it("will keep the frame and the page shown as a sibling is withheld", async () => {
    const built = vi.fn();
    (globalThis as any).built = built;
    const { view } = await app({
      "(docs)/index.tsx": `import { Component } from "@expressive/mvc"; import { NavLinks, Route } from "@expressive/web"; class Side extends Component { new() { globalThis.built("side"); } render() { return <i />; } } export default class Docs extends Route { pages = ["a", "b"]; new() { globalThis.docs = this.is; } Frame({ children }) { return <main><Side /><nav><NavLinks /></nav>{children}</main>; } }`,
      "(docs)/a.tsx": `import { Component } from "@expressive/mvc"; export default class A extends Component { new() { globalThis.built("a"); } render() { return <h1>a</h1>; } }`,
      "(docs)/b.tsx": PAGE,
    }, "/docs/a");

    await shows(() => view.querySelectorAll('a[href="/docs/b"]').length, 1);
    (globalThis as any).docs.pages = ["a"];
    await shows(() => view.querySelectorAll('a[href="/docs/b"]').length, 0);
    expect(built.mock.calls.flat().sort()).toEqual(["a", "side"]);
  });

  it("will not build a page withheld as its Route is built", async () => {
    const built = vi.fn();
    (globalThis as any).built = built;
    const { view } = await app({
      "(docs)/index.tsx": `${ROUTE} export default class Docs extends Route { pages = ["a", "admin"]; new() { this.pages = ["a"]; } Frame({ children }) { return <main>{children}</main>; } Default() { return <p>none</p>; } }`,
      "(docs)/a.tsx": PAGE,
      "(docs)/admin.tsx": `${ROUTE} export default class Admin extends Route { new() { globalThis.built(); } Index() { return <h1>secret</h1>; } }`,
    }, "/docs/admin");

    await shows(() => view.textContent, "none");
    expect(built).not.toHaveBeenCalled();
  });

  it("will leave a leaf no children, and link it once under a label set as it is built", async () => {
    const { view } = await app({
      "index.tsx": `import { NavLinks, Route } from "@expressive/web"; export default class Home extends Route { Frame({ children }) { return <main><nav><NavLinks /></nav>{children}</main>; } }`,
      "(c).tsx": `${ROUTE} export default class C extends Route { label = "See"; new() { this.label = "Sea"; } Frame({ children }) { return <p>{this.children ? "below" : "leaf"}{children}</p>; } Index() { return <b>c</b>; } }`,
    }, "/c");

    await shows(() => view.querySelector("p")?.textContent, "leafc");
    expect(view.querySelectorAll('nav a[href="/c"]')).toHaveLength(1);
  });

  it("will name an index in NavLinks by its class's label, listing a section once", async () => {
    const NAV = (name: string, label: string) => `import { NavLinks, Route } from "@expressive/web"; export default class ${name} extends Route { label = "${label}"; Frame({ children }) { return <><nav id="${name}"><NavLinks /></nav>{children}</>; } Index() { return <b>{[Route.get(), Route.get().parent, Route.get().parent?.parent].map(route => route?.label).join()}</b>; } }`;
    const files = {
      "index.tsx": NAV("Site", "Home"),
      "(guides)/index.tsx": NAV("Guides", "Guides"),
      "(guides)/(setup).tsx": `${ROUTE} export default class Setup extends Route { label = "Setup"; Index() { return <i>{Route.get().parent.parent.parent.label}</i>; } Default() { return <p>lost</p>; } }`,
    };
    const { view, module } = await app(files, "/guides");
    const links = (root: ParentNode, id: string) => [...root.querySelectorAll(`#${id} a`)].map(a => `${a.getAttribute("href")} ${a.textContent}`);
    const site = ["/ Home", "/guides Guides", "/guides/setup Setup"];
    const guides = ["/guides Guides", "/guides/setup Setup"];
    const served = document.createElement("div");

    served.innerHTML = (await renderToString(jsx(module.default, {}))).html;
    expect([links(served, "Site"), links(served, "Guides")]).toEqual([site, guides]);

    await shows(() => view.querySelector("b")?.textContent, ",Guides,Guides");
    expect([links(view, "Site"), links(view, "Guides")]).toEqual([site, guides]);
    go("/guides/setup");
    await shows(() => view.querySelector("i")?.textContent, "Guides");
    expect([links(view, "Site"), links(view, "Guides")]).toEqual([site, guides]);
    go("/");
    await shows(() => view.querySelector("b")?.textContent, ",Home,Home");
    expect(links(view, "Site")).toEqual(site);
  });

  it("will refuse a name at runtime that generation didn't list", async () => {
    const { Model } = await import("@expressive/mvc");
    const seen: string[] = [];
    const stop = Model.on({ catch(error) { seen.push((error as Error).message); } });
    const { view } = await app({
      "(docs)/index.tsx": `${ROUTE} export default class Docs extends Route { pages = ["a"]; new() { globalThis.docs = this.is; } Frame({ children }) { return <main>{children}</main>; } }`,
      "(docs)/a.tsx": PAGE,
    }, "/docs/a");

    await shows(() => view.textContent, "page");
    (globalThis as any).docs.pages = ["a", "gone"];
    await vi.waitFor(() => expect(seen.join()).toContain(`Docs: pages has "gone", which wasn't among them at generation`));
    stop();
  });
});
