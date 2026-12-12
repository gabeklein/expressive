// @vitest-environment happy-dom
// @vitest-environment-options { "url": "http://localhost/" }

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";

import { Component, Model } from "@expressive/mvc";
import { Link, Redirect } from "@expressive/router";

import { browserRouter, location, mount, settle } from "../../test.setup";
import { Route } from "../client";
import { declared, paramsModule } from "./params";
import { generateRoutes, pagePatterns, staticPaths } from "./routes";
import { routeScanner } from "./scan";
import { scanExports } from "./scan";

describe("app/ routing (codegen)", () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  /** Build a temp `app/` tree, generate its router module, and drop the empty boundaries most tests don't assert. */
  async function generate(files: Record<string, string>): Promise<string> {
    return (await generateRaw(files)).replaceAll(" fallback={null}", "");
  }

  function generateRaw(files: Record<string, string>): Promise<string> {
    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);

    const appDir = join(root, "app");
    for (const [path, src] of Object.entries(files)) {
      const full = join(appDir, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, src);
    }

    return generateRoutes(appDir, join(root, "out"), scanExports);
  }

  it("will list the static pages for a build to render ahead", async () => {
    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);

    const appDir = join(root, "app");
    const files = {
      "index.tsx": PAGE,
      "about.tsx": PAGE,
      "helper.tsx": "export const x = 1;",
      "docs/index.tsx": PAGE,
      "docs/intro.tsx": PAGE,
      "docs/guide/setup.tsx": PAGE,
      "blog.tsx": PAGE + '; export const Params = { slug: "" }; export const paths = () => [];',
      "paths.tsx": PAGE + "; export const paths = () => [];",
      "tally/index.tsx": PAGE,
      "tally/sub.tsx": PAGE,
      "shop/index.tsx": PAGE,
      "shop/cart/index.tsx": PAGE,
      "_draft/index.tsx": PAGE,
      "_notes.tsx": PAGE,
      "about.test.tsx": PAGE,
      "about.spec.tsx": PAGE,
      "page.d.ts": "export declare const Page: () => null;",
    };

    for (const [path, src] of Object.entries(files)) {
      mkdirSync(dirname(join(appDir, path)), { recursive: true });
      writeFileSync(join(appDir, path), src);
    }

    const { paths, sources } = await staticPaths(appDir, scanExports);

    expect(paths.sort()).toEqual(["/", "/about", "/docs", "/docs/guide/setup", "/docs/intro", "/paths", "/shop", "/shop/cart", "/tally", "/tally/sub"]);
    expect(sources.map(file => relative(appDir, file))).toEqual(["blog.tsx"]);
    expect((await pagePatterns(appDir, scanExports)).sort()).toEqual([
      "/", "/about", "/blog/:slug", "/docs", "/docs/guide/setup", "/docs/intro", "/paths", "/shop", "/shop/cart", "/tally", "/tally/sub",
    ]);
  });

  it("will count leaf defaults in page patterns and prerender paths", async () => {
    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);
    const appDir = join(root, "app");
    const files = {
      "index.tsx": PAGE,
      "about.tsx": "export default () => null;",
      "blog.tsx": 'export default () => null; export const Params = { slug: "" }; export const paths = () => [];',
      "locked/secret.tsx": "export default () => null;",
    };
    for (const [path, source] of Object.entries(files)) {
      mkdirSync(dirname(join(appDir, path)), { recursive: true });
      writeFileSync(join(appDir, path), source);
    }
    expect((await pagePatterns(appDir, scanExports)).sort()).toEqual(["/", "/about", "/blog/:slug", "/locked/secret"]);
    const { paths, sources } = await staticPaths(appDir, scanExports);
    expect(paths.sort()).toEqual(["/", "/about", "/locked/secret"]);
    expect(sources.map(file => relative(appDir, file))).toEqual(["blog.tsx"]);
  });

  it("will count a childless index default as a page", async () => {
    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);
    const appDir = join(root, "app");
    mkdirSync(join(appDir, "me"), { recursive: true });
    writeFileSync(join(appDir, "index.tsx"), PAGE);
    writeFileSync(join(appDir, "me/index.tsx"), 'import { Component } from "@expressive/mvc"; export default class Me extends Component { render() { return <p>me</p>; } }');
    expect(await pagePatterns(appDir, scanExports)).toContain("/me");
    expect((await staticPaths(appDir, scanExports)).paths).toContain("/me");
    const out = await generateRoutes(appDir, join(root, "out"), scanExports);
    expect(out).toContain('enter={watching(() => MeScope(), "app/me/index.tsx", true)}');
  });


  const PAGE = "export function Page(){ return null }";
  const LAYOUT = "export function Layout({ children }){ return children }";

  describe("content modules", () => {
    async function scanned(files: Record<string, string>, about: Record<string, { label?: string }> = {}) {
      const root = mkdtempSync(join(tmpdir(), "routes-"));
      dirs.push(root);

      const appDir = join(root, "app");

      for (const [path, src] of Object.entries(files)) {
        mkdirSync(dirname(join(appDir, path)), { recursive: true });
        writeFileSync(join(appDir, path), src);
      }

      const compile = (source: string, path: string) => ({ code: source, ...about[relative(appDir, path)] });
      const scan = routeScanner([{ api: { expressive: { routes: { extensions: [".md", ".mdx"], compile } } } }]);

      return generateRoutes(appDir, join(root, "out"), scan);
    }

    const MD = "export default () => null;";

    it("will throw when a content index and another page serve one path", async () => {
      await expect(scanned({ "guide/index.tsx": PAGE, "guide/index.md": MD })).rejects.toThrow("both serve the folder's page");
      await expect(scanned({ "guide.md": MD, "guide/index.md": MD })).rejects.toThrow("both serve /guide");
      await expect(scanned({ "guide.tsx": PAGE, "guide/index.md": MD })).rejects.toThrow("both serve /guide");
      await expect(scanned({ "guide/index.md": MD, "guide/index.mdx": MD })).rejects.toThrow("both serve the folder's page");
    });

    it("will take an exported label over the frontmatter title", async () => {
      const out = await scanned({ "a.md": MD + ' export const label = "Export";', "b.md": MD }, { "a.md": { label: "Title" }, "b.md": { label: "Title" } });

      expect(out).toContain('<Route to="a" label={"Export"}');
      expect(out).toContain('<Route to="b" label={"Title"}');
      await expect(scanned({ "c.md": MD + " const x = 'a'; export const label = x + x;" }, { "c.md": { label: "Title" } })).rejects.toThrow("not a string literal");
    });
  });

  it("will route a plugin's content modules, with their label, meta and order", async () => {
    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);

    const appDir = join(root, "app");
    const files: Record<string, string> = {
      "index.tsx": LAYOUT,
      "index.md": "export default () => null;",
      "guide/index.md": "export default () => null;",
      "guide/usage.md": "export default () => null;",
      "guide/install.md": "export default () => null;",
      "changelog.md": 'export default () => null; export const label = "Changes";',
      "guide/_partial.md": "export default () => null;",
      "notes.txt": "",
    };
    const about: Record<string, { code: string; label?: string; meta?: Record<string, unknown> }> = {
      "index.md": { code: files["index.md"], label: "Home" },
      "guide/index.md": { code: files["guide/index.md"], label: "Guide", meta: { order: 2 } },
      "guide/usage.md": { code: files["guide/usage.md"], label: "Usage", meta: { order: 2 } },
      "guide/install.md": { code: files["guide/install.md"], meta: { order: 1 } },
    };

    for (const [path, src] of Object.entries(files)) {
      mkdirSync(dirname(join(appDir, path)), { recursive: true });
      writeFileSync(join(appDir, path), src);
    }

    const compile = (source: string, path: string) => about[relative(appDir, path)] ?? source;
    const scan = routeScanner([{}, { api: { expressive: { routes: { extensions: [".md"], compile } } } }]);
    const code = (await generateRoutes(appDir, join(root, "out"), scan)).replaceAll(" fallback={null}", "");
    const at = (text: string) => code.indexOf(text);

    expect(code).toContain(`<Route label={"Home"} as={RootLayout}`);
    expect(code).toContain(`<Route label={"Home"} as={IndexScoped}>`);
    expect(code).toContain(`<Route to="guide" label={"Guide"} meta={{"order":2}}>`);
    expect(code).toContain(`<Route to="changelog" label={"Changes"}`);
    expect(at("as={GuideIndexScoped}")).toBeLessThan(at("as={GuideInstallScoped}"));
    expect(at("as={GuideInstallScoped}")).toBeLessThan(at("as={GuideUsageScoped}"));
    expect(code).not.toContain("_partial");
    expect(code).not.toContain("notes");

    expect((await staticPaths(appDir, scan)).paths.sort()).toEqual(["/", "/changelog", "/guide", "/guide/install", "/guide/usage"]);
  });
  const LOADING = "export function Loading(){ return null }";
  const CATCH = "export function Catch(){ return null }";
  const NOTFOUND = "export function NotFound(){ return null }";
  const ENTER = "export default ({ children }) => children";
  const SCOPE = "export default class Session extends Model {}";

  it("root is always a scope; lone index becomes the \"/\" page + implicit 404", async () => {
    const out = await generate({ "index.tsx": PAGE });
    expect(out).toContain('import { NotFound, Route, Router } from "@expressive/dev";');
    expect(out).toContain('import { Page as Root } from "../app/index.tsx";');
    expect(out).toMatch(/<Route Catch={DefaultCatch}>\s*<Route as={Root} \/>\s*<Route none as={missing} \/>\s*<\/Route>/);
  });

  it("will reject a route NotFound export with migration guidance", async () => {
    await expect(generate({ "index.tsx": `${PAGE}\n${NOTFOUND}` })).rejects.toThrow('Import { NotFound } from "@expressive/dev" and export Catch');
  });

  it("will reject a default entry hook with a route parameter", async () => {
    await expect(generate({ "index.tsx": `${PAGE}\nexport default function (route) { return route.path; }` }))
      .rejects.toThrow('default takes "route" - entry hooks no longer redirect by return value');
  });

  it("will reserve generated names when aliasing routes", async () => {
    const out = await generate({
      "index.tsx": PAGE,
      "default/index.tsx": `${PAGE}\n${CATCH}`,
      "not-found.tsx": PAGE,
    });
    expect(out).toContain("Catch as DefaultCatch_");
    expect(out).toContain('const NotFound_ = load(() => import("../app/not-found.tsx")');
    expect(out).toContain("Catch={DefaultCatch_}");
  });

  it("will not let a leaf Catch claim unmatched children", async () => {
    const out = await generate({ "index.tsx": PAGE, "foo.tsx": `${PAGE}\n${CATCH}` });
    expect(out).toContain('<Route to="foo" as={Foo} Catch={FooCatch} />');
  });

  it("Layout makes a scope; index page is a to-less child; missing route is last", async () => {
    const out = await generate({ "index.tsx": `${PAGE}\n${LAYOUT}` });
    expect(out).toContain("import { Page as Root, Layout as RootLayout }");
    expect(out).toMatch(/<Route as={RootLayout} Catch={DefaultCatch}>\s*<Route as={Root} \/>\s*<Route none as={missing} \/>/);
  });

  it("Loading fills its scope's slot; Catch rides on the scope", async () => {
    const out = await generate({ "index.tsx": `${PAGE}\n${LOADING}\n${CATCH}` });
    expect(out).toContain("{ Page as Root, Loading as RootLoading, Catch as RootCatch }");
    expect(out).toMatch(/<Route Catch={RootCatch}>\s*<Route as={Root} fallback={<RootLoading \/>} \/>\s*<Route none as={missing} \/>/);
  });

  it("every route owns a boundary - empty where no Loading applies", async () => {
    const out = await generateRaw({ "index.tsx": PAGE, "about.tsx": PAGE });
    expect(out).toContain("<Route fallback={null} Catch={DefaultCatch}>");
    expect(out).toContain("<Route none as={missing} fallback={null} />");
    expect(out).toContain("<Route as={Root} fallback={null} />");
    expect(out).toContain('<Route to="about" as={About} fallback={null} />');
  });

  it("Loading covers each route in its Layout's slot, at any depth, but not the Layout", async () => {
    const out = await generateRaw({
      "index.tsx": PAGE,
      "projects/index.tsx": `${PAGE}\n${LAYOUT}\n${LOADING}`,
      "projects/item.tsx": `${PAGE}; export const Params = { id: "" };`,
      "projects/archive/index.tsx": PAGE,
      "projects/archive/year.tsx": PAGE,
    });
    expect(out).toContain('<Route to="projects" as={ProjectsLayout} fallback={null}>');
    expect(out).toContain("<Route as={Projects} fallback={<ProjectsLoading />} />");
    expect(out).toContain('<Route to="item/:id" as={ProjectsItem}');
    expect(out).toContain('<Route to="archive" as={Through} fallback={<ProjectsLoading />}>');
    expect(out).toContain("const Through = props => props.children;");
    expect(out).toContain('<Route to="year" as={ProjectsArchiveYear} fallback={<ProjectsLoading />} />');
  });

  it("a nested Layout starts a fresh slot", async () => {
    const out = await generateRaw({
      "index.tsx": `${PAGE}\n${LOADING}`,
      "settings/index.tsx": `${PAGE}\n${LAYOUT}`,
      "settings/tab.tsx": PAGE,
    });
    expect(out).toContain('<Route to="settings" as={SettingsLayout} fallback={<RootLoading />}>');
    expect(out).toContain('<Route to="tab" as={SettingsTab} fallback={null} />');
  });

  it("a page's own Loading covers it before its slot's", async () => {
    const out = await generateRaw({ "index.tsx": `${PAGE}\n${LOADING}`, "about.tsx": `${PAGE}\n${LOADING}` });
    expect(out).toContain('<Route to="about" as={About} fallback={<AboutLoading />} />');
  });

  it("a plain name is a static leaf → to=\"about\", loaded on demand", async () => {
    const out = await generate({ "index.tsx": PAGE, "about.tsx": PAGE });
    expect(out).toContain('const About = load(() => import("../app/about.tsx"), "app/about.tsx", "Page");');
    expect(out).toContain('<Route to="about" as={About} />');
    expect(out).toContain('import { Page as Root } from "../app/index.tsx";');
  });

  it("will throw for a remote module or remote/ folder under app/, pointing to api/", async () => {
    await expect(generate({ "index.tsx": PAGE, "tally/index.tsx": PAGE, "tally/remote.ts": "" })).rejects.toThrow("app/tally/remote.ts: server calls live in /api now - move it to api/tally/name.ts");
    await expect(generate({ "index.tsx": PAGE, "remote.mts": "" })).rejects.toThrow("app/remote.mts: server calls live in /api now - move it to api/name.ts");
    await expect(generate({ "index.tsx": PAGE, "note/item/remote/index.ts": "" })).rejects.toThrow("app/note/item/remote/: server calls live in /api now - move it to api/note/item/name.ts");
    await expect(generate({ "index.tsx": PAGE, "shop/Remote.ts": "export async function buy() {}" })).rejects.toThrow("app/shop/Remote.ts: server calls live in /api now - move it to api/shop/name.ts");
    await expect(generate({ "index.tsx": PAGE, "docs/remote/feed/latest.ts": "export async function feed() {}", "docs/remote/feed/notes.md": "" })).rejects.toThrow("move it to api/docs/name.ts");
  });

  it("will route a remote/ folder or keep a remote module holding route exports", async () => {
    const out = await generate({ "index.tsx": PAGE, "remote/index.tsx": "export default () => <h1>remote</h1>", "tally/index.tsx": PAGE, "tally/remote.ts": PAGE, "news/remote/today.ts": PAGE });

    expect(out).toContain('to="remote"');
    expect(out).toContain('to="today"');
    expect(out).toContain('import("../app/tally/remote.ts")');
  });

  it("will route a file named remote with no extension as nothing", async () => {
    const out = await generate({ "index.tsx": PAGE, "notes/index.tsx": PAGE, "notes/remote": "" });
    expect(out).not.toContain("remote");
  });

  it("a module exporting Loading or Catch is imported statically", async () => {
    const out = await generate({ "index.tsx": PAGE, "about.tsx": `${PAGE}\n${LOADING}`, "help.tsx": `${PAGE}\n${CATCH}` });
    expect(out).toContain('import { Page as About, Loading as AboutLoading } from "../app/about.tsx";');
    expect(out).toContain('import { Page as Help, Catch as HelpCatch } from "../app/help.tsx";');
    expect(out).not.toContain("import(");
  });

  it("a nested Layout and Catch load with their page", async () => {
    const out = await generate({ "index.tsx": PAGE, "blog/index.tsx": `${PAGE}\n${LAYOUT}\n${CATCH}`, "blog/post.tsx": PAGE });
    expect(out).toContain('import { Page as Blog, Layout as BlogLayout, Catch as BlogCatch } from "../app/blog/index.tsx";');
  });

  it("will render a function default as a leaf wrapper", async () => {
    const out = await generate({ "index.tsx": PAGE, "admin.tsx": `${PAGE}\n${ENTER}` });
    expect(out).toContain('const AdminScope = load(() => import("../app/admin.tsx"), "app/admin.tsx", "default");');
    expect(out).toContain('<Route to="admin" as={AdminScoped}>');
    expect(out).not.toContain('AdminEnterHook');
  });

  it("will render a function default around a section", async () => {
    const out = await generate({ "admin/index.tsx": `${PAGE}\n${LAYOUT}\n${ENTER}`, "admin/item.tsx": PAGE });
    expect(out).toContain('const AdminScoped = props => <AdminScope>{<AdminLayout>{props.children}</AdminLayout>}</AdminScope>;');
    expect(out).toMatch(/<Route to="admin" as={AdminScoped}>/);
  });

  it("will place a folder's missing route last", async () => {
    const out = await generate({
      "index.tsx": PAGE,
      "post.tsx": `${PAGE}; export const Params = { slug: "" };`,
      "docs/index.tsx": `${PAGE}\n${CATCH}`,
    });

    expect(out).toMatch(/<Route to="docs" as={Through} Catch={DocsCatch}>\s*<Route as={Docs} \/>\s*<Route none as={missing} \/>\s*<\/Route>/);
  });

  it("a module with a default loads on first entry", async () => {
    const out = await generate({ "index.tsx": PAGE, "account.tsx": `${PAGE}\n${SCOPE}` });
    expect(out).toContain('const AccountScope = model(() => import("../app/account.tsx"), "app/account.tsx");');
    expect(out).toContain('const Account = load(() => import("../app/account.tsx"), "app/account.tsx", "Page");');
  });

  it("the root's default stays a static import", async () => {
    const out = await generate({ "index.tsx": `${PAGE}\n${ENTER}` });
    expect(out).toContain('import RootScope, { Page as Root } from "../app/index.tsx";');
  });

  it("a default class enters the route's content", async () => {
    const out = await generate({ "index.tsx": PAGE, "account/index.tsx": `${PAGE}\n${SCOPE}`, "account/item.tsx": PAGE });
    expect(out).toContain('<Route to="account" enter={watching(() => AccountScope(), "app/account/index.tsx", false)}>');
    expect(out).toContain('<Route as={Account} />');
  });

  it("a default class wraps the Layout", async () => {
    const out = await generate({ "index.tsx": PAGE, "account/index.tsx": `${PAGE}\n${LAYOUT}\n${SCOPE}` });
    expect(out).toContain('<Route to="account" as={AccountLayout} enter={watching(() => AccountScope(), "app/account/index.tsx", false)}>');
  });

  it("will enter nested default classes without wrapper components", async () => {
    const out = await generate({
      "index.tsx": `${PAGE}\n${LAYOUT}\n${SCOPE}`,
      "account/index.tsx": `${PAGE}\n${LAYOUT}\n${SCOPE}`,
      "account/settings/index.tsx": `${PAGE}\n${LAYOUT}\n${SCOPE}`,
      "void/index.tsx": `${LAYOUT}\n${SCOPE}`,
    });
    expect(out).toContain('enter={watching(() => RootScope, "app/index.tsx", false)}');
    expect(out).toContain('enter={watching(() => AccountScope(), "app/account/index.tsx", false)}');
    expect(out).toContain('enter={watching(() => AccountSettingsScope(), "app/account/settings/index.tsx", false)}');
    expect(out).not.toContain('AccountScoped');
  });

  it("a default class makes a lone page a scope", async () => {
    const out = await generate({ "index.tsx": PAGE, "settings.tsx": `${PAGE}\nclass Panel extends Model {}\nexport { Panel as default }` });
    expect(out).toContain('<Route to="settings" enter={watching(() => SettingsScope(), "app/settings.tsx", false)}>');
    expect(out).toContain('<Route as={Settings} />');
  });

  it("will read a class exported as the default by name as a scope, not an entry hook", async () => {
    const out = await generate({ "index.tsx": PAGE, "settings.tsx": `${PAGE}\nexport class Panel extends Model {}\nexport default Panel;` });
    expect(out).toContain('<Route to="settings" enter={watching(() => SettingsScope(), "app/settings.tsx", false)}>');
    expect(out).toContain('<Route as={Settings} />');
    expect(out).not.toContain("SettingsEnter");
  });

  it("will read a function exported as the default by name as a wrapper", async () => {
    const out = await generate({ "index.tsx": PAGE, "admin.tsx": `${PAGE}\nconst gate = () => "/login";\nexport default gate` });
    expect(out).toContain('<Route to="admin" as={AdminScoped}>');
  });

  it.each([
    ["(about).tsx", "app/(about).tsx: a plain name is a route now - rename it about.tsx"],
    ["(shop)/index.tsx", "app/(shop): a plain name is a route now - rename it shop/"],
    ["blog/[slug].tsx", 'app/blog/[slug].tsx: [slug] is gone - declare the param in a module named for the folder, beside it: export const Params = { slug: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.'],
    ["room/[id]/index.tsx", 'app/room/[id]: [id] is gone - move its routes up a level and declare the param on the index there'],
    ["docs/[...].tsx", "app/docs/[...].tsx: [...] is gone - declare a rest param on the folder's index, the root's too: export const Params = { path: [] as string[] }. Its Page gets every path no route below takes."],
    ["docs/[...path].tsx", "app/docs/[...path].tsx: [...path] is gone - declare a rest param on the folder's index, the root's too: export const Params = { path: [] as string[] }. Its Page gets every path no route below takes."],
    ["(index).tsx", "app/(index).tsx: it is the folder's own page - rename it index.tsx"],
    ["(a)(b).tsx", "app/(a)(b).tsx: parens and brackets are gone - give it a plain name."],
    ["().tsx", "app/().tsx: parens and brackets are gone - give it a plain name."],
    [":id.tsx", "app/:id.tsx: a name starting with : or * reads as a param - declare a Params export instead."],
  ])("will throw for %s, naming what it became", async (file, message) => {
    await expect(generate({ "index.tsx": PAGE, [file]: PAGE })).rejects.toThrow(message);
  });

  it("will throw one block naming the old names in app/ and api/, and the plain files that route once they're gone", async () => {
    const files = { "index.tsx": PAGE, "(about).tsx": PAGE, "blog/Card.tsx": "export default () => null;", "format.ts": "export const x = 1;", "_Logo.tsx": PAGE, "notes.md": "", "(notes).md": "", ":x.tsx": PAGE };
    const error = await generate(files).catch(error => error.message);

    expect(error).toBe([
      "Plain file names route now, and these old names remain - rename each:",
      "  app/(about).tsx: a plain name is a route now - rename it about.tsx",
      "Once they're renamed, these plain files route too - prefix _ to keep one private:",
      "  app/blog/Card.tsx → /blog/Card",
      "app/:x.tsx: a name starting with : or * reads as a param - declare a Params export instead.",
    ].join("\n"));

    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);

    for (const [path, source] of Object.entries({ "app/index.tsx": PAGE, "app/blog/Card.tsx": PAGE, "api/photo/[id].ts": "" })) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), source);
    }

    await expect(generateRoutes(join(root, "app"), join(root, "out"), scanExports)).rejects.toThrow("  api/photo/[id].ts: [id] is gone");
    delete (files as Record<string, string>)[":x.tsx"];

    const { "(about).tsx": _, ...renamed } = files;
    const out = await generate({ ...renamed, "about.tsx": PAGE });

    expect(out).toContain('<Route to="Card" as={BlogCardScoped}>');
    expect(out).toContain('<Route to="about" as={About} />');
  });

  it("will throw for a page beside a folder whose index serves the same path", async () => {
    await expect(generate({ "index.tsx": PAGE, "blog.tsx": PAGE, "blog/index.tsx": PAGE })).rejects.toThrow(/app\/blog\.tsx and .*app\/blog\/index\.tsx both serve \/blog - keep one\./);
    expect(await generate({ "index.tsx": PAGE, "blog.tsx": PAGE, "blog/post.tsx": PAGE })).toContain('<Route to="blog" as={Blog} />');
    expect(await generate({ "index.tsx": PAGE, "blog.tsx": PAGE, "blog/index.tsx": "export const x = 1;" })).toContain('<Route to="blog" as={Blog} />');
  });

  it("will throw for Params without a route role, and warn for a module that may route through export *", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(generate({ "index.tsx": PAGE, "post.tsx": 'export const Params = { slug: "" };' })).rejects.toThrow("app/post.tsx: exports Params without a route role - export Page or a default, or name it _post.tsx.");
    expect(await generate({ "index.tsx": PAGE, "post.tsx": "export * from './_post';", "_post.tsx": PAGE })).not.toContain("post");
    expect(warn).toHaveBeenCalledWith("app/post.tsx: export * hides what it re-exports, so it isn't routed - list Page, Layout, Loading, Catch or default by name to route it.");
    warn.mockRestore();
  });

  it("will route a leaf's Params below its name, one route per path a default leaves out", async () => {
    const out = await generate({ "index.tsx": PAGE, "blog.tsx": `${PAGE}; export const Params = { slug: "" };`, "list.tsx": `${PAGE}; export const Params = { page: 1 };` });

    expect(out).toContain('import { level as BlogParams } from "/.expressive/params/app/blog.tsx";');
    expect(out).toContain('<Route to="blog/:slug" as={Blog} enter={watching(() => {}, "app/blog.tsx", false, { level: BlogParams, names: ["slug"] })} />');
    expect(out).toContain('<Route to="list" as={List} enter={watching(() => {}, "app/list.tsx", false, { level: ListParams, names: ["page"] })} />');
    expect(out).toContain('<Route to="list/:page" as={List}');
    expect(out).toContain("const watching = (enter, source, leaf, params) => Object.assign(enter, { source, leaf, current: enter, params });");
  });

  it("will move a folder below its index's Params, serving only the index page at a bare path", async () => {
    const out = await generate({
      "room/index.tsx": `${PAGE}; export const Params = { id: "new" }; export default class Room extends Model {}`,
      "room/notes.tsx": PAGE,
      "org/index.tsx": `${PAGE}; export const Params = { id: "" }; export default (props) => props.children;`,
      "org/team/index.tsx": `${PAGE}; export const Params = { id: "" }; export const Catch = () => null;`,
      "hub/index.tsx": `export const Layout = props => props.children; export const Params = { tab: "home" };`,
      "hub/feed.tsx": PAGE,
      "lazy/index.tsx": `${PAGE}; export const Params = { id: "" }; export { Room as default } from "./room";`,
    });

    expect(out).toMatch(/<Route to="room" as={Through} enter={watching\(\(\) => RoomScope\(\), "app\/room\/index.tsx", false, { level: RoomParams, names: \["id"\] }\)}>\s*<Route as={Room} \/>\s*<\/Route>/);
    expect(out).toMatch(/<Route to="room\/:id" [^\n]*>\s*<Route as={Room} \/>\s*<Route to="notes" as={RoomNotes} \/>\s*<\/Route>/);
    expect(out).toContain('<Route to="org/:id" as={OrgScoped} enter={watching(() => {}, "app/org/index.tsx", false, { level: OrgParams, names: ["id"] })}>');
    expect(out).toContain('{ level: OrgTeamParams, names: ["id~1"] }');
    expect(out).toContain('<Route to="team/:id~1"');
    expect(out).not.toContain('<Route to="hub" ');
    expect(out).toContain('<Route to="hub/:tab" as={HubLayout}');
    expect(out).toContain('const LazyEnterHook = watching(() => import("../app/lazy/index.tsx").then(m => hook(m.default, "app/lazy/index.tsx")), "app/lazy/index.tsx", false, { level: LazyParams, names: ["id"] });');
  });

  it("will nest a page with Params under the folder of its name, after the static routes beside it, which its param never takes", async () => {
    const out = await generate({
      "index.tsx": PAGE,
      "convoy/index.tsx": `${PAGE}; export const Layout = props => props.children;`,
      "convoy.tsx": `${PAGE}; export const Params = { id: "" };`,
      "convoy/maker/index.tsx": `${PAGE}; export const Params = { id: "" };`,
      "convoy/New.tsx": PAGE,
      "convoy/assets/logo.ts": "export const logo = '';",
      "convoy/vault/index.tsx": "export const Catch = () => null;",
      "convoy/deep/inner.tsx": PAGE,
      "feed.tsx": `${PAGE}; export const Params = { page: 1 };`,
      "feed/archive.tsx": PAGE,
      "files.tsx": `${PAGE}; export const Params = { path: [] as string[] };`,
      "files/a.tsx": PAGE,
    });

    expect(out).toMatch(/<Route to="convoy" as={ConvoyLayout}>\s*<Route as={Convoy} \/>[^]*<Route to=":id" as={Convoy_} enter={watching\(\(\) => {}, "app\/convoy.tsx", false, { level: ConvoyParams, names: \["id"\], taken: \[[^\]]*\] }\)} \/>\s*<\/Route>/);
    expect(JSON.parse(/names: \["id"\], taken: (\[[^\]]*\])/.exec(out)![1]).sort()).toEqual(["deep", "maker", "new", "vault"]);
    expect(out).toMatch(/<Route to="feed">\s*<Route to="archive" as={FeedArchive} \/>\s*<Route as={Feed} enter={[^\n]*taken: \["archive"\] }\)} \/>\s*<Route to=":page" as={Feed} /);
    expect(out).toMatch(/<Route to="files">\s*<Route to="a" as={FilesA} \/>\s*<Route to="\*" as={Files} enter={watching\(\(\) => {}, "app\/files.tsx", false, { level: FilesParams, names: \["path"\] }\)} \/>/);
  });

  it("will route a rest param on an index after the routes below it, with no 404 of its own", async () => {
    const out = await generate({
      "index.tsx": `${PAGE}; export const Params = { path: [] as string[] }; export default class App extends Model {}`,
      "about.tsx": PAGE,
      "docs/index.tsx": `${PAGE}; export const Params = { rest: [] as string[] }; export { Docs as default } from "../_docs";`,
      "docs/intro.tsx": PAGE,
    });

    expect(out).toMatch(/<Route to="docs" as={DocsScoped} enter={DocsEnterHook}>\s*<Route to="intro" as={DocsIntro} \/>\s*<Route to="\*" as={Docs} enter={watching\(\(\) => {}, "app\/docs\/index.tsx", false, { level: DocsParams, names: \["rest"\] }\)} \/>\s*<\/Route>/);
    expect(out).toContain('const DocsEnterHook = watching(() => import("../app/docs/index.tsx").then(m => hook(m.default, "app/docs/index.tsx")), "app/docs/index.tsx", false);');
    expect(out).toMatch(/<Route to="\*" as={Root} enter={watching\(\(\) => {}, "app\/index.tsx", false, { level: RootParams, names: \["path"\] }\)} \/>\s*<\/Route>\s*<\/Router>/);
    expect(out).not.toContain("<Route none");
  });

  it("will list a defaulted bare path as a static page, and list paths() below a param", async () => {
    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);
    const appDir = join(root, "app");
    const files = {
      "index.tsx": PAGE,
      "room/index.tsx": `${PAGE}; export const Params = { id: "new" }; export const paths = () => [];`,
      "room/notes.tsx": PAGE,
      "issue.tsx": `${PAGE}; export const Params = { n: 0 }; export const paths = () => [];`,
      "docs.tsx": `${PAGE}; export const Params = { path: [] as string[] };`,
    };

    for (const [path, source] of Object.entries(files)) {
      mkdirSync(dirname(join(appDir, path)), { recursive: true });
      writeFileSync(join(appDir, path), source);
    }

    const { paths, sources } = await staticPaths(appDir, scanExports);

    expect(paths.sort()).toEqual(["/", "/room"]);
    expect(sources.map(file => relative(appDir, file)).sort()).toEqual(["issue.tsx", "room/index.tsx"]);
    expect((await pagePatterns(appDir, scanExports)).sort()).toEqual(["/", "/docs", "/docs/*", "/issue/:#n", "/room", "/room/:id", "/room/:id/notes"]);
  });

  it("will list a rest index's pattern and paths(), a nested page's paths below its folder, and a folder Catch's claim", async () => {
    const root = mkdtempSync(join(tmpdir(), "routes-"));
    dirs.push(root);
    const appDir = join(root, "app");
    const files = {
      "index.tsx": `${PAGE}; export const Params = { path: [] as string[] }; export const paths = () => [];`,
      "about.tsx": `${PAGE}; export const Catch = () => null;`,
      "box/index.tsx": `${PAGE}; export const Params = { id: "" }; export const Catch = () => null;`,
      "box/lid/index.tsx": `${PAGE}; export const Catch = () => null;`,
      "convoy/index.tsx": `${PAGE}; export const Catch = () => null;`,
      "convoy.tsx": `${PAGE}; export const Params = { id: "" };`,
      "docs/index.tsx": `${PAGE}; export const Params = { path: [] as string[] }; export const Catch = () => null;`,
      "feed.tsx": `${PAGE}; export const Params = { page: 1 };`,
      "feed/archive.tsx": PAGE,
    };

    for (const [path, source] of Object.entries(files)) {
      mkdirSync(dirname(join(appDir, path)), { recursive: true });
      writeFileSync(join(appDir, path), source);
    }

    const { paths, sources } = await staticPaths(appDir, scanExports);

    expect(paths.sort()).toEqual(["/", "/about", "/convoy", "/docs", "/feed", "/feed/archive"]);
    expect(sources.map(file => relative(appDir, file))).toEqual(["index.tsx"]);
    expect((await pagePatterns(appDir, scanExports)).sort()).toEqual(["!/convoy/*", "/", "/*", "/about", "/box/:id", "/box/:id/lid", "/convoy", "/convoy/:id", "/docs", "/docs/*", "/feed", "/feed/:#page", "/feed/archive"]);
  });

  it.each([
    ["named at the root", { "index.tsx": `${PAGE}; export const Params = { id: "" };` }, "the root can't declare named Params - it has no segment of its own. Declare them on a folder's index or a page, or a rest param here: { path: [] as string[] }."],
    ["as a rest beside other keys in an index", { "docs/index.tsx": `${PAGE}; export const Params = { id: "", path: [] as string[] };` }, "a rest param in an index stands alone - it takes what the routes below leave."],
    ["as a rest in an index without Page", { "docs/index.tsx": `export const Layout = () => null; export const Params = { path: [] as string[] };` }, "app/docs/index.tsx: a rest param on an index is what its Page gets - export Page."],
    ["on a page beside a folder whose index declares Params", { "blog.tsx": `${PAGE}; export const Params = { slug: "" };`, "blog/index.tsx": `${PAGE}; export const Params = { id: "" };` }, "which declares Params too - /blog/… would be either. Declare them in one place."],
    ["on a page beside a folder of its name in another case", { "Convoy.tsx": `${PAGE}; export const Params = { id: "" };`, "convoy/index.tsx": PAGE }, "app/Convoy.tsx and the folder convoy/ differ only in case - URLs match in any case, so name them alike."],
    ["defaulted on a page beside its folder's index page", { "blog.tsx": `${PAGE}; export const Params = { page: 1 };`, "blog/index.tsx": PAGE }, "both serve /blog - keep one."],
    ["as a spread", { "blog.tsx": `${PAGE}; const base = {}; export const Params = { ...base };`}, "Params can't spread"],
  ])("will throw for Params %s", async (_, files, message) => {
    await expect(generate(files)).rejects.toThrow(message);
  });

  it("will route a plain name exporting a route role, leaving support modules, _ names, tests and declarations out", async () => {
    const out = await generate({
      "index.tsx": PAGE,
      "Logo.tsx": PAGE,
      "format.ts": "export const format = () => '';",
      "blog/index.tsx": PAGE,
      "blog/_Card.tsx": PAGE,
      "_ui/Button.tsx": PAGE,
      "blog/index.test.tsx": PAGE,
      "blog/post.spec.tsx": PAGE,
      "blog/post.d.ts": "export declare const Page: () => null;",
    });
    expect(out).toContain('<Route to="Logo" as={Logo} />');
    expect(out).toContain('<Route to="blog" as={Blog} />');
    expect(out).not.toMatch(/format|Card|Button|ui|test|spec|post/);
  });

  it("childless page folder collapses to a self-closing leaf", async () => {
    const out = await generate({ "index.tsx": PAGE, "blog/index.tsx": PAGE });
    expect(out).toContain('<Route to="blog" as={Blog} />');
    expect(out).not.toContain('<Route to="blog">');
  });

  it("folder with index + child nests the index as a bare child", async () => {
    const out = await generate({ "blog/index.tsx": PAGE, "blog/post.tsx": PAGE });
    expect(out).toMatch(/<Route to="blog">\s*<Route as={Blog} \/>/);
  });

  it("emits Route directly - no per-node subclasses", async () => {
    const out = await generate({ "index.tsx": `${PAGE}\n${LAYOUT}`, "blog/index.tsx": PAGE, "blog/post.tsx": PAGE });
    expect(out).not.toContain("extends Route");
    expect(out).not.toMatch(/class \w+Route/);
  });

  it("scans exports through TypeScript and JSX", async () => {
    const out = await generate({
      "index.tsx": `import { Route, Router } from "@expressive/dev";
        type Props = { n: number };
        export class Page extends Route { render() { return <h1>{this.match?.x satisfies string | undefined}</h1>; } }
        export const Layout = (p: Props) => <div>{p.n}</div>;
        export default async function (props: Props): Promise<void> {}`,
    });
    expect(out).toContain("import RootScope, { Page as Root, Layout as RootLayout }");
  });

  it("will ignore files that are not modules", async () => {
    expect(await generate({ "index.tsx": PAGE, "notes.md": "# notes" })).not.toContain("notes");
  });

  it("will suffix an alias another route already took", async () => {
    const out = await generate({ "index.tsx": PAGE, "a/index.tsx": `${PAGE}\n${LAYOUT}`, "a/layout/index.tsx": PAGE });
    expect(out).toContain('const ALayout = load(() => import("../app/a/index.tsx"), "app/a/index.tsx", "Layout");');
    expect(out).toContain('const ALayout_ = load(() => import("../app/a/layout/index.tsx"), "app/a/layout/index.tsx", "Page");');
  });

  it("will import a lone default and provide it around the children", async () => {
    const out = await generate({ "index.tsx": SCOPE, "a/index.tsx": PAGE });
    expect(out).toContain('import RootScope from "../app/index.tsx";');
    expect(out).toContain('enter={watching(() => RootScope, "app/index.tsx", false)}');
    expect(out).not.toContain("const hook =");
  });

  it("will leave a default it cannot see declared to tell itself apart at runtime", async () => {
    const IMPORTED = `import { Auth } from "../lib/auth";\nexport default Auth;`;
    const out = await generate({ "index.tsx": `${PAGE}\n${IMPORTED}`, "x.tsx": `${PAGE}\nexport { default } from "../lib/auth";` });

    expect(out).toContain('import { Model } from "@expressive/mvc";');
    expect(out).toContain('const RootEnterHook = watching(() => hook(RootScope, "app/index.tsx"), "app/index.tsx", false);');
    expect(out).toContain('const XEnterHook = watching(() => import("../app/x.tsx").then(m => hook(m.default, "app/x.tsx")), "app/x.tsx", false);');
    expect(out).toMatch(/<Route as={RootScoped} enter={RootEnterHook} Catch={DefaultCatch}>/);
    expect(out).toMatch(/<Route to="x" as={XScoped} enter={XEnterHook}>\s*<Route as={X} \/>/);
  });

  it("will route a leaf default as its page", async () => {
    expect(await generate({ "index.tsx": PAGE, "go/index.tsx": ENTER })).toContain('to="go"');
  });

  it("will skip a leaf helper and an empty Layout folder", async () => {
    const out = await generate({ "index.tsx": PAGE, "helper.tsx": "export const x = 1;", "empty/index.tsx": LAYOUT });
    expect(out).not.toContain('to="helper"');
    expect(out).not.toContain('to="empty"');
  });

  it("will warn when a leaf Model default has no Page", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await generate({ "index.tsx": PAGE, "empty.tsx": `export default class Empty extends Model {}` });
    expect(out).toContain('to="empty"');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("empty.tsx: a Model default without Page renders nothing."));
    warn.mockRestore();
  });

  it("will warn when an index default never places what it would hide", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const DROPS = "export default function Frame() { return <main />; }";
    const DROPPING = `import { Component } from "@expressive/mvc"; export default class Frame extends Component { render() { return <main />; } }`;
    await generate({
      "index.tsx": `${DROPS}\n${PAGE}`,
      "a/index.tsx": `${DROPPING}\n${LAYOUT}`,
      "b/index.tsx": DROPS,
      "b/c.tsx": PAGE,
      "d/index.tsx": DROPS,
      "e/index.tsx": `${ENTER}\n${PAGE}`,
      "f/index.tsx": `${SCOPE}\n${PAGE}`,
      "g/index.tsx": `import Frame from "../frame";\nexport default Frame;\n${PAGE}`,
      "h.tsx": DROPS,
      "i/index.tsx": DROPS,
      "i/helper/index.tsx": "export const x = 1;",
      "j/index.tsx": `import { Component } from "@expressive/mvc"; export default class Frame extends Component { render() { return <main>{this.props.children}</main>; } }\n${PAGE}`,
    });
    const warned = warn.mock.calls.map(([message]) => String(message).replace(/^.*\/app\//, "app/"));
    expect(warned.sort()).toEqual([
      "app/b/index.tsx: the default never places its children - its Layout, Page and the routes below never show.",
      "app/index.tsx: the default never places its children - its Layout, Page and the routes below never show.",
    ]);
    warn.mockRestore();
  });

  it("will mount the root's Router export in place of dev's", async () => {
    const out = await generate({ "index.tsx": `${PAGE}\nexport class Router {}`, "a.tsx": PAGE, "_/index.tsx": `${PAGE}\nexport class Router {}` });
    expect(out).toContain('import { NotFound, Route } from "@expressive/dev";');
    expect(out).toContain('import { Page as Root, Router } from "../app/index.tsx";');
    expect(out).not.toContain("app/_/");
    expect(out).toContain("<Router {...props}>");
  });

  it("will label a route by its module's label", async () => {
    const out = await generate({
      "index.tsx": `${PAGE}\nexport const label = "Home";`,
      "me/index.tsx": `${PAGE}\nexport const label = 'Me';`,
      "me/edit.tsx": PAGE,
      "new.tsx": `${PAGE}\nexport const label = "New \\"one\\"";`,
      "you/index.tsx": `${PAGE}\nconst named = "You"; export { named as label };`,
    });
    expect(out).toContain('<Route label={"Home"} Catch={DefaultCatch}>');
    expect(out).toContain('<Route to="me" label={"Me"}>');
    expect(out).toContain('<Route to="new" label={"New \\"one\\""} as={New} />');
    expect(out).toContain('<Route to="edit" as={MeEdit} />');
    expect(out).toContain('<Route to="you" label={"You"} as={You} />');
  });

  it("will throw if a label is not a string literal", async () => {
    for (const label of [
      "export const label = name;",
      "export const { label } = names;",
      "let label = 'A'; label = 'B'; export { label };",
      "// export const label = 'Old';\nexport const label = name;",
    ])
      await expect(generate({ "index.tsx": `${PAGE}\n${label}` }))
        .rejects.toThrow(/not a string literal/);
  });

  it("module always exports a default App component, host-neutral", async () => {
    const out = await generate({ "index.tsx": PAGE });
    expect(out).toContain("const App = (props) => (");
    expect(out).toContain("export default App;");
    expect(out).not.toContain("@expressive/router");
    expect(out).not.toContain("@expressive/react");
    expect(out).not.toContain("@expressive/dom");
  });
});

