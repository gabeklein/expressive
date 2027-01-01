import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, resolveConfig, type InlineConfig, type Plugin } from "vite";
import { afterEach, expect, it, vi } from "vitest";

import { command } from "../../dev/src/vite/plugin";
import { expressive, runBuild } from "./vite";
import { Web } from "./web";

const PACKAGES = fileURLToPath(new URL("../../", import.meta.url));
const PAGE = "export default () => <h1>hi</h1>;";
const SOURCES = {
  alias: [
    { find: /^@expressive\/([^/]+)$/, replacement: `${PACKAGES}$1/src` },
    { find: /^@expressive\/(?!(?:dev|web)\/(?:fetch|node)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
  ],
};
const PRERENDER = "/.expressive/prerender.tsx";

const dirs: string[] = [];
const servers: { close(): Promise<void> }[] = [];

afterEach(async () => {
  while (servers.length) await servers.pop()!.close();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function project(files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "web-")));

  dirs.push(root);

  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }

  return root;
}

async function serve(config: InlineConfig) {
  const server = await createServer({ configFile: false, logLevel: "silent", optimizeDeps: { noDiscovery: true, include: [] }, server: { port: 0, watch: null }, ...config });

  servers.push(server);
  await server.listen();

  return server;
}

it("will serve the default document, or the project's own with the root and script it needs", async () => {
  const open = async (files: Record<string, string>) => {
    const server = await serve({ root: project({ "app/index.tsx": PAGE, ...files }), plugins: [expressive()], resolve: SOURCES });
    const reply = await fetch(server.resolvedUrls!.local[0], { headers: { accept: "text/html" } });

    return [reply.status, reply.headers.get("content-type"), await reply.text()];
  };

  const [status, type, html] = await open({});

  expect([status, type]).toEqual([200, "text/html"]);
  expect(html).toContain("<title>App</title>");
  expect((await open({ "index.html": "<html><body><p>mine</p></body></html>" }))[2]).toMatch(/<p>mine<\/p>[^]*<div id="root"><\/div>\s*<script type="module" src="\/\.expressive\/main\.tsx"><\/script>/);
});

it("will make the document a build's input in place of the client's entry, and leave any other", async () => {
  const input = async (root: string, input?: string | string[]) =>
    (await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [expressive()], build: { rollupOptions: { input } } }, "build")).build.rollupOptions.input;
  const root = project({ "app.tsx": PAGE });
  const html = join(root, "index.html");

  expect(await input(root)).toBe(html);
  expect(await input(root, "/x.ts")).toBe(html);
  expect(await input(root, ["/x.ts"])).toEqual(["/x.ts", html]);
  expect(await input(root, PRERENDER)).toBe(PRERENDER);
  expect(await input(project({ "api/a.ts": "" }))).toBe("/.expressive/empty.ts");
});

it("will pre-bundle the renderer for pages alone, and patch edits", async () => {
  const config = async (files: Record<string, string>) => resolveConfig({ root: project(files), configFile: false, logLevel: "silent", plugins: [expressive()] }, "serve");
  const { optimizeDeps, plugins } = await config({ "app.tsx": PAGE });

  expect(optimizeDeps.include).toContain("@expressive/web > @expressive/dom");
  expect(plugins.map(({ name }) => name)).toContain("@expressive/dom:hot");
  expect((await config({ "api/a.ts": "" })).optimizeDeps.include).not.toContain("@expressive/web > @expressive/dom");
});

it("will keep serving pages through the running server where a restart fails", async () => {
  const web = Web.new();
  const root = project({
    "vite.config.mjs": `const load = (globalThis.pageLoads = (globalThis.pageLoads ?? 0) + 1); export default { plugins: [{ name: "mark", transformIndexHtml: html => html + "<!--load " + load + "-->", configureServer() { if (load == 2) throw new Error("no"); } }] };`,
    "app/index.tsx": PAGE,
  });
  const server = await serve({ root, configFile: join(root, "vite.config.mjs"), plugins: command(true, undefined, web) as Plugin[] });
  const load = async () => /load \d/.exec(await (await web.page("/", async () => undefined)).text())![0];

  expect(await load()).toBe("load 1");
  await server.restart();
  expect(await load()).toBe("load 1");
  await server.restart();
  expect(await load()).toBe("load 3");
});

it("will prerender a build's pages into its document, unless html is off", { timeout: 30_000 }, async () => {
  const root = project({
    "vite.config.mjs": `export default { logLevel: "silent", resolve: { alias: [${SOURCES.alias.map(({ find, replacement }) => `{ find: ${find}, replacement: ${JSON.stringify(replacement)} }`)}] } };`,
    "app/index.tsx": `import { Link } from "@expressive/web"; export default () => <h1><Link to="/about">about</Link></h1>;`,
    "app/(about).tsx": PAGE,
  });
  const read = (path: string) => readFileSync(join(root, "dist/client", path), "utf8");

  await runBuild(root);
  expect(read("index.html")).toMatch(/<a href="\/about">about<\/a>/);
  expect(read("about/index.html")).toContain("<h1>hi</h1>");
  expect(read("200.html")).toContain('<div id="root"></div>');

  await runBuild(root, { html: false });
  expect(read("index.html")).toContain('<div id="root"></div>');
  expect(() => read("about/index.html")).toThrow("ENOENT");
});

