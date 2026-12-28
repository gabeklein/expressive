import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, resolveConfig, type InlineConfig, type Plugin } from "vite";
import { afterEach, expect, it } from "vitest";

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
  const load = async () => /load \d/.exec(await (await web.page("/")).text())![0];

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