// Mirrors the generator's emit: every node is a `Route` element directly, mounted on @expressive/dom.
describe("app/ routing (runtime)", () => {
  browserRouter();

  const RootLayout = (props: { children?: any }) => <div data-root>{props.children}</div>;
  const Home = () => <h1>home</h1>;
  const BlogIndex = () => <p>blog-index</p>;
  const BlogPost = () => {
    const { match } = Route.get();
    return <article>post:{match!.slug}</article>;
  };
  const NotFound = () => <p>not-found</p>;

  const Tree = () => (
    <Route as={RootLayout}>
      <Route as={Home} />
      <Route to="blog">
        <Route as={BlogIndex} />
        <Route to=":slug" as={BlogPost} />
      </Route>
      <Route none as={NotFound} />
    </Route>
  );

  const rootText = async () => (await mount(Tree)).querySelector("[data-root]")?.textContent;

  it("/ → RootLayout > Home", async () => {
    location("/");
    expect(await rootText()).toBe("home");
  });

  it("/blog → RootLayout > BlogIndex", async () => {
    location("/blog");
    expect(await rootText()).toBe("blog-index");
  });

  it("/blog/:slug → nested scope resolves", async () => {
    location("/blog/hello");
    expect(await rootText()).toBe("post:hello");
  });

  it("/nope → NotFound", async () => {
    location("/nope");
    expect(await rootText()).toBe("not-found");
  });

  describe("a folder's NotFound", () => {
    const Through = (props: { children?: any }) => props.children;
    const Missing = () => <p>docs-missing</p>;
    const DocsLayout = (props: { children?: any }) => <section>docs:{props.children}</section>;
    const Slug = () => <p>slug:{Route.get().match!.slug}</p>;
    const Rest = () => <p>rest:{Route.get().match!["*"]}</p>;
    const text = async (Tree: () => any) => (await mount(Tree)).querySelector("[data-root]")?.textContent;

    it("will show under a pass-through folder beside a param page", async () => {
      const Tree = () => (
        <Route as={RootLayout}>
          <Route to="docs" as={Through}>
            <Route as={BlogIndex} />
            <Route none as={Missing} fallback={null} />
          </Route>
          <Route to=":slug" as={Slug} />
          <Route none as={NotFound} fallback={null} />
        </Route>
      );

      location("/docs/missing");
      expect(await text(Tree)).toBe("docs-missing");
      document.body.replaceChildren();
      location("/hello");
      expect(await text(Tree)).toBe("slug:hello");
    });

    it("will show under a Layout beside a sibling page", async () => {
      const Tree = () => (
        <Route as={RootLayout}>
          <Route to="about" as={Home} />
          <Route to="docs" as={DocsLayout}>
            <Route as={BlogIndex} />
            <Route none as={Missing} fallback={null} />
          </Route>
          <Route none as={NotFound} fallback={null} />
        </Route>
      );

      location("/docs/missing");
      expect(await text(Tree)).toBe("docs:docs-missing");
    });

    it("will leave a folder's paths to its [...] page, and the rest to a [...] beside it", async () => {
      const Tree = () => (
        <Route as={RootLayout}>
          <Route to="docs" as={Through}>
            <Route as={BlogIndex} />
            <Route to="*" as={Rest} />
          </Route>
          <Route to="help" as={Through}>
            <Route as={BlogIndex} />
            <Route none as={Missing} fallback={null} />
          </Route>
          <Route to="*" as={Rest} />
        </Route>
      );

      location("/docs/a/b");
      expect(await text(Tree)).toBe("rest:a/b");
      document.body.replaceChildren();
      location("/help/x");
      expect(await text(Tree)).toBe("docs-missing");
      document.body.replaceChildren();
      location("/else");
      expect(await text(Tree)).toBe("rest:else");
    });
  });

  it("will render the index alone at /, a [...] page beside it below, and a static page over both", async () => {
    const Rest = () => <p>rest:{Route.get().match!["*"]}</p>;
    const Tree = () => (
      <Route as={RootLayout}>
        <Route as={Home} />
        <Route to="about" as={BlogIndex} />
        <Route to="*" as={Rest} />
      </Route>
    );

    for (const [path, text] of [["/", "home"], ["/x", "rest:x"], ["/about", "blog-index"]]) {
      document.body.replaceChildren();
      location(path);
      expect((await mount(Tree)).querySelector("[data-root]")?.textContent).toBe(text);
    }
  });

  it("will leave a [...] page without rendering it against the next page's path", async () => {
    const Claim = () => (
      <Route>
        <Route to="claim" as={() => <Link to="/report">report</Link>} />
        <Route none as={() => { throw new Redirect("/claim"); }} />
      </Route>
    );
    const Report = () => Promise.resolve(() => <h1>report</h1>);
    const Tree = () => (
      <Route fallback={null}>
        <Route to="report" as={Report} fallback={null} />
        <Route to="*" as={Claim} fallback={null} />
      </Route>
    );

    location("/claim");
    const root = await mount(Tree);

    root.querySelector("a")!.click();
    await settle();
    await settle();

    expect(window.location.pathname).toBe("/report");
    expect(root.textContent).toBe("report");
  });

  it("will hold a folder's page under a Layout reading the path while the next page loads", async () => {
    let load!: (page: () => any) => void;
    const Post = () => new Promise<() => any>(resolve => (load = resolve));
    const Shell = (props: { children?: any }) => <section data-path={Route.get().router.path}>{props.children}<Link to="/blog/x">x</Link></section>;
    const Tree = () => (
      <Route fallback={null}>
        <Route to="blog" as={Shell} fallback={null}>
          <Route as={BlogIndex} fallback={null} />
          <Route to=":slug" as={Post} fallback={null} />
        </Route>
      </Route>
    );

    location("/blog");
    const root = await mount(Tree);

    root.querySelector("a")!.click();
    await settle();
    await settle();

    expect(root.textContent).toBe("blog-indexx");

    load(() => <p>post</p>);
    await vi.waitFor(() => expect(root.textContent).toBe("postx"));
  });

  it("will let a static page shadow a param folder beside it, as the tree passes it through", async () => {
    const Through = (props: { children?: any }) => props.children;
    const Room = () => <p>room:{Route.get().match!.id}</p>;
    const Rooms = () => (
      <Route as={RootLayout}>
        <Route to="room">
          <Route to="new" as={() => <p>new</p>} />
          <Route to=":id" as={Through}>
            <Route as={Room} />
            <Route to="notes" as={() => <p>notes</p>} />
          </Route>
        </Route>
      </Route>
    );

    location("/room/new");
    expect((await mount(Rooms)).querySelector("[data-root]")?.textContent).toBe("new");
  });
});