const DOCUMENT = (title: string, script = "") => `<html lang="fr"><head><title>${title}</title>${script}</head><body className="app">{children}</body></html>`;
const LAYOUT = (title: string, script?: string, first = "") => `
  import { Route } from "@expressive/web";
  export default class Site extends Route { Frame({ children }: { children?: any }) { ${first} return ${DOCUMENT(title, script)}; } Index() { return <h1>hi</h1>; } }
`;

it("will open pages in the document the root layout writes, with its scripts", { timeout: 20_000 }, async () => {
  const warn = vi.fn();
  const root = project({ "app/index.tsx": LAYOUT("One", `<script src="./theme.ts" /><script type="module" src="./theme.ts" />`), "app/theme.ts": `import "./key";`, "app/key.ts": "console.log(1);", "api/secret.ts": "" });
  const server = await serve({ root, base: "/sub/", plugins: [expressive()], resolve: SOURCES });
  const at = (path: string) => fetch(new URL(path, server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });
  const open = async () => (await at("")).text();
  const edit = (file: string, source: string) => {
    writeFileSync(join(root, file), source);
    server.watcher.emit("change", join(root, file));
  };

  server.config.logger.warn = warn;

  const html = await open();

  expect(html).toMatch(/<html lang="fr">[^]*<title>One<\/title><script\s+src="\/sub\/\.expressive\/script\/app\/theme\.ts"><\/script><script type="module"\s+src="\/sub\/\.expressive\/module\/app\/theme\.ts"><\/script>[^]*<body class="app">/);
  expect(html).not.toContain("data-prerender");

  const script = await at(".expressive/script/app/theme.ts");

  expect(script.headers.get("content-type")).toBe("text/javascript");
  expect(await script.text()).toMatch(/^\(function/);
  expect(await (await at(".expressive/module/app/theme.ts")).text()).toMatch(/^\/\/#region|^\/\/ \S*app\/|^console/);
  expect(await (await at(".expressive/script/api/secret.ts")).text()).toContain("<title>One</title>");

  const send = vi.spyOn(server.ws, "send");

  edit("app/key.ts", "console.log(2);");
  expect(send).toHaveBeenCalledWith({ type: "full-reload" });

  edit("app/theme.ts", `import "../api/secret";`);
  expect((await at(".expressive/script/app/theme.ts")).status).toBe(500);

  edit("app/index.tsx", LAYOUT("Two", "", `throw new Error("no window");`));
  await vi.waitFor(async () => expect(await open()).toContain("<title>App</title>"));
  await open();
  expect((await at(".expressive/script/app/theme.ts")).headers.get("content-type")).toBe("text/html");
  expect(warn.mock.calls).toEqual([["The <html> of app/index.tsx did not render in Node, so the document is without it until scripts load: no window"]]);
});

it("will open an app in the default document, silent, where its root route is missing, or fails and writes none", async () => {
  const broken = `import { Route } from "@expressive/web"; export default class Site extends Route { Frame() { throw new Error("no window"); } }`;

  for (const files of <Record<string, string>[]>[{ "app/(home)/index.tsx": PAGE }, { "app/index.tsx": broken }]) {
    const server = await serve({ root: project(files), plugins: [expressive()], resolve: SOURCES });
    const warn = vi.spyOn(server.config.logger, "warn");

    expect(await (await fetch(server.resolvedUrls!.local[0], { headers: { accept: "text/html" } })).text()).toContain("<title>App</title>");
    expect(warn).not.toHaveBeenCalled();
  }
});

const CONFIG = `export default { logLevel: "silent", base: "./", resolve: { alias: [${SOURCES.alias.map(({ find, replacement }) => `{ find: ${find}, replacement: ${JSON.stringify(replacement)} }`)}] } };`;

it("will build pages and the shell in the document the root layout writes", { timeout: 60_000 }, async () => {
  const root = project({ "vite.config.mjs": CONFIG, "app/index.tsx": LAYOUT("Site", `<script src="./theme.ts" /><script type="module" src="./theme.ts" />`), "app/theme.ts": "console.log(1);", "app/(about).tsx": `export default () => <h1><title>About</title>about</h1>;` });
  const read = (path: string) => readFileSync(join(root, "dist/client", path), "utf8");
  const SCRIPTS = /<script src="(\/assets\/theme-[\w-]+\.js)"><\/script><script type="module" src="(\/assets\/theme-[\w-]+\.js)"><\/script>/g;

  await runBuild(root);

  for (const [file, title] of [["200.html", "<title>Site"], ["index.html", "<title data-prerender>Site"], ["about/index.html", "<title data-prerender>About"]]) {
    const html = read(file);

    expect(html).toContain(`<html lang="fr">`);
    expect(html).toContain(`<body class="app">`);
    expect(html).toContain(title);
    expect(html.match(SCRIPTS)).toHaveLength(1);
  }

  const [[, classic]] = read("200.html").matchAll(SCRIPTS);

  expect(read(classic)).toContain("console.log(1)");

  await runBuild(root, { html: false });
  expect(read("index.html")).toContain("<title>Site</title>");
});

it("will write the document of a layout that places a route, without what it made of the path", { timeout: 60_000 }, async () => {
  const root = project({
    "vite.config.mjs": CONFIG,
    "app/index.css": "",
    "app/theme.ts": "",
    "app/index.tsx": `
      import { Route } from "@expressive/web";
      const Frame = ({ children }: any) => <main>{children}</main>;
      export default class Site extends Route {
        Frame({ children }: { children?: any }) {
          const { path } = this.router;

          return (
            <html lang="fr" data-path={path} className={"site at" + path.replace("/", "-")}>
              <head><title>{"At " + path}</title><base href={"https://site.dev" + path} /><link rel="icon" href="/icon.svg" /><link rel="canonical" href={"https://site.dev" + path} /><script>{"let first;"}</script>{path == "/about" && <script>{"let about;"}</script>}<script type="application/ld+json">{JSON.stringify({ url: path })}</script><script src="./theme.ts" /></head>
              <body className={path.slice(1)}><Route as={Frame}><Route to="about" /></Route>{children}</body>
            </html>
          );
        }
        Index() { return <h1>hi</h1>; }
        Default() { return <h1>lost</h1>; }
      }`,
    "app/(about).tsx": PAGE,
  });

  await runBuild(root);

  const [shell, about] = ["200.html", "about/index.html"].map(path => readFileSync(join(root, "dist/client", path), "utf8"));

  expect(shell).toContain(`<html lang="fr" class="site">`);
  expect(shell).toContain(`<link rel="icon" href="/icon.svg">`);
  expect(shell).toContain("<body>");
  expect(shell).toMatch(/<script>let first;<\/script><script src="[^"]+"><\/script>/);
  expect(shell).not.toMatch(/nowhere|canonical|<base|ld\+json/);
  expect(about).toMatch(/<base href="https:\/\/site\.dev\/about"><script>let first;<\/script><script>let about;<\/script><script type="application\/ld\+json">{"url":"\/about"}<\/script><script src="[^"]+"><\/script>/);
  expect(about.match(/<script>let first|<script src=/g)).toHaveLength(2);
  expect(about).not.toContain("nowhere");
  expect(about).toContain(`<link data-prerender rel="canonical" href="https://site.dev/about">`);
  expect(about).toContain("<main>");
});

it("will build the pages alone in a document that doesn't render without them", { timeout: 60_000 }, async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const root = project({ "vite.config.mjs": CONFIG.replace("./", "/sub/"), "app/index.css": "", "app/index.tsx": LAYOUT("Site", `<script src="./theme.ts" />`, `if (!tries++) throw new Error("no window");`) + "let tries = 0;", "app/theme.ts": "", "app/(about).tsx": PAGE });

  await runBuild(root);
  expect(readFileSync(join(root, "dist/client/200.html"), "utf8")).toContain("<title>App</title>");
  for (const page of ["index.html", "about/index.html"]) expect(readFileSync(join(root, "dist/client", page), "utf8")).toMatch(/<html lang="fr">[^]*<script src="\/sub\/assets\/theme-/);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("The <html> of app/index.tsx did not render in Node"));
  warn.mockRestore();
});

it("will fail a build where a page writes a document of its own", { timeout: 60_000 }, async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const own = `export default () => { const children = "x"; return ${DOCUMENT("Own")}; };`;

  await expect(runBuild(project({ "vite.config.mjs": CONFIG, "app/index.tsx": PAGE, "app/(about).tsx": own }))).rejects.toThrow("/about renders an <html>, which has to surround every page. Return it from the `Frame` of a Route in app/index.tsx.");
  expect(warn).not.toHaveBeenCalled();
  await expect(runBuild(project({ "vite.config.mjs": CONFIG, "app/index.tsx": own, "app/(about).tsx": PAGE }))).rejects.toThrow("/ renders an <html>");
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("The <html> of app/index.tsx surrounds only some pages"));

  const single = project({ "vite.config.mjs": CONFIG, "src/app.tsx": own });

  await runBuild(single);
  expect(readFileSync(join(single, "dist/client/200.html"), "utf8")).toContain("<title>Own</title>");
  warn.mockRestore();
});