describe("app/ routing (scope)", () => {
  browserRouter();

  it("provides a default Model to the layout and pages while the route is matched", async () => {
    const lives: string[] = [];

    class Session extends Model {
      user = "ada";
      protected new() {
        lives.push("new");
        return () => lives.push("gone");
      }
    }

    const Shell = (props: { children?: any }) => <div data-shell>{Session.get().user}:{props.children}</div>;
    const Scoped = (props: { children?: any }) => <Component for={Session}><Shell {...props} /></Component>;
    const Account = () => <span>{Session.get().user}</span>;
    const Home = () => <span>home</span>;

    const Tree = () => (
      <Route>
        <Route as={Home} />
        <Route to="account" as={Scoped}>
          <Route as={Account} />
        </Route>
      </Route>
    );

    location("/account");
    const root = await mount(Tree);

    expect(root.querySelector("[data-shell]")?.textContent).toBe("ada:ada");
    expect(lives).toEqual(["new"]);

    window.history.pushState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await settle();

    expect(root.textContent).toBe("home");
    expect(lives).toEqual(["new", "gone"]);
  });

  it("provides a default class loaded on demand", async () => {
    class Session extends Model {
      user = "ada";
    }

    const Scope = () => Promise.resolve({ default: Session }).then(m => (props: { children?: any }) => <Component for={m.default}>{props.children}</Component>);
    const Account = () => <span>{Session.get().user}</span>;

    const Tree = () => (
      <Route>
        <Route to="account" as={Scope} fallback={null}>
          <Route as={Account} fallback={null} />
        </Route>
      </Route>
    );

    location("/account");
    const root = await mount(Tree);
    await settle();
    expect(root.textContent).toBe("ada");
  });

  it("renders a Component default as the layout", async () => {
    class Frame extends Component {
      render(props: { children?: any }) {
        return <section data-frame>{props.children}</section>;
      }
    }

    const Tree = () => (
      <Route>
        <Route to="x" as={Frame}>
          <Route as={() => <span>inside</span>} />
        </Route>
      </Route>
    );

    location("/x");
    const root = await mount(Tree);
    expect(root.querySelector("[data-frame]")?.textContent).toBe("inside");
  });
});

describe("app/ routing (generated)", () => {
  browserRouter();

  const dirs: string[] = [];
  const PRAGMA = "/** @jsxImportSource @expressive/dev */\n";
  const BUILD = join(import.meta.dirname, "../../build");

  beforeAll(() => mkdirSync(BUILD, { recursive: true }));
  afterAll(() => rmSync(BUILD, { recursive: true, force: true }));

  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  async function app(files: Record<string, string>, path: string, before?: (module: any) => unknown) {
    const root = mkdtempSync(join(BUILD, "routes-"));
    const appDir = join(root, "app");
    const out = join(root, "out", "routes.tsx");

    dirs.push(root);

    for (const [file, src] of Object.entries(files)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), PRAGMA + src);
    }

    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, PRAGMA + await generateRoutes(appDir, dirname(out), scanExports));

    location(path);

    const module = await import(/* @vite-ignore */ out);

    await before?.(module);

    return mount(module.default);
  }

  const shows = (read: () => unknown, expected: string) => vi.waitFor(() => expect(read()).toBe(expected));

  describe("preload", () => {
    const FILES = {
      "app/index.tsx": `export const Loading = () => <p>loading</p>;`,
      "app/about.tsx": `export const Page = () => <h1>about</h1>;`,
    };

    async function watch(before?: (module: any) => unknown) {
      const seen: string[] = [];
      const observer = new MutationObserver(() => seen.push(document.body.textContent ?? ""));
      let module: any;

      observer.observe(document.body, { childList: true, subtree: true, characterData: true });

      const view = await app(FILES, "/about", loaded => before?.(module = loaded));

      await shows(() => view.querySelector("h1")?.textContent, "about");
      observer.disconnect();

      return { module, loading: seen.some(text => text.includes("loading")) };
    }

    it("will record the lazy files a render used", async () => {
      const { module, loading } = await watch(() => {});

      expect([...module.used]).toEqual(["app/about.tsx"]);
      expect(loading).toBe(true);
    });

    it("will record a class page it enters", async () => {
      let module: any;
      const view = await app({
        "app/index.tsx": `export const Catch = ({ error }) => <p>{error.message}</p>;`,
        "app/docs.tsx": `import { Component } from "@expressive/mvc"; export default class Docs extends Component { render() { return <h1>docs</h1>; } }`,
      }, "/docs", loaded => (module = loaded));

      await shows(() => view.querySelector("h1")?.textContent, "docs");
      expect(module.used.has("app/docs.tsx")).toBe(true);
    });

    it("will hand a load that fails or resolves no component to Catch", async () => {
      const view = await app({
        "app/index.tsx": `export const Catch = ({ error }) => <p>{error.message}</p>;`,
        "app/broken.tsx": `throw new Error("boom"); export const Page = () => <h1>never</h1>;`,
        "app/empty.tsx": `export let Page;`,
      }, "/broken");

      await shows(() => view.querySelector("p")?.textContent, "boom");

      location("/empty");
      await shows(() => view.querySelector("p")?.textContent, "app/empty.tsx resolved no component.");
    });

    it("will render a preloaded file without suspending", async () => {
      const { loading } = await watch(module => module.preload(["app/about.tsx", "app/missing.tsx"]));

      expect(loading).toBe(false);
    });
  });

  const FRAME = `import { Component } from "@expressive/mvc";
    export class Frame extends Component {
      title = "frame";
      render(props) { return <section>{this.title}:{props.children}</section>; }
    }`;
  const SESSION = `import { Model } from "@expressive/mvc";
    export class Session extends Model { user = "ada"; }`;
  const GUARD = `export const guard = () => "/";`;
  const PAGE = `export const Page = () => <h1>page</h1>;`;
  const USER = `import { Session } from "../lib/session"; export const Page = () => <h1>{Session.get().user}</h1>;`;

  const FRAMED = `export const Page = () => <h1>{Frame.get().title}</h1>;`;

  it.each([
    ["at the root", { "app/index.tsx": `import { Frame } from "../lib/frame"; export default Frame; ${FRAMED}` }, "/"],
    ["beside a Layout", { "app/index.tsx": `import { Frame } from "../lib/frame"; export default Frame; ${FRAMED} export const Layout = props => <main>{props.children}</main>;` }, "/"],
    ["on a lazy folder", { "app/index.tsx": PAGE, "app/x/index.tsx": `import { Frame } from "../../lib/frame"; export default Frame; ${FRAMED}` }, "/x"],
    ["on a lazy folder beside a Layout", { "app/index.tsx": PAGE, "app/x/index.tsx": `import { Frame } from "../../lib/frame"; export default Frame; ${FRAMED} export const Layout = props => <main>{props.children}</main>;` }, "/x"],
  ])("will provide a default Component imported from elsewhere to the page, not render it, %s", async (_, files, path) => {
    const root = await app({ ...files, "lib/frame.tsx": FRAME }, path);
    await shows(() => root.querySelector("h1")?.textContent, "frame");
    expect(root.querySelector("section")).toBeNull();
  });

  it("will provide a default Component declared in the module to the page, not render it", async () => {
    const root = await app({ "app/index.tsx": PAGE, "app/x.tsx": `${FRAME.replace("export class", "export default class")} ${FRAMED}` }, "/x");
    await shows(() => root.querySelector("h1")?.textContent, "frame");
    expect(root.querySelector("section")).toBeNull();
  });

  it("will provide a default Model imported from elsewhere", async () => {
    const root = await app({ "app/index.tsx": `export { Session as default } from "../lib/session"; ${USER}`, "lib/session.ts": SESSION }, "/");
    await shows(() => root.textContent, "ada");
  });

  it("will render a function default around Layout and Page", async () => {
    const root = await app({
      "app/index.tsx": PAGE,
      "app/x/index.tsx": `export default function Frame({ children }) { return <section>outer:{children}</section>; } export const Layout = ({ children }) => <main>middle:{children}</main>; ${PAGE}`,
    }, "/x");
    await shows(() => root.textContent, "outer:middle:page");
  });

  it("will render a function default as a leaf page", async () => {
    const root = await app({ "app/index.tsx": PAGE, "app/leaf.tsx": `export default () => <p>leaf</p>;` }, "/leaf");
    await shows(() => root.textContent, "leaf");
  });

  it("will render a Component default as a leaf page", async () => {
    const root = await app({ "app/index.tsx": PAGE, "app/leaf.tsx": `import { Component } from "@expressive/mvc"; export default class Leaf extends Component { render() { return <p>leaf</p>; } }` }, "/leaf");
    await shows(() => root.textContent, "leaf");
  });

  it("will warn once for an imported Model leaf without Page", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = await app({
      "app/index.tsx": PAGE,
      "app/empty.tsx": `export { State as default } from "../lib/state";`,
      "lib/state.ts": `import { Model } from "@expressive/mvc"; export class State extends Model {}`,
    }, "/empty");
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("app/empty.tsx: a Model default without Page renders nothing."));
    expect(root.textContent).toBe("");
    window.history.pushState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await shows(() => root.textContent, "page");
    window.history.pushState(null, "", "/empty");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await shows(() => root.textContent, "");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("will warn for a subclassed Model default with no Page", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = await app({
      "app/index.tsx": PAGE,
      "app/empty.tsx": 'import { Base } from "../lib/base"; export default class L extends Base {}',
      "lib/base.ts": 'import { Model } from "@expressive/mvc"; export class Base extends Model {}',
    }, "/empty");
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("app/empty.tsx: a Model default without Page renders nothing."));
    expect(root.textContent).toBe("");
    warn.mockRestore();
  });

  it("will render an imported Component leaf without a Model warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = await app({
      "app/index.tsx": PAGE,
      "app/view.tsx": `export { View as default } from "../lib/view";`,
      "lib/view.tsx": `import { Component } from "@expressive/mvc"; export class View extends Component { render() { return <p>view</p>; } }`,
    }, "/view");
    await shows(() => root.textContent, "view");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("will reject a string returned by a default function, naming its module", async () => {
    const root = await app({
      "app/index.tsx": `${PAGE} export const Catch = ({ error }) => <p>{error.message}</p>;`,
      "app/x.tsx": `import { guard } from "../lib/guard"; export default guard; export const Page = () => <h1>x</h1>;`,
      "lib/guard.ts": GUARD,
    }, "/x");

    await shows(() => root.textContent, "app/x.tsx: a function default is a component and must not return a string. Wrap text in a fragment.");
    expect(window.location.pathname).toBe("/x");
  });

  it("will reject a string returned by an inline default function", async () => {
    const root = await app({ "app/index.tsx": `${PAGE} export const Catch = ({ error }) => <p>{error.message}</p>;`, "app/x.tsx": `${PAGE} export default () => "/";` }, "/x");
    await shows(() => root.textContent, "app/x.tsx: a function default is a component and must not return a string. Wrap text in a fragment.");
    expect(window.location.pathname).toBe("/x");
  });

  it("will reject a string resolved by an async default function", async () => {
    const root = await app({
      "app/index.tsx": `${PAGE} export const Catch = ({ error }) => <p>{error.message}</p>;`,
      "app/x.tsx": `${PAGE} export default async () => "/";`,
    }, "/x");
    await shows(() => root.textContent, "app/x.tsx: a function default is a component and must not return a string. Wrap text in a fragment.");
  });

  it("will send unmatched children of a leaf Catch to the root's Catch", async () => {
    const root = await app({
      "app/index.tsx": PAGE,
      "app/foo.tsx": `${PAGE} export const Catch = () => <p>leaf catch</p>;`,
    }, "/foo/bar");
    await shows(() => root.querySelector("h1")?.textContent, "404 - Not found");
  });

  it("will replace a cold entry for a thrown Redirect in a generated page", async () => {
    const before = window.history.length;
    const root = await app({
      "app/index.tsx": PAGE,
      "app/old.tsx": `import { Redirect } from "@expressive/dev"; export const Page = () => { throw new Redirect("/new"); };`,
      "app/new.tsx": `export const Page = () => <p>new</p>;`,
    }, "/old");
    await shows(() => root.textContent, "new");
    expect(window.location.pathname).toBe("/new");
    expect(window.history.length).toBe(before);
  });

  it("will push a thrown Redirect after generated in-app navigation", async () => {
    const root = await app({
      "app/index.tsx": `import { Link } from "@expressive/dev"; export const Page = () => <Link to="/old">Go</Link>;`,
      "app/old.tsx": `import { Redirect } from "@expressive/dev"; export const Page = () => { throw new Redirect("/new"); };`,
      "app/new.tsx": `export const Page = () => <p>new</p>;`,
    }, "/");
    const before = window.history.length;
    (root.querySelector("a") as HTMLElement).click();
    await shows(() => root.textContent, "new");
    expect(window.location.pathname).toBe("/new");
    expect(window.history.length).toBe(before + 1);
  });

  it("will throw naming the route for a default imported from elsewhere that is a class but not a Model", async () => {
    const root = await app({ "app/index.tsx": `import { Plain } from "../lib/plain"; export default Plain; ${PAGE} export const Catch = ({ error }) => <p>{error.message}</p>;`, "lib/plain.ts": "export class Plain {}" }, "/");
    await shows(() => root.textContent, "app/index.tsx: the default export Plain is a class but not a Model or Component.");
  });

  it("will throw NotFound into the folder Catch for an unmatched child", async () => {
    const root = await app({
      "app/index.tsx": PAGE,
      "app/docs/index.tsx": `export const Page = () => <h1>docs</h1>; export const Catch = ({ error }) => <p>{error.constructor.name}</p>;`,
    }, "/docs/absent");
    await shows(() => root.textContent, "NotFound");
  });

  it("will show the default Catch for an unmatched root URL", async () => {
    const root = await app({ "app/index.tsx": PAGE }, "/absent");
    await shows(() => root.querySelector("h1")?.textContent, "404 - Not found");
    expect(root.querySelector('a[href="/"]')?.textContent).toBe("Home");
  });

  it("will show the default Catch for an unmatched URL below a folder without Catch", async () => {
    const root = await app({ "app/index.tsx": PAGE, "app/docs/index.tsx": PAGE }, "/docs/absent");
    await shows(() => root.querySelector("h1")?.textContent, "404 - Not found");
    expect(root.textContent).toContain("No route matched.");
  });

  it("will show the default Catch for an ordinary render error", async () => {
    const logged = vi.spyOn(console, "error");
    const root = await app({ "app/index.tsx": `export const Page = () => { throw new Error("broken"); };` }, "/");
    await shows(() => root.querySelector("h1")?.textContent, "Something went wrong");
    expect(root.querySelector("button")?.textContent).toBe("Try again");
    expect(root.querySelector('a[href="/"]')?.textContent).toBe("Home");
    expect(root.textContent).toContain("broken");
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ message: "broken" }));
    logged.mockRestore();
  });
});

describe("app/ routing (Params)", () => {
  browserRouter();

  const dirs: string[] = [];
  const PRAGMA = "/** @jsxImportSource @expressive/dev */\n";
  const BUILD = join(import.meta.dirname, "../../build");

  beforeAll(() => mkdirSync(BUILD, { recursive: true }));
  afterAll(() => rmSync(BUILD, { recursive: true, force: true }));

  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  /** Generate the tree, then bind each `Params` to its generated module as dev's plugin does. */
  async function app(files: Record<string, string>, path: string) {
    const root = mkdtempSync(join(BUILD, "params-"));
    const out = join(root, "out", "routes.tsx");
    const moduleOf = (tag: string) => join(root, "out", tag.replaceAll("/", "_"));

    dirs.push(root);
    mkdirSync(dirname(out), { recursive: true });

    for (const [file, src] of Object.entries(files)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), PRAGMA + src);
    }

    writeFileSync(out, PRAGMA + await generateRoutes(join(root, "app"), dirname(out), scanExports, tag => "./" + relative(dirname(out), moduleOf(tag))));

    for (const file of Object.keys(files)) {
      const full = join(root, file);
      const source = readFileSync(full, "utf8");
      const found = declared(file, full, source);

      if (!found) continue;

      writeFileSync(moduleOf(file), paramsModule(file, found.keys));
      writeFileSync(full, source.slice(0, found.start) + `import { Params } from ${JSON.stringify(relative(dirname(full), moduleOf(file)))}; export { Params };` + source.slice(found.end));
    }

    location(path);

    const { default: App } = await import(/* @vite-ignore */ out);

    return { view: await mount(App) };
  }

  const shows = (read: () => unknown, expected: string) => vi.waitFor(() => expect(read()).toBe(expected));
  const ROOT = `export const Page = () => <h1>home</h1>; export const Catch = ({ error }) => <p>{error.constructor.name}: {error.message}</p>;`;

  it("will read three levels, one interleaved, with the same key at two", async () => {
    const { view } = await app({
      "app/index.tsx": ROOT,
      "app/org/index.tsx": `export const Params = { id: "" }; export const Page = () => <h1>org</h1>;`,
      "app/org/staff/team/index.tsx": `export const Params = { id: "" }; export const Page = () => <h1>team</h1>;`,
      "app/org/staff/team/member.tsx": `
        import { Params as Org } from "../..";
        import { Params as Team } from ".";
        export const Params = { name: "" };
        export const Page = () => <h1>{Params.name}/{Team.id}/{Org.id}</h1>;`,
    }, "/org/acme/staff/team/core/member/bob");

    await shows(() => view.querySelector("h1")?.textContent, "bob/core/acme");
  });

  it("will serve a default's bare path, filling the default for a relative link", async () => {
    const { view } = await app({
      "app/index.tsx": ROOT,
      "app/space/index.tsx": `
        import { Link } from "@expressive/dev";
        import { Model } from "@expressive/mvc";
        export const Params = { id: "lobby" };
        export default class Space extends Model { name = Params.id; }
        export const Page = () => <><h1>space {Space.get().name}</h1><Link to="notes">notes</Link><Link to=".">here</Link><Link to="?q=1">query</Link><Link to="../about">about</Link></>;`,
      "app/space/notes.tsx": `import { Params } from "."; export const Page = () => <h1>notes {Params.id}</h1>;`,
      "app/about.tsx": `import { Link } from "@expressive/dev"; export const Page = () => <><h1>about</h1><Link to="space">space</Link></>;`,
    }, "/space");
    const hrefs = () => [...view.querySelectorAll("a")].map(a => a.getAttribute("href"));

    await shows(() => view.querySelector("h1")?.textContent, "space lobby");
    expect(hrefs()).toEqual(["/space/lobby/notes", "/space/", "/space/?q=1", "/about"]);

    view.querySelector("a")!.click();
    await shows(() => view.querySelector("h1")?.textContent, "notes lobby");
    expect(window.location.pathname).toBe("/space/lobby/notes");

    window.history.pushState(null, "", "/space/deck");
    await shows(() => view.querySelector("h1")?.textContent, "space deck");
    expect(hrefs()).toEqual(["/space/deck/notes", "/space/deck/", "/space/deck/?q=1", "/space/about"]);

    window.history.pushState(null, "", "/about");
    await shows(() => view.querySelector("h1")?.textContent, "about");
    expect(hrefs()).toEqual(["/about/space"]);
  });

  it("will read a rest param as the path's remaining segments", async () => {
    const files = { "app/index.tsx": ROOT, "app/docs.tsx": `import { Route } from "@expressive/dev"; export const Params = { path: [] as string[] }; export const Page = () => { const route = Route.get(); return <><h1>{Params.path.length}:{Params.path.join("+")}</h1><button onClick={() => route.goto({ path: ["x", "y"] })}>go</button></>; };` };

    for (const [path, text] of [["/docs", "0:"], ["/docs/a/b", "2:a+b"]]) {
      document.body.replaceChildren();
      const { view } = await app(files, path);
      await shows(() => view.querySelector("h1")?.textContent, text);
    }

    document.querySelector("button")!.click();
    await shows(() => document.querySelector("h1")?.textContent, "2:x+y");
    expect(window.location.pathname).toBe("/docs/x/y");
  });

  it("will set a route's Params in place, filling defaults", async () => {
    const { view } = await app({
      "app/index.tsx": ROOT,
      "app/list.tsx": `
        import { Route } from "@expressive/dev";
        export const Params = { tab: "all", page: 1 };
        export const Page = () => { const route = Route.get(); const { tab, page } = Params; return <><h1>{tab} {page + 1}</h1><button onClick={() => route.goto({ page: 2 })}>next</button><i onClick={() => route.goto({ nope: 1 })}>bad</i></>; };`,
    }, "/list");

    await shows(() => view.querySelector("h1")?.textContent, "all 2");
    view.querySelector("button")!.click();
    await shows(() => view.querySelector("h1")?.textContent, "all 3");
    expect(window.location.pathname).toBe("/list/all/2");
    expect(() => (view.querySelector("i") as HTMLElement).click()).toThrow('app/list.tsx: Params has no "nope" - it declares tab, page.');
  });

  it("will 404 in the parent's Catch for a segment that isn't a number", async () => {
    const files = {
      "app/index.tsx": ROOT,
      "app/issue.tsx": `export const Params = { n: 0 }; export const Page = () => <h1>issue {Params.n + 1}</h1>;`,
      "app/box/index.tsx": `export const Params = { n: 0 }; export const Page = () => <h1>box</h1>; export const Catch = ({ error }) => <p>box catch {Params.n}: {error.message}</p>;`,
      "app/box/lid.tsx": `export const Page = () => { throw new Error("lid"); };`,
    };

    for (const [path, text] of [["/issue/7", "issue 8"], ["/issue/seven", "NotFound: "], ["/box/x", "NotFound: "], ["/box/x/lid", "NotFound: "], ["/box/3/lid", "box catch 3: lid"]]) {
      document.body.replaceChildren();
      const { view } = await app(files, path);
      await shows(() => path + " " + view.textContent, path + " " + text);
    }
  });

  it("will leave the 404 for a valid segment after an invalid one", async () => {
    const { view } = await app({
      "app/index.tsx": ROOT,
      "app/box/index.tsx": `export const Params = { n: 0 }; export const Page = () => <h1>box {Params.n}</h1>;`,
      "app/box/lid.tsx": `import { Params } from "."; export const Page = () => <h1>lid {Params.n}</h1>;`,
    }, "/box/x");

    await shows(() => view.textContent, "NotFound: ");

    for (const [path, text] of [["/box/3/lid", "lid 3"], ["/box/y/lid", "NotFound: "], ["/box/4/lid", "lid 4"], ["/box/z", "NotFound: "], ["/box/5", "box 5"]]) {
      window.history.pushState(null, "", path);
      await shows(() => path + " " + view.textContent, path + " " + text);
    }
  });

  it("will read the last matched values on a screen held through the next navigation", async () => {
    const { view } = await app({
      "app/index.tsx": ROOT,
      "app/room/index.tsx": `import { Link } from "@expressive/dev"; export const Params = { id: "" }; export const Page = () => <><h1>room {Params.id}</h1><Link to="/slow">slow</Link></>;`,
      "app/slow.tsx": `
        import { Model } from "@expressive/mvc";
        import { gate } from "../lib/gate";
        export default class Slow extends Model { async new() { await gate.held; } }
        export const Page = () => <h1>slow</h1>;`,
      "lib/gate.ts": "export const gate = (globalThis as any).paramsGate = {} as { held: Promise<void>, open(): void }; gate.held = new Promise(open => gate.open = open);",
    }, "/room/1");

    await shows(() => view.querySelector("h1")?.textContent, "room 1");
    view.querySelector("a")!.click();
    await vi.waitFor(() => expect((globalThis as any).paramsGate).toBeDefined());
    await settle();
    expect(window.location.pathname).toBe("/room/1");
    expect(view.querySelector("h1")?.textContent).toBe("room 1");

    (globalThis as any).paramsGate.open();
    await shows(() => view.querySelector("h1")?.textContent, "slow");
  });

  it("will read a held screen's params on its first read after the route stops matching", async () => {
    const { view } = await app({
      "app/index.tsx": ROOT,
      "app/room/index.tsx": `
        import { Link } from "@expressive/dev";
        import { Model } from "@expressive/mvc";
        export const Params = { id: "" };
        export default class Room extends Model { on = false; new() { (globalThis as any).paramsRoom = this; } }
        export const Page = () => <><h1>room {Room.get().on ? Params.id : "?"}</h1><Link to="/later">later</Link></>;`,
      "app/later.tsx": `
        import { Model } from "@expressive/mvc";
        export default class Later extends Model { async new() { await new Promise(open => (globalThis as any).paramsLater = open); } }
        export const Page = () => <h1>later</h1>;`,
    }, "/room/1");

    await shows(() => view.querySelector("h1")?.textContent, "room ?");
    view.querySelector("a")!.click();
    await vi.waitFor(() => expect((globalThis as any).paramsLater).toBeDefined());
    (globalThis as any).paramsRoom.on = true;
    await shows(() => view.querySelector("h1")?.textContent, "room 1");

    (globalThis as any).paramsLater();
    await shows(() => view.querySelector("h1")?.textContent, "later");
  });

  it("will read the previous params until the next param's default is built", async () => {
    const { view } = await app({
      "app/index.tsx": ROOT,
      "app/room/index.tsx": `
        import { Link } from "@expressive/dev";
        import { Model } from "@expressive/mvc";
        export const Params = { id: "" };
        export default class Room extends Model { id = Params.id; async new() { await new Promise(open => (globalThis as any).paramsTear = open); } }
        export const Page = () => { const shown = Params.id + "/" + Room.get().id; ((globalThis as any).paramsSeen ||= []).push(shown); return <><h1>{shown}</h1><Link to="/room/2">next</Link></>; };`,
    }, "/room/1");

    await vi.waitFor(() => expect((globalThis as any).paramsTear).toBeDefined());
    (globalThis as any).paramsTear();
    await shows(() => view.querySelector("h1")?.textContent, "1/1");

    (globalThis as any).paramsTear = undefined;
    view.querySelector("a")!.click();
    await vi.waitFor(() => expect((globalThis as any).paramsTear).toBeDefined());
    await settle();
    (globalThis as any).paramsTear();
    await shows(() => view.querySelector("h1")?.textContent, "2/2");

    expect((globalThis as any).paramsSeen).not.toContain("2/1");
  });

  it("will serve a list and its detail pages at one level, a static name winning over the param", async () => {
    const files = {
      "app/index.tsx": ROOT,
      "app/convoy/index.tsx": `export const Page = () => <h1>list</h1>; export const Layout = props => <section>convoy {props.children}</section>; export const Catch = ({ error }) => <p>convoy {error.constructor.name}</p>;`,
      "app/convoy.tsx": `export const Params = { id: "" }; export const Page = () => <h1>detail {Params.id}</h1>;`,
      "app/convoy/maker/index.tsx": `export const Params = { id: "" }; export const Page = () => <h1>maker {Params.id}</h1>;`,
      "app/convoy/new.tsx": `export const Page = () => <h1>new</h1>;`,
      "app/feed.tsx": `export const Params = { page: 1 }; export const Page = () => <h1>feed {Params.page}</h1>;`,
      "app/feed/archive.tsx": `export const Page = () => <h1>archive</h1>;`,
    };

    for (const [path, text] of [["/convoy", "convoy list"], ["/convoy/7", "convoy detail 7"], ["/convoy/new", "convoy new"], ["/convoy/maker/3", "convoy maker 3"], ["/convoy/Maker", "convoy NotFound"], ["/feed", "feed 1"], ["/feed/2", "feed 2"], ["/feed/archive", "archive"]]) {
      document.body.replaceChildren();
      const { view } = await app(files, path);
      await shows(() => path + " " + view.textContent, path + " " + text);
    }
  });

  it("will set a nested page's Params in place, and resolve its relative links below it", async () => {
    const page = (text: string, to: Record<string, string | number>) => `
      import { Link, Route } from "@expressive/dev";
      export const Page = () => { const route = Route.get(); return <><h1>${text}</h1><Link to="log">log</Link><button onClick={() => route.goto(${JSON.stringify(to)})}>go</button></>; };`;
    const files = {
      "app/index.tsx": ROOT,
      "app/convoy/index.tsx": `export const Page = () => <h1>list</h1>;`,
      "app/convoy.tsx": `export const Params = { id: "" }; ${page("convoy {Params.id}", { id: "8" })}`,
      "app/feed.tsx": `export const Params = { page: 1 }; ${page("feed {Params.page}", { page: 3 })}`,
      "app/feed/archive.tsx": `export const Page = () => <h1>archive</h1>;`,
    };

    for (const [path, text, href, next] of [["/convoy/7", "convoy 7", "/convoy/7/log", "/convoy/8"], ["/feed/2", "feed 2", "/feed/2/log", "/feed/3"], ["/feed", "feed 1", "/feed/1/log", "/feed/3"]]) {
      document.body.replaceChildren();
      const { view } = await app(files, path);

      await shows(() => view.querySelector("h1")?.textContent, text);
      expect(view.querySelector("a")!.getAttribute("href")).toBe(href);
      view.querySelector("button")!.click();
      await vi.waitFor(() => expect(window.location.pathname).toBe(next));
    }
  });

  it("will give a rest index's Page every path the routes below it leave, root included", async () => {
    const files = {
      "app/index.tsx": `export const Params = { path: [] as string[] }; export const Page = () => <h1>{Params.path.length ? "legacy " + Params.path.join("+") : "home"}</h1>;`,
      "app/about.tsx": `export const Page = () => <h1>about</h1>;`,
      "app/blog/index.tsx": `export const Page = () => <h1>blog</h1>;`,
      "app/shop/index.tsx": `export const Page = () => <h1>shop</h1>; export const Catch = ({ error }) => <p>shop {error.constructor.name}</p>;`,
      "app/docs/index.tsx": `export const Params = { path: [] as string[] }; export const Page = () => <h1>docs {Params.path.join("+")}</h1>;`,
      "app/docs/intro.tsx": `export const Page = () => <h1>intro</h1>;`,
      "app/box/index.tsx": `export const Params = { id: "" }; export const Page = () => <h1>box</h1>;`,
      "app/box/lid/index.tsx": `export const Page = () => <h1>lid</h1>; export const Catch = ({ error }) => <p>lid {error.constructor.name}</p>;`,
    };

    for (const [path, text] of [["/box/1/lid", "lid"], ["/box/1/lid/old", "legacy box+1+lid+old"], ["/", "home"], ["/about", "about"], ["/x/y", "legacy x+y"], ["/blog", "blog"], ["/blog/old", "legacy blog+old"], ["/shop/old", "shop NotFound"], ["/docs", "docs "], ["/docs/intro", "intro"], ["/docs/a/b", "docs a+b"]]) {
      document.body.replaceChildren();
      const { view } = await app(files, path);
      await shows(() => path + " " + view.textContent, path + " " + text);
    }
  });

  it("will throw for a read after an await, or from a route that isn't an ancestor", async () => {
    const files = {
      "app/index.tsx": ROOT,
      "app/space/index.tsx": `export const Params = { id: "" }; export const Page = () => <h1>space</h1>;`,
      "app/space/late.tsx": `
        import { Model } from "@expressive/mvc";
        import { Params } from ".";
        export default class Late extends Model { id = ""; async new() { await null; this.id = Params.id; } }
        export const Page = () => <h1>late</h1>;`,
      "app/about.tsx": `import { Params } from "./space"; export const Page = () => <h1>{Params.id}</h1>;`,
    };

    const late = await app(files, "/space/a/late");
    await shows(() => late.view.textContent, "Error: app/space/index.tsx: `Params` is read during a render or while the route's default is built - copy it then: `const { id } = Params`");

    document.body.replaceChildren();
    const about = await app(files, "/about");
    await shows(() => about.view.textContent, "Error: app/space/index.tsx: `Params` read outside its route - read it in that route or one below it.");
  });
});
