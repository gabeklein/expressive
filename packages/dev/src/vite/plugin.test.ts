import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, createServer, createServerModuleRunner, optimizeDeps, resolveConfig, type InlineConfig, type Plugin, type PluginOption, type UserConfig, type ViteDevServer } from "vite";
import hot from "@expressive/dom/vite";
import type { Model } from "@expressive/mvc";
import { Current } from "@expressive/rpc";
import { Web } from "@expressive/web/web";

import { saveOnWait } from "../../test.setup";
import { Platform } from "../platform";
import { clientBuild as client, runBuild, serverBuild as server, type BuildOptions } from "./build";
import type { Kept } from "./modules";
import { command, expressive as host, runtime } from "./plugin";

const PAGE = "export default function Page(){ return <h1>hi</h1> }";
const ROUTED = (label: string) => `import { Route } from "@expressive/dev"; export default class A extends Route { label = ${JSON.stringify(label)}; }`;
const PACKAGES = fileURLToPath(new URL("../../../", import.meta.url));

const SOURCES: InlineConfig["resolve"] = {
  alias: [
    { find: /^@expressive\/([^/]+)$/, replacement: `${PACKAGES}$1/src` },
    { find: /^@expressive\/(?!(?:dev|web)\/(?:fetch|node|openapi)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
  ],
};

const ALIASED: InlineConfig["resolve"] = { alias: [{ find: /^@expressive\/([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` }, ...(SOURCES.alias as object[])] } as InlineConfig["resolve"];

beforeAll(async () => {
  (globalThis as any).hostMvc = await import("@expressive/mvc");
});

/** Hosts are on the web unless given another platform, as this package shows no pages alone - then without its hot reload, which takes these fixtures' aliased sources for the app's. */
const expressive = (Type?: Model.Type<Platform>) => host(Type ?? Web).filter(plugin => Type || (plugin as Plugin).name !== "@expressive/dom:hot") as ReturnType<typeof host>;
const clientBuild = (root: string, options?: BuildOptions, kept?: Kept) => client(root, options, kept, Web.new());
const serverBuild = (root: string, options?: BuildOptions, kept?: Kept) => server(root, options, kept, Web.new());

class Native extends Platform {
  name = "@acme/native";
}

describe("vite host", { timeout: 30_000 }, () => {
  const dirs: string[] = [];
  const servers: ViteDevServer[] = [];

  afterEach(async () => {
    while (servers.length) await servers.pop()!.close();
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  function project(files: Record<string, string>): string {
    const root = mkdtempSync(join(tmpdir(), "host-"));
    dirs.push(root);

    for (const [path, src] of Object.entries(files)) {
      const full = join(root, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, src);
    }

    return root;
  }

  async function serve(root: string, host: PluginOption = expressive(), resolve = SOURCES, plugins: PluginOption[] = []) {
    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [host, ...plugins],
      resolve,
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { watch: null },
    });
    servers.push(server);
    return server;
  }

  it("routed project: entry mounts the generated router module on the platform", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE, "app/(blog)/[slug].tsx": `import { Route } from "@expressive/dev"; export default class Blog extends Route { slug = ""; }` }));

    const main = await server.transformRequest("/.expressive/main.tsx");
    expect(main?.code).toMatch(/import \{ start \} from ".*web\/src\/client/);
    expect(main?.code).toContain("/.expressive/routes.tsx");

    const routes = await server.transformRequest("/.expressive/routes.tsx");
    expect(routes?.code).toContain("/app/index.tsx");
    expect(routes?.code).toContain('to: ":slug"');
    expect(routes?.code).toMatch(/web\/src\/jsx-dev-runtime/);
  });

  it("will scan route modules alone for dependencies - no specs, tests, declarations, _ server code or plain files", async () => {
    const server = await serve(project({
      "app/index.tsx": PAGE,
      "app/index.spec.ts": "import '@playwright/test';",
      "app/index.d.ts": "",
      "app/_index.ts": "export async function x() {}",
      "app/.hidden.tsx": PAGE,
      "app/(shop)/index.tsx": PAGE,
      "app/(shop)/[id].tsx": PAGE,
      "app/(shop)/[...rest]/index.tsx": PAGE,
      "app/(shop)/(cart).test.tsx": PAGE,
      "app/(shop)/(cart).tsx": PAGE,
      "app/(shop)/stock.ts": "export const stock = 1;",
      "app/(shop)/notes.md": "",
      "app/lib/index.ts": "export const lib = 1;",
    }));

    expect(server.config.optimizeDeps.entries).toEqual(["app/\\(shop\\)/\\(cart\\).tsx", "app/\\(shop\\)/\\[...rest\\]/index.tsx", "app/\\(shop\\)/\\[id\\].tsx", "app/\\(shop\\)/index.tsx", "app/index.tsx"]);
  });

  it.skipIf(process.getuid?.() === 0)("will leave a folder it can't read out of the dependency scan, for generation to report", async () => {
    const root = project({ "app/index.tsx": PAGE, "app/(sealed)/index.tsx": PAGE, "app/(locked)/index.tsx": PAGE });
    const folders = ["app/(sealed)", "app/(locked)"].map(folder => join(root, folder));

    chmodSync(folders[0], 0o000);
    chmodSync(folders[1], 0o600);

    try {
      const server = await serve(root);

      expect(server.config.optimizeDeps.entries).toEqual(["app/index.tsx"]);
      await expect(server.transformRequest("/.expressive/routes.tsx")).rejects.toThrow("can't be read");
    } finally {
      for (const folder of folders) chmodSync(folder, 0o755);
    }
  });

  it("single-file project: entry mounts app.tsx directly", async () => {
    const server = await serve(project({ "app.tsx": "export default () => <h1>hi</h1>" }));

    const main = await server.transformRequest("/.expressive/main.tsx");
    expect(main?.code).toContain("/app.tsx");
    expect(main?.code).not.toContain("routes.tsx");
  });

  it("reads index.ts as the config on the module runner", async () => {
    const host = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default { port: 0 };" }), host);

    expect(await host[0].api!.config()).toEqual({ port: 0 });
  });

  it("will resolve index.ts's imports through the app's aliases when building", async () => {
    const root = project({ "index.ts": 'import { target } from "~/target"; export default { target };', "lib/target.ts": 'export const target = "fetch";', "app/index.tsx": PAGE });
    const config = (await (expressive()[0].config as Function)({ root, resolve: { alias: { "~": join(root, "lib") } } }, { command: "build", mode: "production", isSsrBuild: true })) as UserConfig;

    expect(config.build?.rollupOptions?.preserveEntrySignatures).toBe("strict");
  });

  it("will take the platform and mvc from the app, for source of a package without them", async () => {
    const files = ["web", "mvc"].flatMap(name => [
      [`site/node_modules/@expressive/${name}/package.json`, JSON.stringify({ name: `@expressive/${name}`, type: "module", exports: { ".": "./index.js", "./*": "./index.js" } })],
      [`site/node_modules/@expressive/${name}/index.js`, ""],
    ]);
    const root = realpathSync(project({ "site/app/index.tsx": 'export { default } from "../../ui/button";', "ui/button.tsx": PAGE, ...Object.fromEntries(files) }));
    const { environments } = await serve(join(root, "site"), expressive(), {});
    const from = async (id: string) => (await environments.client.pluginContainer.resolveId(id, join(root, "ui/button.tsx")))?.id.split("?")[0];

    expect(await from("@expressive/web/jsx-runtime")).toBe(join(root, "site/node_modules/@expressive/web/index.js"));
    expect(await from("@expressive/mvc/hot")).toBe(join(root, "site/node_modules/@expressive/mvc/index.js"));
    for (const { config } of Object.values(environments)) expect(config.resolve.dedupe).toEqual(["@expressive/web", "@expressive/mvc"]);
  });

  describe("with an app's own @expressive/rpc", () => {
    const COPY = "node_modules/@expressive/rpc";
    const RUNS = createRequire(import.meta.url)(join(PACKAGES, "rpc/package.json")).version;
    const WEB = { alias: (SOURCES.alias as object[]).map((alias, at) => (at ? alias : { ...alias, find: /^@expressive\/(?!rpc$)([^/]+)$/ })) } as InlineConfig["resolve"];

    const copied = (files: Record<string, string>, version = "0.0.1") =>
      realpathSync(project({ "app/index.tsx": PAGE, [`${COPY}/package.json`]: JSON.stringify({ name: "@expressive/rpc", type: "module", version, exports: "./index.js" }), [`${COPY}/index.js`]: "export const configure = () => {};", ...files }));

    /** Stands in for the package's own copy, unbuilt where these run. */
    const nested: Plugin = {
      name: "nested",
      enforce: "pre",
      resolveId: (id, importer) => (id === "@expressive/rpc" && importer?.startsWith(PACKAGES) ? join(PACKAGES, "rpc/src/client.ts") : undefined),
    };

    async function started(root: string) {
      const server = await serve(root, expressive(), WEB, [nested]);
      const warn = vi.spyOn(server.config.logger, "warn").mockImplementation(() => {});
      const taken = async (file: string) => (await server.environments.client.pluginContainer.resolveId("@expressive/rpc", join(root, file)))?.id;

      return { server, warn, taken };
    }

    it("will give the client the copy its calls go through, and warn of another version once", async () => {
      const root = copied({});
      const { taken, warn } = await started(root);

      for (const file of [".expressive/call.ts", "app/index.tsx", "app/session.ts"]) expect(await taken(file)).toBe(join(PACKAGES, "rpc/src/client.ts"));

      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0][0]).toContain(`app/index.tsx imports @expressive/rpc 0.0.1 (${COPY}), but @expressive/web runs on ${RUNS} (`);
      expect(warn.mock.calls[0][0]).toContain(`The client uses ${RUNS} for both - keep one copy: match the versions`);
    });

    it("will not warn of a second copy of one version", async () => {
      const { taken, warn } = await started(copied({}, RUNS));

      expect(await taken("app/session.ts")).toBe(join(PACKAGES, "rpc/src/client.ts"));
      expect(warn).not.toHaveBeenCalled();
    });

    it("will read routes which import it", async () => {
      const { server } = await started(copied({ "app/index.tsx": `import { configure } from "@expressive/rpc"; configure({}); ${PAGE}` }));

      expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).toContain("/app/index.tsx");
    });

    it("will refuse server code which imports it, but not for types", async () => {
      const root = copied({
        "api/broken.ts": 'import { NotFound } from "@expressive/rpc"; export async function find() { throw new NotFound(); }',
        "api/typed.ts": 'import { sep } from "node:path"; import { type Env } from "@expressive/rpc"; export async function find(env?: Env) { return sep; }',
      });
      const { server } = await started(root);
      const load = (file: string) => server.environments.ssr.transformRequest(join(root, file));

      await expect(load("api/broken.ts")).rejects.toThrow(`api/broken.ts imports @expressive/rpc 0.0.1 (${COPY}), but @expressive/web runs on ${RUNS} (`);
      await expect(load("api/typed.ts")).resolves.toBeTruthy();
    });

    it("will fail a build where server code imports it", async () => {
      const root = copied({ "app/index.tsx": 'import { find } from "../api/broken"; export default () => void find();', "api/broken.ts": 'import { NotFound } from "@expressive/rpc"; export async function find() { throw new NotFound(); }' });
      const from = { resolve: WEB, logLevel: "silent" as const };

      await build({ ...clientBuild(root, { write: false }), ...from });
      await expect(build({ ...serverBuild(root, { write: false }), ...from })).rejects.toThrow("On the server each keeps its own request and error classes");
    });
  });

  it("will share linked Expressive packages between the host and the module runner", async () => {
    const root = project({
      "app/index.tsx": PAGE,
      "probe.ts": 'export { Model } from "@expressive/mvc";',
      "linked/mvc/package.json": JSON.stringify({ name: "@expressive/mvc", type: "module", exports: "./index.js" }),
      "linked/mvc/index.js": "export class Model {}",
    });
    mkdirSync(join(root, "node_modules/@expressive"), { recursive: true });
    symlinkSync(join(root, "linked/mvc"), join(root, "node_modules/@expressive/mvc"), "dir");

    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [expressive()],
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    servers.push(server);

    const runner = createServerModuleRunner(server.environments.ssr);
    const { Model } = await runner.import(join(root, "probe.ts"));
    await runner.close();

    expect(Model).toBe(createRequire(join(root, "index.js"))("@expressive/mvc").Model);
  });

  it("will throw if client code imports a server-only name, the host adapter or the plumbing, but not server code", async () => {
    const server = await serve(project({
      "app/index.tsx": 'import { Current } from "@expressive/rpc"; export default () => Current',
      "app/(host).tsx": 'import { toNode } from "@expressive/rpc/http"; export default () => toNode',
      "app/(plumbing).tsx": 'import { within } from "@expressive/rpc/protocol"; export default () => within',
      "app/(ok).tsx": 'import { NotFound } from "@expressive/rpc"; export default () => NotFound',
      "app/(doc).tsx": '/** Server code reads `import { Current } from "@expressive/rpc"`. */\nexport default () => <p>doc</p>',
    }));

    await expect(server.transformRequest("/app/index.tsx")).rejects.toThrow("app/index.tsx imports Current from @expressive/rpc, which only its server build exports.");
    await expect(server.transformRequest("/app/(host).tsx")).rejects.toThrow("app/(host).tsx imports @expressive/rpc/http, the host adapter - only a server entry uses it.");
    await expect(server.transformRequest("/app/(plumbing).tsx")).rejects.toThrow("app/(plumbing).tsx imports @expressive/rpc/protocol, server plumbing - only a server or host module uses it.");
    expect((await server.transformRequest("/app/(ok).tsx"))?.code).toContain("NotFound");
    expect((await server.transformRequest("/app/(doc).tsx"))?.code).toContain("doc");
    expect((await server.environments.ssr.transformRequest("/app/index.tsx"))?.code).toContain("Current");
    expect((await server.environments.ssr.transformRequest("/app/(host).tsx"))?.code).toContain("toNode");
    expect((await server.environments.ssr.transformRequest("/app/(plumbing).tsx"))?.code).toContain("within");
  });

  it("will guard only scripts that mention @expressive/rpc", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE, "app/notes.json": `{ "server": "import { Current } from \\"@expressive/rpc\\";" }` }));

    expect((await server.transformRequest("/app/notes.json"))?.code).toContain("import { Current } from");
  });

  async function buildBoth(files: Record<string, string>, { assetsDir, ...options }: { env?: boolean; assetsDir?: string } = {}) {
    const root = project(files);
    const quiet = (config: InlineConfig) => {
      config.configFile = false;
      config.logLevel = "silent";
      config.resolve = SOURCES;
      if (assetsDir) config.build!.assetsDir = assetsDir;
      config.build!.rollupOptions = { ...config.build!.rollupOptions, external: ["@expressive/web", "@expressive/web/server"] };
      return config;
    };
    const code = (out: any) => (Array.isArray(out) ? out[0] : out).output.map((o: any) => o.code ?? "").join("\n");

    const client = code(await build(quiet(clientBuild(root, { write: false, ...options }))));
    const out: any = await build(quiet(serverBuild(root, { write: false, ...options })));
    const server = code(out);
    const boot = (Array.isArray(out) ? out[0] : out).output.find((o: any) => o.fileName === "index.js")?.code;

    return { client, server, boot };
  }

  it("will end what server code holds as the dev server restarts", async () => {
    const live = ((globalThis as any).live = { models: 0, timers: 0 });
    const server = await serve(project({
      "api/(held).ts": `import { Model } from "@expressive/mvc";
        class Held extends Model { protected new() { live.models++; return () => void live.models--; } } Held.new();
        live.timers++; import.meta.hot!.dispose(() => void live.timers--); export const GET = () => ({ ...live });`,
    }));
    const get = async () => (await fetch(new URL("/api/held", server.resolvedUrls!.local[0]))).json();

    await server.listen(0);

    for (let i = 0; i < 3; i++) {
      expect(await get()).toEqual({ models: 1, timers: 1 });
      await server.restart();
      expect(live).toEqual({ models: 0, timers: 0 });
    }
  });

  it("will serve api/ alone, with public/ and no page", async () => {
    const files = { "api/(health).ts": "export const GET = () => ({ ok: true });", "public/robots.txt": "hi" };

    for (const settings of ["{}", "{ handle: () => {} }"]) {
      const server = await serve(project({ ...files, "index.ts": `export default ${settings};` }));
      await server.listen(0);

      const get = (path: string) => fetch(new URL(path, server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });

      expect(await (await get("/api/health")).json()).toEqual({ ok: true });
      expect(await (await get("/robots.txt")).text()).toBe("hi");
      expect((await get("/")).status).toBe(404);
    }
  });

  it("will build api/ alone, with no client code", async () => {
    const { client, server } = await buildBoth({ "api/(health).ts": "export const GET = () => ({ ok: true });" });

    expect(client).toBe("");
    expect(server).toContain('"health"');
    expect(server).toMatch(/patterns"?: (false|!1)/);
  });

  it("will keep files a plugin emits into the client of api/ alone", async () => {
    const root = project({ "api/(health).ts": "export const GET = () => ({ ok: true });" });
    const config = clientBuild(root, { write: false });
    const emits: Plugin = { name: "emits", generateBundle() { this.emitFile({ type: "asset", fileName: "note.txt", source: "hi" }); } };
    const out: any = await build({ ...config, configFile: false, logLevel: "silent", resolve: SOURCES, plugins: [emits, ...config.plugins!] });

    expect(out.output.map((file: any) => file.fileName)).toEqual(["note.txt"]);
  });

  it("will load route modules once for the client and server builds", async () => {
    const root = project({ "app/index.tsx": `globalThis.routeReads = (globalThis.routeReads ?? 0) + 1; ${PAGE}` });
    const kept: Kept = [];

    delete (globalThis as { routeReads?: number }).routeReads;

    for (const config of [clientBuild(root, { write: false }, kept), serverBuild(root, { write: false }, kept)])
      await build({ ...config, configFile: false, logLevel: "silent", resolve: SOURCES });

    expect((globalThis as { routeReads?: number }).routeReads).toBe(1);
  });

  it("will boot the node service in production mode with .env registered", async () => {
    const { boot } = await buildBoth({ "app/index.tsx": PAGE });

    expect(boot).toBe(`process.env.NODE_ENV ||= "production";\n(await import("@expressive/web/server")).registerEnv();\nexport default (await import("./app.js")).default;\n`);
  });

  it("will boot without .env files for --no-env", async () => {
    const { boot } = await buildBoth({ "app/index.tsx": PAGE }, { env: false });

    expect(boot).toBe(`process.env.NODE_ENV ||= "production";\nexport default (await import("./app.js")).default;\n`);
  });

  it("will not add a boot file when the entry is already index.js", async () => {
    const root = project({ "app/index.tsx": PAGE });
    const config = (fn: typeof clientBuild) => {
      const config = fn(root, { write: false });
      config.configFile = false;
      config.logLevel = "silent";
      config.resolve = SOURCES;
      config.build!.rollupOptions = { ...config.build!.rollupOptions, external: ["@expressive/web", "@expressive/web/server"], output: { entryFileNames: "index.js" } };
      return config;
    };

    await build(config(clientBuild));
    const out: any = await build(config(serverBuild));

    expect((Array.isArray(out) ? out[0] : out).output.map((o: any) => o.fileName)).toEqual(["index.js", "package.json"]);
  });

  it("will not build the node service before the client", async () => {
    const config = serverBuild(project({ "app/index.tsx": PAGE }), { write: false });
    config.configFile = false;
    config.logLevel = "silent";
    config.resolve = SOURCES;

    await expect(build(config)).rejects.toThrow("run the client build first");
  });

  it("builds the node service with index.ts as its settings, listening over /node, and fails a host there", async () => {
    const { server } = await buildBoth({ "app/index.tsx": PAGE, "index.ts": "export default { port: 4000 };" });

    expect(server).toMatch(/import \{ compose \} from "@expressive\/web\/server"/);
    expect(server).toMatch(/createServer\(\w+\)\.listen\(port/);
    expect(server).toMatch(/toNode\(\(request\) => \w+\(request, \w+\(\)\)\)/);
    expect(server).not.toContain("@expressive/rpc");
    expect(server).toMatch(/import \{ env \} from "@expressive\/web"/);
    expect(server).toMatch(/port: 4(000|e3)/);
    expect(server).toContain('new URL("../client/", import.meta.url)');
    await expect(buildBoth({ "app/index.tsx": PAGE, "index.ts": "export default { host: () => ({}) };" })).rejects.toThrow("`host` became server.ts beside index.ts");
  });

  it("builds a static site with a bundled entry and no dev script", async () => {
    const root = project({ "app.tsx": "export default () => <h1>hi</h1>" });
    const out = await build({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [expressive()],
      resolve: SOURCES,
      build: { write: false, outDir: "dist/client" },
    });
    const { output } = Array.isArray(out) ? out[0] : (out as { output: any[] });
    const html = output.find((o: any) => o.fileName === "index.html")?.source as string;

    expect(html).toContain('<div id="root"></div>');
    expect(html).toMatch(/<script type="module" crossorigin src="\/assets\/index-[^"]+\.js"><\/script>/);
    expect(html).not.toContain(".expressive/main.tsx");
  });

  it("builds from a project's own index.html", async () => {
    const root = project({ "app.tsx": "export default () => <h1>hi</h1>", "index.html": "<html><head><title>Mine</title></head><body></body></html>" });
    const out = await build({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [expressive()],
      resolve: SOURCES,
      build: { write: false, outDir: "dist/client" },
    });
    const { output } = Array.isArray(out) ? out[0] : (out as { output: any[] });
    const html = output.find((o: any) => o.fileName === "index.html")?.source as string;

    expect(html).toContain("<title>Mine</title>");
    expect(html).toContain('<div id="root"></div>');
    expect(html).toMatch(/<script type="module" crossorigin src="\/assets\/index-[^"]+\.js"><\/script>/);
  });

  it("will serve the prerender entry, listing static paths and the modules with static paths()", async () => {
    const server = await serve(project({
      "app/index.tsx": PAGE,
      "app/(about).tsx": PAGE,
      "app/(blog)/[slug].tsx": `import { Route } from "@expressive/dev"; export default class Blog extends Route { slug = ""; static paths() { return []; } }`,
    }));

    const entry = await server.pluginContainer.load(join(server.config.root, ".expressive/prerender.tsx"));
    const code = typeof entry == "string" ? entry : entry!.code;

    expect(code).toContain(`import * as routes from "./routes.tsx";`);
    expect(code).toContain(`import p0 from "../app/(blog)/[slug].tsx";`);
    expect(code).toContain(`const found = ["/","/about"];`);
    expect(code).not.toContain("app/index.tsx");
    expect(await server.transformRequest("/.expressive/prerender.tsx")).toBeTruthy();
  });

  it("will serve a single-file prerender entry", async () => {
    const server = await serve(project({ "app.tsx": "export default () => <h1>hi</h1>" }));
    const entry = await server.pluginContainer.load(join(server.config.root, ".expressive/prerender.tsx"));
    const code = typeof entry == "string" ? entry : entry!.code;

    expect(code).toContain(`import App from "../app.tsx";`);
    expect(code).toContain("for (const list of [])");
  });

  it("will resolve the generated call module's rpc import from this package, for an app that doesn't install it", async () => {
    const root = project({ "app.tsx": "export default () => null" });
    const host = expressive();
    await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [host] }, "build");
    const resolve = vi.fn(async (id: string) => ({ id: `own:${id}` }));
    const hook = host[0].resolveId as (this: unknown, id: string, importer: string, options: object) => Promise<unknown>;
    const at = (file: string) => join(realpathSync(root), ".expressive", file);

    expect(await hook.call({ resolve }, "@expressive/rpc", at("call.ts"), {})).toEqual({ id: "own:@expressive/rpc" });
    expect(resolve.mock.calls.map(([id, from, options]: any[]) => [id, /plugin\.ts$/.test(from), options])).toEqual([
      ["@expressive/rpc", true, { skipSelf: true }],
    ]);
  });

  it("will include rpc and the rest of dev's own dependencies for pre-bundling through dev", async () => {
    const root = project({ "app.tsx": "export default () => null" });
    const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [expressive()] }, "serve");

    expect(config.optimizeDeps.include).toEqual(expect.arrayContaining(["@expressive/web", "@expressive/web > @expressive/dev > @expressive/rpc"]));
    expect(config.optimizeDeps.include).not.toContain("@expressive/rpc");
  });

  it("will find what a page loads before it opens, without a tsconfig", async () => {
    const root = project({
      "web/app.tsx": "export default () => null",
      "web/package.json": JSON.stringify({ dependencies: { "@acme/data": "1", "@acme/gone": "1" }, devDependencies: { "@acme/plain": "1" } }),
      "node_modules/@acme/data/package.json": JSON.stringify({ exports: { ".": "./index.js", "./rpc-runtime": "./rpc.js", "./sub/rpc-runtime": "./sub.js" } }),
      "node_modules/@acme/plain/package.json": "{}",
    });
    const config = await resolveConfig({ root: join(root, "web"), configFile: false, logLevel: "silent", plugins: [expressive()] }, "serve");

    expect(config.optimizeDeps.include?.filter(id => id.startsWith("@acme/"))).toEqual(["@acme/data/rpc-runtime", "@acme/data/sub/rpc-runtime"]);
    expect(config.optimizeDeps.rolldownOptions?.transform?.jsx).toEqual({ runtime: "automatic", importSource: "@expressive/web" });
  });

  it("will serve the prerender build a call module that stops at the server", async () => {
    const root = project({ "app/index.tsx": PAGE });
    const host = expressive();
    await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [host], build: { rollupOptions: { input: "/.expressive/prerender.tsx" } } }, "build");
    const load = host[0].load as (this: unknown, id: string, options?: object) => Promise<unknown>;

    expect(await load.call({}, join(realpathSync(root), ".expressive/call.ts"))).toContain("Remote calls do not run at build.");
  });

  it("will serve api/ alone with no platform, and stop on a project with pages", async () => {
    const server = await serve(project({ "api/(count).ts": `import { Model } from "@expressive/mvc"; class Count extends Model { at = 1 } export const GET = () => ({ at: Count.new().at });` }), host());

    await server.listen(0);
    expect(await (await fetch(new URL("/api/count", server.resolvedUrls!.local[0]))).json()).toEqual({ at: 1 });
    expect(server.config.oxc).not.toHaveProperty("jsx.importSource");

    await expect(serve(project({ "app/index.tsx": PAGE }), host())).rejects.toThrow("Found app/ but no package to show its pages - install @expressive/web, and take expressive() from @expressive/web/vite.");
    await expect(serve(project({ "src/app.tsx": PAGE }), command(true))).rejects.toThrow(/^Found src\/app\.tsx but no package to show its pages - install @expressive\/web\.$/);
  });

  it("will leave OPTIONS and CORS headers to the app, unless Vite's cors is set", async () => {
    const root = project({ "api/(count).ts": `export const GET = () => 1; export const OPTIONS = () => new Response("mine");` });
    const headers = { origin: "http://localhost:1", "access-control-request-method": "GET" };
    const answers = async (before?: Plugin) => {
      const server = await serve(root, [before, host()]);

      await server.listen(0);

      const url = new URL("/api/count", server.resolvedUrls!.local[0]);
      const [options, get] = await Promise.all([fetch(url, { method: "OPTIONS", headers }), fetch(url, { headers })]);

      return [options.status, await options.text(), get.headers.get("access-control-allow-origin")];
    };

    expect(await answers()).toEqual([200, "mine", null]);
    expect(await answers({ name: "cors", enforce: "pre", config: () => ({ server: { cors: true } }) })).toEqual([204, "", "*"]);
  });

  it("will patch classes in the client alone, whoever adds the plugin", async () => {
    class Patched extends Native {
      plugins = () => [[hot()]];
    }

    for (const plugins of [host(), host(Patched), [host(), hot()]]) {
      const { environments } = await serve(project({ "api/count.ts": `import { Model } from "@expressive/mvc"; export class Count extends Model {}`, "lib/seen.ts": `import { Model } from "@expressive/mvc"; export class Seen extends Model {}` }), plugins);

      expect((await environments.ssr.transformRequest("/api/count.ts"))?.code).not.toContain("{ Count });");
      expect((await environments.client.transformRequest("/lib/seen.ts"))?.code).toContain("{ Seen });");
    }
  });

  it("will serve a platform's own names, and no address as a page where it has none", async () => {
    const files = { "app/index.tsx": "export default () => null", "index.ts": `export default { target: "fetch" };` };
    const native = () => expressive(Native)[0] as Plugin;
    const root = project({ ...files, "server.ts": "" });
    const load = async (command: "serve" | "build") => {
      const plugin = native();
      const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [plugin] }, command);
      const read = (id: string) => (plugin.load as (this: unknown, id: string) => Promise<string>).call({}, join(realpathSync(root), ".expressive", id));

      return { config, plugin, read };
    };
    const { config, plugin, read } = await load("build");

    expect(await read("main.tsx")).toContain(`import { start } from "@acme/native/client";`);
    expect(await read("routes.tsx")).toContain(`import { NotFound, Route, Router } from "@acme/native";`);
    expect(await read("prerender.tsx")).toContain(`import { render } from "@acme/native/render";`);
    expect(await read("call.ts")).toContain(`import("@acme/native")`);
    expect(await read("app.ts")).toContain(`import { compose } from "@acme/native/server";`);
    expect(await read("local.ts")).toContain(`import { env } from "@acme/native";`);
    expect(config.build.rollupOptions.input).toBe("/.expressive/main.tsx");
    expect(config.environments.ssr.resolve.external).toContain("@acme/native");

    const error = vi.fn((message: string) => Promise.reject(new Error(message)));
    const resolveId = plugin.resolveId as (this: unknown, id: string, importer?: string, options?: object) => Promise<unknown>;

    await expect(resolveId.call({ error }, "@acme/native/fetch", undefined, {})).rejects.toThrow("Client code imports @acme/native/fetch");
    expect(await resolveId.call({ error, resolve: async () => null }, join(realpathSync(root), "index.html"), undefined, {})).toBeFalsy();

    const dev = await load("serve");

    expect(dev.config.optimizeDeps.include).toEqual(expect.arrayContaining(["@acme/native/client", "@acme/native/jsx-runtime", "@acme/native > @expressive/dev > @expressive/rpc"]));

    const server = await serve(project(files), native());

    await server.listen(0);
    expect((await fetch(server.resolvedUrls!.local[0], { headers: { accept: "text/html" } })).status).toBe(404);
  });

  it("will send what a platform makes of a page, once the gates and handle ran, with the route's status", async () => {
    const page = vi.fn(async (url: string) => new Response(`{"open":"${url}"}`, { status: 202, headers: { "content-type": "application/x-page", vary: "cookie" } }));

    class Other extends Native {
      page = page;
    }

    const at = async (files: Record<string, string>) => {
      const server = await serve(project({ "app/index.tsx": "export default () => null", ...files }), expressive(Other));

      await server.listen(0);
      return async (path: string, accept = "text/html") => {
        const reply = await fetch(new URL(path, server.resolvedUrls!.local[0]), { headers: { accept } });
        return [reply.status, reply.headers.get("content-type"), reply.headers.get("vary"), await reply.text()];
      };
    };

    const plain = await at({});

    expect(await plain("/?a=1")).toEqual([200, "application/x-page", "cookie, accept", `{"open":"/?a=1"}`]);
    expect(await plain("/nope")).toEqual([404, "application/x-page", "cookie, accept", `{"open":"/nope"}`]);

    page.mockClear();

    const handled = await at({
      "index.ts": `export default { async handle({ request, next }) { if (request.url.endsWith("/")) return new Response("no", { status: 403 }); const reply = await next(); return new Response("<" + await reply.text() + ">", reply); } };`,
      "api/(gate).ts": "",
      "app/_secret.ts": "export async function secret() {}",
    });

    expect((await handled("/"))[0]).toBe(403);
    expect((await handled("/app/_secret.ts?raw"))[0]).toBe(404);
    expect(page).not.toHaveBeenCalled();
    expect(await handled("/nope")).toEqual([404, "application/x-page", "cookie, accept", `<{"open":"/nope"}>`]);
  });

  it("will render what surrounds every page for a platform's page, again once an edit reaches it", { timeout: 30_000 }, async () => {
    const layout = (title: string) => `import { Route } from "@expressive/dev"; import { title } from "../title"; export default class Site extends Route { Frame(props) { ${title}; return <html><head><title>{title}</title></head><body>{props.children}</body></html>; } }`;
    const root = project({ "app/index.tsx": layout(""), "title.ts": `export const title = "One";` });
    const seen = vi.fn(async (_: string, document: () => Promise<any>) => new Response(await document().then(({ head }) => head, error => error.message)));

    class Other extends Web {
      page = seen;
    }

    const server = await serve(root, expressive(Other));

    await server.listen(0);

    const open = async () => (await fetch(server.resolvedUrls!.local[0], { headers: { accept: "text/html" } })).text();

    expect([await open(), await open()]).toEqual(["<title>One</title>", "<title>One</title>"]);

    const [first, second] = await Promise.all(seen.mock.calls.map(([, document]) => document()));

    expect(first).toBe(second);

    const edit = (file: string, source: string) => {
      writeFileSync(join(root, file), source);
      server.watcher.emit("change", join(server.config.root, file));
    };

    edit("title.ts", `export const title = "Two";`);
    await vi.waitFor(async () => expect(await open()).toBe("<title>Two</title>"), { timeout: 5000 });
    edit("app/index.tsx", layout(`throw new Error("broke")`));
    await vi.waitFor(async () => expect(await open()).toBe("broke"), { timeout: 5000 });
    edit("app/index.tsx", layout(""));
    await vi.waitFor(async () => expect(await open()).toBe("<title>Two</title>"), { timeout: 5000 });

    edit("app/index.tsx", `export default () => <html><head><title>Page</title></head></html>;`);
    await vi.waitFor(async () => expect(await open()).toBe("<title>Page</title>"), { timeout: 5000 });
    writeFileSync(join(root, "app/(about).tsx"), PAGE);
    server.watcher.emit("add", join(server.config.root, "app/(about).tsx"));
    await vi.waitFor(async () => expect(await open()).toContain("undefined"), { timeout: 5000 });
  });

  it("will create a platform with its plugins from a Vite config, giving way to the command's", async () => {
    const closed = vi.fn();
    const applied = vi.fn(() => true);

    class Mine extends Native {
      plugins = () => [{ name: "dev", apply: "serve" as const }, [{ name: "build", apply: "build" as const }], Promise.resolve({ name: "either", apply: applied })];
      protected new() {
        return closed;
      }
    }

    const root = project({ "api/a.ts": "" });
    const names = async (command: "serve" | "build", ...plugins: PluginOption[]) =>
      (await resolveConfig({ root, configFile: false, logLevel: "silent", plugins }, command)).plugins.map(({ name }) => name).filter(name => /^(expressive|dev|build|either)$/.test(name));

    expect(await names("serve", expressive(Mine))).toEqual(["expressive", "dev", "either"]);
    expect(await names("build", expressive(Mine))).toEqual(["expressive", "build", "either"]);
    expect(applied).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ command: "build" }));
    expect(await names("serve", expressive(Mine), expressive(), ...command(true, undefined, Native.new()))).toEqual(["expressive"]);

    expect(closed).toHaveBeenCalledOnce();
    closed.mockClear();

    const [host] = expressive(Mine) as [Plugin];

    (host.closeServer as Function)({ reason: "restart" });
    expect(closed).toHaveBeenCalledOnce();
  });

  it("will read route modules with a platform's plugins in a build, and in dev after a restart", { timeout: 30_000 }, async () => {
    class Titles {
      name = "titles";
      apply = () => true;
      resolveId(id: string) {
        if (id === "virtual:title") return "\0" + id;
      }
      load(id: string) {
        if (id === "\0virtual:title") return `export const title = "Titled";`;
      }
    }

    class Mine extends Web {
      plugins() {
        return [...super.plugins(), new Titles() as Plugin];
      }
    }

    const mine = Mine.new();
    const root = project({
      "vite.config.mjs": `globalThis.configLoads = (globalThis.configLoads ?? 0) + 1; globalThis.commanded = []; const apply = ({ plugins }) => { globalThis.commanded.push(plugins.some(plugin => Symbol.for("@expressive/dev#command") in plugin)); return false; }; export default { logLevel: "silent", plugins: [{ name: "mine", apply }], resolve: { alias: [${(SOURCES.alias as any[]).map(({ find, replacement }) => `{ find: ${find}, replacement: ${JSON.stringify(replacement)} }`).join(", ")}] } };`,
      "app/index.tsx": ROUTED("Home"),
      "app/(page).tsx": `import { title } from "virtual:title"; import { Route } from "@expressive/dev"; export default class Page extends Route { label = title; Index() { return <h1>{title}</h1>; } }`,
    });

    await runBuild(root, {}, mine);
    expect(readFileSync(join(root, "dist/client/page/index.html"), "utf8")).toContain("<h1>Titled</h1>");
    expect(new Set((globalThis as any).commanded)).toEqual(new Set([true]));

    const server = await createServer({ root, configFile: join(root, "vite.config.mjs"), plugins: command(true, undefined, mine), optimizeDeps: { noDiscovery: true, include: [] }, server: { port: 0, watch: null } });
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;

    servers.push(server);
    await server.listen();
    expect(await routes()).toContain('"Titled"');
    await server.restart();

    const loads = (globalThis as any).configLoads;

    expect(await routes()).toContain('"Titled"');
    expect((globalThis as any).configLoads).toBe(loads);
  });

  it("will build, prerender and serve with a platform's package where the app can't resolve this one", { timeout: 30_000 }, async () => {
    const alias = [{ find: /^@acme\/web(?=\/|$)/, replacement: `${PACKAGES}web/src` }, { find: /^@expressive\/web(?=\/|$)/, replacement: "/not-installed" }, ...(SOURCES.alias as object[])];
    class Acme extends Web {
      name = "@acme/web";
    }

    const root = project({
      "vite.config.mjs": `export default { logLevel: "silent", resolve: { alias: [${alias.map(({ find, replacement }: any) => `{ find: ${find}, replacement: ${JSON.stringify(replacement)} }`).join(", ")}] } };`,
      "app/index.tsx": `import { Route } from "@acme/web"; export default class Home extends Route { Index() { return <h1>home</h1>; } }`,
      "app/(about).tsx": `import { sum } from "../api/sum"; export default () => <h2 onClick={sum}>about</h2>;`,
      "api/sum.ts": "export async function sum() { return 3; }",
    });
    const read = (path: string) => readFileSync(join(root, "dist", path), "utf8");

    await runBuild(root, {}, Acme.new());

    expect(read("client/index.html")).toContain("<h1>home</h1>");
    expect(read("client/about/index.html")).toContain("<h2>about</h2>");
    expect(read("server/index.js")).toContain(`import("@acme/web/server")`);
    expect(read("server/app.js")).not.toContain("not-installed");

    const server = await serve(root, expressive(Acme)[0] as Plugin, { alias } as InlineConfig["resolve"]);

    expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).not.toMatch(/not-installed|@expressive\/dev"/);
    expect((await server.transformRequest("/app/index.tsx"))?.code).toMatch(/web\/src\/jsx-dev-runtime/);
  });

  it("will serve a call module that fills params from the page as called, rejecting a call with them outside a page, its remote sending through that call, and rpc's own with no app/", async () => {
    const root = project({ "app/index.tsx": PAGE });
    const [host] = expressive();
    await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [host] }, "serve");
    const load = (plugin: Plugin, at = root) => (plugin.load as (this: unknown, id: string) => Promise<string>).call({}, join(realpathSync(at), ".expressive/call.ts"));
    const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [host] }, "build");
    const worker = (await config.worker.plugins([])).plugins.find(({ name }) => name === "expressive:worker")!;
    const [plain] = expressive();
    const single = project({ "app.tsx": PAGE });

    const lone = (await (await resolveConfig({ root: single, configFile: false, logLevel: "silent", plugins: [plain] }, "build")).worker.plugins([])).plugins.find(({ name }) => name === "expressive:worker")!;
    symlinkSync(join(import.meta.dirname, "../../../../node_modules"), join(root, "node_modules"));
    writeFileSync(join(root, "call.mjs"), await load(host));
    writeFileSync(join(root, "worker.mjs"), await load(worker));

    const { call, clientFor } = await import(/* @vite-ignore */ join(root, "call.mjs"));
    const { call: fromWorker, clientFor: workerClientFor } = await import(/* @vite-ignore */ join(root, "worker.mjs"));

    class Table {
      static client(link: object, send: unknown) {
        return { made: this, ...link, send };
      }
    }

    const Note = clientFor(Table, "/order/:id", "Note");
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    const page = { document: {}, location: { pathname: "/order", href: "http://localhost/order" } };
    const refused = "total() is served at /order/:id/total, its params filled from the page that calls it - only a page has them; call it from one.";

    try {
      expect([await load(plain, single), await load(lone, single)]).toEqual([`export { call, define, clientFor } from "@expressive/rpc";\n`, `export { call, define, clientFor } from "@expressive/rpc";\n`]);
      expect(Note).toMatchObject({ made: Table, address: "/order/:id/note", name: "Note" });
      expect(() => clientFor(class Bare {}, "/order", "Note")).toThrow("Note: its base Bare has no static client().");
      await expect(Note.send({ add: 1 })).rejects.toThrow("note() is served at /order/:id/note, its params filled from the page that calls it - only a page has them; call it from one.");
      await expect(workerClientFor(Table, "/order/:id", "Note").send({})).rejects.toThrow("note() is served at /order/:id/note");
      expect(await load(worker)).not.toContain("@expressive/dev");
      await expect(call("/order/:id", "total")).rejects.toThrow(refused);
      await expect(fromWorker("/order/:id", "total")).rejects.toThrow(refused);
      Object.assign(globalThis, page);

      const pending = call("/order/:id", "total");

      expect(pending).toBeInstanceOf(Promise);
      await expect(pending).rejects.toThrow("total() is served at /order/:id/total, and /order has no id to fill it from - call it from a page under /order/:id.");
      page.location.pathname = "/order/7";

      const archived = call("/order/:id", "archive");

      page.location.pathname = "/order/8";
      await archived;
      await call("/admin", "save");
      await fromWorker("/admin", "save");
      await Note.send({ add: 1 });
      await workerClientFor(Table, "/admin", "Note").send(2);
      expect(sent.mock.calls.map(([url, init]) => [url, init!.body])).toEqual([["/order/7/archive", undefined], ["/admin/save", undefined], ["/admin/save", undefined], ["/order/8/note", '[{"add":1}]'], ["/admin/note", "[2]"]]);
    } finally {
      for (const key of Object.keys(page)) delete (globalThis as Record<string, unknown>)[key];
      sent.mockRestore();
    }
  });

  it("will throw if config is read before the dev server runs", async () => {
    await expect(expressive()[0].api!.config()).rejects.toThrow("The dev server is not running.");
  });

  it("will read no config without index.ts, or one without a default", async () => {
    const host = expressive();
    await serve(project({ "app/index.tsx": PAGE }), host);
    expect(await host[0].api!.config()).toEqual({});

    const other = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export const port = 1;" }), other);
    expect(await other[0].api!.config()).toEqual({});
  });

  const DEV = `import settings from "./index";\n(settings as any).env = () => ({});\nexport default settings;\n`;

  it("will read index.dev.ts in place of index.ts, with or without one", async () => {
    const host = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default { port: 0 };", "index.dev.ts": DEV }), host);

    expect(await host[0].api!.config()).toEqual({ port: 0, env: expect.any(Function) });
    expect(await host[0].api!.config()).toEqual({ port: 0, env: expect.any(Function) });

    const alone = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.dev.ts": "export default { port: 2, env: () => ({}) };" }), alone);
    expect(await alone[0].api!.config()).toEqual({ port: 2, env: expect.any(Function) });

    const bare = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default { port: 0 };", "index.dev.ts": "export const port = 1;" }), bare);
    await expect(bare[0].api!.config()).rejects.toThrow("index.dev.ts: no default export");

    const wrong = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.dev.ts": "export default { env: { DB: 1 } };" }), wrong);
    await expect(wrong[0].api!.config()).rejects.toThrow("index.dev.ts: `env` is a function returning the bindings");
  });

  it("will refuse env set in index.ts, and a bindings export in index.dev.ts, pointing at index.dev.ts", async () => {
    const misplaced = expressive();
    const bindings = expressive();
    const number = expressive();

    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default { env: () => ({}) };", "index.dev.ts": `export { default } from "./index.ts";` }), misplaced);
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default {};", "index.dev.ts": `export const bindings = 1; export default {};` }), bindings);
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default 1;", "index.dev.ts": `export default {};` }), number);

    await expect(misplaced[0].api!.config()).rejects.toThrow("index.ts: `env` is set in index.dev.ts, never index.ts.");
    await expect(bindings[0].api!.config()).rejects.toThrow("index.dev.ts: `bindings` became `settings.env`, set in index.dev.ts.");
    await expect(number[0].api!.config()).rejects.toThrow("index.ts: the default export is not config({ ... }).");
  });

  it("will switch to index.dev.ts when it is added, and back when it is removed, with hot reload or without", async () => {
    for (const hot of [true, false]) {
      const plugins = expressive();
      const root = project({ "app/index.tsx": PAGE, "index.ts": "export default { port: 0 };" });
      await serve(root, hot ? plugins : plugins[0]);

      const config = () => plugins[0].api!.config();

      expect(await config()).toEqual({ port: 0 });

      writeFileSync(join(root, "index.dev.ts"), DEV);
      expect(await config()).toEqual({ port: 0, env: expect.any(Function) });

      rmSync(join(root, "index.dev.ts"));
      expect(await config()).toEqual({ port: 0 });
    }
  });

  const SEEN = "export default { handle: ({ env }: any) => { const g = globalThis as any; const same = g.seenEnv === env; g.seenEnv = env; return Response.json({ db: env.DB, name: env.DEV_NAME, calls: g.envCalls, same }); } };";

  it("will bind env() under process.env and .env in dev, once per server and again after a throw", async () => {
    (globalThis as any).envCalls = 0;
    vi.stubEnv("DEV_NAME", "process");
    const root = project({
      "app/index.tsx": PAGE,
      "index.ts": SEEN,
      "index.dev.ts": `
        import settings from "./index";
        (settings as any).env = async () => {
          if (++(globalThis as any).envCalls === 1) throw new Error("not yet");
          return { DB: "local", DEV_NAME: "bound" };
        };
        export default settings;
      `,
    });
    const server = await serve(root);
    const error = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
    await server.listen(0);
    const get = () => fetch(new URL("/", server.resolvedUrls!.local[0]));

    expect((await get()).status).toBe(500);
    expect(await (await get()).json()).toEqual({ db: "local", name: "process", calls: 2, same: false });
    expect(await (await get()).json()).toEqual({ db: "local", name: "process", calls: 2, same: true });

    for (const files of [{ "index.ts": SEEN } as Record<string, string>, { "index.ts": SEEN, "index.dev.ts": `import settings from "./index"; (settings as any).env = () => null; export default settings;` }]) {
      const other = await serve(project({ "app/index.tsx": PAGE, ...files }));
      await other.listen(0);
      const at = new URL("/", other.resolvedUrls!.local[0]);

      expect(await (await fetch(at)).json()).toMatchObject({ name: "process", same: false });
      expect(await (await fetch(at)).json()).toMatchObject({ name: "process", same: true });
    }

    error.mockRestore();
    vi.unstubAllEnvs();
    delete (globalThis as any).envCalls;
    delete (globalThis as any).seenEnv;
  });

  it("will resolve the working directory as the root by default", async () => {
    const [host] = expressive() as any;
    await expect(host.config({}, { command: "serve", mode: "development" })).rejects.toThrow("Missing app.tsx");
  });

  it("will serve a project's own index.html as the shell", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE, "index.html": "<html><body><p>mine</p></body></html>" }));
    await server.listen(0);

    const page = await fetch(new URL("/", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });
    const unknown = await fetch(new URL("/nope", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });
    const html = await page.text();

    expect(html).toContain("<p>mine</p>");
    expect(html).toContain('<div id="root"></div>');
    expect([page.status, unknown.status]).toEqual([200, 404]);
    expect(await unknown.text()).toContain("<p>mine</p>");
  });

  it("will resolve a shell's relative links from the root on a nested path", async () => {
    const shell = `<html><head><link rel="stylesheet" href="./src/x.css"></head><body></body></html>`;

    for (const files of [{}, { "index.ts": "export default {};" }] as Record<string, string>[]) {
      const server = await serve(project({ "app/index.tsx": PAGE, "index.html": shell, "src/x.css": "p {}", ...files }));
      await server.listen(0);

      const page = await fetch(new URL("/a/b", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });

      expect(await page.text()).toContain('href="/src/x.css"');
    }
  });

  it("will serve a public/ folder's index.html for its path without handle", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE, "public/map/index.html": "map" }));
    await server.listen(0);
    const at = (path: string, method = "GET") => fetch(new URL(path, server.resolvedUrls!.local[0]), { method, headers: { accept: "text/html" } });

    expect(await (await at("/map/")).text()).toBe("map");
    expect(await (await at("/map")).text()).toBe("map");
    expect((await at("/map/", "HEAD")).status).toBe(200);
    expect((await at("/nope")).status).toBe(404);
  });

  it("will answer every navigation with the shell as 200 in a single-file project", async () => {
    const server = await serve(project({ "app.tsx": "export default () => null" }));
    await server.listen(0);

    const page = await fetch(new URL("/deep/link", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });

    expect([page.status, page.headers.get("vary")]).toEqual([200, "accept"]);
  });

  it("will leave requests that are not for a page to Vite", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE }));
    await server.listen(0);

    const res = await fetch(new URL("/missing.json", server.resolvedUrls!.local[0]), { headers: { accept: "application/json" } });

    expect(res.status).toBe(404);
  });

  it("will pass a shell that fails to transform to Vite's error handler", async () => {
    const boom = { name: "boom", transformIndexHtml() { throw new Error("boom"); } };
    const server = await createServer({
      root: project({ "app/index.tsx": PAGE }),
      configFile: false,
      logLevel: "silent",
      plugins: [expressive(), boom],
      resolve: SOURCES,
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    servers.push(server);
    await server.listen(0);

    const res = await fetch(new URL("/", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });

    expect(res.status).toBe(500);
  });

  it("will resolve a remote-named import outside app/ as usual", async () => {
    const server = await serve(project({ "app.tsx": "import { x } from './remote'; export default () => x", "remote.ts": "export const x = 1;" }));

    const app = await server.transformRequest("/app.tsx");

    expect(app?.code).toContain("/remote.ts");
  });

  it("will see a file added at the project root in a project without api/", async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE }));
    const server = await createServer({ root, configFile: false, logLevel: "silent", plugins: [expressive()], resolve: SOURCES, optimizeDeps: { noDiscovery: true, include: [] } });
    const added: string[] = [];
    let n = 0;

    servers.push(server);
    server.watcher.on("add", file => added.push(file));

    await vi.waitFor(() => {
      writeFileSync(join(root, `added-${++n}.ts`), "");
      expect(added).not.toEqual([]);
    }, { timeout: 3000, interval: 200 });
  });

  it("will reload the page when a file under app/ is added or removed", async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE }));
    const server = await serve(root);
    const sent: unknown[] = [];
    server.ws.send = ((payload: unknown) => void sent.push(payload)) as any;

    writeFileSync(join(root, "app/(about).tsx"), PAGE);
    server.watcher.emit("add", join(root, "app/(about).tsx"));
    expect(sent).toEqual([{ type: "full-reload" }]);
    await server.transformRequest("/.expressive/routes.tsx");
    rmSync(join(root, "app/(about).tsx"));
    server.watcher.emit("unlink", join(root, "app/(about).tsx"));
    server.watcher.emit("add", join(root, "elsewhere.ts"));

    await vi.waitFor(() => expect(sent).toEqual([{ type: "full-reload" }, { type: "full-reload" }]), { timeout: 15_000 });
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(sent).toHaveLength(2);
  });

  it("will regenerate routes once a file outside app/ that broke generation is fixed", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "lib/name.ts": `export const name = "one";`,
      "app/(a).tsx": `import { Route } from "@expressive/dev"; import { name } from "../lib/name"; export default class A extends Route { label = name; }`,
    }));
    const server = await serve(root);
    const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;
    const edit = (source: string) => {
      writeFileSync(join(root, "lib/name.ts"), source);
      server.watcher.emit("change", join(root, "lib/name.ts"));
    };

    expect(await routes()).toContain('label: "one"');

    edit(`throw new Error("boom"); export const name = "x";`);
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.stringContaining("boom")), { timeout: 15_000 });

    edit(`export const name = "three";`);
    await vi.waitFor(async () => expect(await routes()).toContain('label: "three"'), { timeout: 15_000 });
  });

  it("will run a class and what binds it again together", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "data/one.ts": `export class One { static label = "one"; }`,
      "data/two.ts": `export class Two { static bound = false; }`,
      "data/bound.ts": `import { One } from "./one"; import { Two } from "./two"; if (Two.bound) throw new Error("Two is bound"); Two.bound = true; export { One };`,
      "app/(a).tsx": `import { Route } from "@expressive/dev"; import { One } from "../data/bound"; export default class A extends Route { label = One.label; }`,
    }));
    const server = await serve(root);
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;

    expect(await routes()).toContain('label: "one"');

    writeFileSync(join(root, "data/one.ts"), `export class One { static label = "two"; }`);
    server.watcher.emit("change", join(root, "data/one.ts"));
    await vi.waitFor(async () => expect(await routes()).toContain('label: "two"'), { timeout: 15_000 });
  });

  it("will leave a page be as a server module it imports is edited, unless its calls change", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "api/orders.ts": `export async function list() { return "one"; }`,
      "lib/orders.ts": `import { list } from "../api/orders"; export const load = () => list(); import.meta.hot.accept();`,
    }));
    const handled = new Set<string>();
    const server = await serve(root, expressive(), SOURCES, [{ name: "handled", hotUpdate: { order: "post", handler() { handled.add(this.environment.name); } } }]);
    const client = server.environments.client;
    const sent: { type: string }[] = [];

    const logged = vi.spyOn(client.logger, "error").mockImplementation(() => {});
    client.hot.send = ((payload: { type: string }) => void sent.push(payload)) as any;
    await server.listen(0);
    await client.transformRequest("/lib/orders.ts");
    await client.transformRequest("/api/orders.ts");

    const edit = async (file: string, source: string) => {
      sent.length = 0;
      handled.clear();
      writeFileSync(join(root, file), source);
      server.watcher.emit("change", join(root, file));
      await vi.waitFor(() => expect([...handled].sort()).toEqual(Object.keys(server.environments).sort()), { timeout: 15_000 });
      await new Promise(resolve => setTimeout(resolve, 400));

      return sent.map(({ type }) => type);
    };

    expect(await edit("api/orders.ts", `export async function list() { return "two"; }`)).toEqual([]);
    expect(await edit("api/orders.ts", `export async function = list() {}`)).toEqual([]);
    expect(logged.mock.calls.flat()).toContainEqual(expect.stringContaining("api/orders.ts no longer loads"));
    expect(await edit("api/orders.ts", `export async function list() { return "three"; }`)).toEqual([]);
    expect(await edit("api/orders.ts", `export async function list() {} export async function more() {}`)).toEqual(["update"]);
    expect(await edit("lib/orders.ts", `export const load = 1; import.meta.hot.accept();`)).toEqual(["update"]);
  });

  it("will regenerate routes once a server module a route imports exports another class", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "api/orders.ts": `export async function list() {}`,
      "app/(a).tsx": `import { Route } from "@expressive/dev"; import * as orders from "../api/orders"; export default class A extends Route { label = Object.keys(orders).sort().join(); }`,
    }));
    const server = await serve(root);
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;
    const edit = (source: string) => {
      writeFileSync(join(root, "api/orders.ts"), source);
      server.watcher.emit("change", join(root, "api/orders.ts"));
    };

    expect(await routes()).toContain('label: "default"');

    edit(`export class Late extends Error {} export async function list() {}`);
    await vi.waitFor(async () => expect(await routes()).toContain('label: "Late,default"'), { timeout: 15_000 });

    edit(`export async function list() {}`);
    await vi.waitFor(async () => expect(await routes()).toContain('label: "default"'), { timeout: 15_000 });
  });

  it("will regenerate routes on edits where hot updates are off", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE, "app/(a).tsx": ROUTED("a"), "app/(b).tsx": PAGE }));
    const server = await createServer({ root, configFile: false, logLevel: "silent", plugins: [expressive()], resolve: SOURCES, optimizeDeps: { noDiscovery: true, include: [] }, server: { watch: null, hmr: false } });
    const sent: unknown[] = [];
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;

    servers.push(server);
    server.ws.send = ((payload: { triggeredBy?: string }) => void (payload.triggeredBy || sent.push(payload))) as any;

    expect(await routes()).toContain('label: "a"');

    writeFileSync(join(root, "app/(a).tsx"), ROUTED("edited"));
    server.watcher.emit("change", join(root, "app/(a).tsx"));
    server.watcher.emit("change", join(root, "elsewhere.ts"));
    await vi.waitFor(async () => expect(await routes()).toContain('label: "edited"'), { timeout: 15_000 });

    rmSync(join(root, "app/(b).tsx"));
    server.watcher.emit("unlink", join(root, "app/(b).tsx"));
    await vi.waitFor(async () => expect(await routes()).not.toContain("(b).tsx"), { timeout: 15_000 });
    expect(sent.filter(payload => (payload as { type: string }).type === "full-reload")).toHaveLength(2);

    writeFileSync(join(root, "app/(b).tsx"), PAGE);
    server.watcher.emit("add", join(root, "app/(b).tsx"));
    await vi.waitFor(async () => expect(await routes()).toContain("(b).tsx"), { timeout: 15_000 });
    expect(sent.filter(payload => (payload as { type: string }).type === "full-reload")).toHaveLength(3);
  });

  it("will see a server module's classes once it is added back where hot updates are off", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "api/orders.ts": `export class First extends Error {}`,
      "app/(a).tsx": `import { Route } from "@expressive/dev"; import * as orders from "../api/orders"; export default class A extends Route { label = Object.keys(orders).sort().join(); }`,
    }));
    const server = await createServer({ root, configFile: false, logLevel: "silent", plugins: [expressive()], resolve: SOURCES, optimizeDeps: { noDiscovery: true, include: [] }, server: { watch: null, hmr: false } });
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;

    servers.push(server);

    expect(await routes()).toContain('label: "First,default"');

    rmSync(join(root, "api/orders.ts"));
    server.watcher.emit("unlink", join(root, "api/orders.ts"));
    await vi.waitFor(async () => expect(await routes()).toContain('label: "default"'), { timeout: 15_000 });

    writeFileSync(join(root, "api/orders.ts"), `export class Back extends Error {}`);
    server.watcher.emit("add", join(root, "api/orders.ts"));
    await vi.waitFor(async () => expect(await routes()).toContain('label: "Back,default"'), { timeout: 15_000 });
  });

  it("will rescan page routes after a change under app/, and after a scan that failed", async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE }));
    const server = await serve(root);
    await server.listen(0);
    const status = async (path: string) => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } })).status;

    expect(await status("/about")).toBe(404);

    writeFileSync(join(root, "app/(about).tsx"), "export function Page( {");
    server.watcher.emit("add", join(root, "app/(about).tsx"));
    expect(await status("/about")).toBe(500);

    writeFileSync(join(root, "app/(about).tsx"), PAGE);
    expect(await status("/about")).toBe(200);
  });

  it("will reload the page when an edit changes the route tree", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "app/helper.ts": "export const x = 1;",
    }));
    const index = join(root, "app/index.tsx");
    const server = await serve(root);
    const sent: unknown[] = [];

    server.ws.send = ((payload: { triggeredBy?: string }) =>
      void (payload.triggeredBy || sent.push(payload))) as any;

    const edit = async (file: string, source: string) => {
      writeFileSync(file, source);
      server.watcher.emit("change", file);
      await new Promise(resolve => setTimeout(resolve, 50));
    };

    await edit(index, `${PAGE}\nexport const early = 1;`);
    await server.transformRequest("/.expressive/routes.tsx");
    await edit(index, PAGE.replace("hi", "ho"));
    await edit(index, `${PAGE}\nexport const paths = () => [];`);
    await edit(index, "export default function Page( {");
    await edit(join(root, "app/helper.ts"), "export const x = 2;");
    server.watcher.emit("change", join(root, "elsewhere.ts"));
    server.watcher.emit("add", join(root, "apps/(x).tsx"));
    server.watcher.emit("change", join(root, "apps/(x).tsx"));
    expect(sent).toEqual([]);

    writeFileSync(index, `import { Route } from "@expressive/dev"; export default class Home extends Route { Default() { return null; } }`);
    server.watcher.emit("change", index);

    await vi.waitFor(() => expect(sent).toEqual([{ type: "full-reload" }]), { timeout: 15_000 });
    expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).toContain("as: lost");

    server.watcher.emit("addDir", join(root, "app"));
    expect(sent).toHaveLength(2);
  });

  it("will generate routes in dev under the app's config - its plugins and define - with api/ and stylesheets stubbed", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "app/plain.css": "body { margin: 0; }",
      "api/room.ts": "throw new Error('server code ran');",
      "app/prefix.ts": `import "./(about)"; export const prefix = "";`,
      "app/(about).tsx": `import { Route } from "@expressive/dev"; import { prefix } from "./prefix"; import words from "virtual:words"; import { enter } from "../api/room"; import "./plain.css";
        export default class About extends Route { label = prefix + __LABEL__ + " " + words + " " + typeof enter; }`,
      "app/(other).tsx": `import { Route } from "@expressive/dev"; export default class Other extends Route { label = "other"; }`,
    }));
    const about = join(root, "app/(about).tsx");
    const server = await serve(root, expressive(), SOURCES, [{
      name: "app",
      config: () => ({ define: { __LABEL__: JSON.stringify("defined") } }),
      resolveId: id => (id === "virtual:words" ? "\0words" : undefined),
      load: id => (id === "\0words" ? "export default 'worded';" : undefined),
    }]);
    const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;

    expect(await routes()).toContain('label: "defined worded undefined"');

    writeFileSync(join(root, "app/prefix.ts"), `import "./(about)"; export const prefix = "edited";`);
    server.watcher.emit("change", join(root, "app/prefix.ts"));

    await vi.waitFor(async () => expect(await routes()).toContain('label: "editeddefined worded undefined"'), { timeout: 15_000 });

    writeFileSync(about, "export const x = window.x; export default () => null;");
    server.watcher.emit("change", about);

    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.stringContaining("window is not defined - keep browser globals out of module scope and field initialisers")), { timeout: 15_000 });
  });

  it("will regenerate routes when a file a route globs is added, changed or removed, or one a plugin watches changes", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "posts/a.md": "one",
      "words.txt": "worded",
      "app/(blog).tsx": `import { Route } from "@expressive/dev"; import words from "virtual:words";
        const posts = import.meta.glob("../posts/*.md", { eager: true, query: "?raw", import: "default" });
        export default class Blog extends Route { label = words + ":" + Object.entries(posts).map(([path, text]) => path.slice(9) + "=" + text).join(","); }`,
    }));
    const server = await serve(root, expressive(), SOURCES, [{
      name: "app",
      resolveId: id => (id === "virtual:words" ? "\0words" : undefined),
      load(id) {
        if (id !== "\0words") return;

        this.addWatchFile(join(root, "words.txt"));

        return `export default ${JSON.stringify(readFileSync(join(root, "words.txt"), "utf8"))};`;
      },
    }]);
    const sent: unknown[] = [];
    const routes = async () => (await server.transformRequest("/.expressive/routes.tsx"))?.code;
    const edit = async (event: "add" | "change" | "unlink", file: string, source?: string) => {
      if (source === undefined) rmSync(join(root, file));
      else writeFileSync(join(root, file), source);

      server.watcher.emit(event, join(root, file));
    };

    server.ws.send = ((payload: { triggeredBy?: string }) => void (payload.triggeredBy || sent.push(payload))) as any;

    expect(await routes()).toContain('label: "worded:a.md=one"');

    await edit("add", "posts/b.md", "two");
    await vi.waitFor(async () => expect(await routes()).toContain('label: "worded:a.md=one,b.md=two"'), { timeout: 15_000 });

    await edit("change", "posts/a.md", "uno");
    await vi.waitFor(async () => expect(await routes()).toContain('label: "worded:a.md=uno,b.md=two"'), { timeout: 15_000 });

    await edit("unlink", "posts/b.md");
    await vi.waitFor(async () => expect(await routes()).toContain('label: "worded:a.md=uno"'), { timeout: 15_000 });

    await edit("change", "words.txt", "said");
    await vi.waitFor(async () => expect(await routes()).toContain('label: "said:a.md=uno"'), { timeout: 15_000 });

    expect(sent).toEqual([{ type: "full-reload" }, { type: "full-reload" }, { type: "full-reload" }, { type: "full-reload" }]);
  });

  it("will take a page from a package built on mvc as a Component, with mvc loaded once for generation", async () => {
    const root = realpathSync(project({
      "app/index.tsx": "export default () => null;",
      "app/(login).tsx": "import { Form } from 'forms'; export default class Login extends Form {}",
      "node_modules/@expressive/mvc/package.json": `{ "name": "@expressive/mvc", "type": "module", "main": "index.js" }`,
      "node_modules/@expressive/mvc/index.js": "globalThis.mvcLoads = (globalThis.mvcLoads ?? 0) + 1; export class Component {}",
      "node_modules/forms/package.json": `{ "name": "forms", "type": "module", "main": "index.js", "peerDependencies": { "@expressive/mvc": "*" } }`,
      "node_modules/forms/index.js": "import { Component } from '@expressive/mvc'; export class Form extends Component {}",
    }));
    const alias = [
      { find: /^@expressive\/(?!mvc$)([^/]+)$/, replacement: `${PACKAGES}$1/src` },
      { find: /^@expressive\/(?!(?:dev|web)\/(?:fetch|node)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
    ];
    const server = await serve(root, expressive(), { alias });

    expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).toContain('"app/(login).tsx"');
    expect((globalThis as any).mvcLoads).toBe(1);
    delete (globalThis as any).mvcLoads;
  });

  it("will generate routes in dev where the app can't import @expressive/mvc", async () => {
    const alias = [
      { find: /^@expressive\/(?!mvc$)([^/]+)$/, replacement: `${PACKAGES}$1/src` },
      { find: /^@expressive\/(?!(?:dev|web)\/(?:fetch|node)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
    ];
    const server = await serve(realpathSync(project({ "app/index.tsx": PAGE, "app/(about).tsx": PAGE })), expressive(), { alias });

    expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).toContain('"app/(about).tsx"');
  });

  it("will generate routes once a module a route failed to import is added", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE, "app/(a).tsx": `import { label } from "./helper"; export default () => label;` }));
    const server = await serve(root);
    const routes = () => server.transformRequest("/.expressive/routes.tsx");

    await expect(routes()).rejects.toThrow("helper");

    writeFileSync(join(root, "app/helper.ts"), "export const label = 'a';");
    server.watcher.emit("add", join(root, "app/helper.ts"));

    expect((await routes())?.code).toContain('"app/(a).tsx"');
  });

  it("will generate routes in dev with api/ empty where an app plugin resolves to it directly", async () => {
    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "api/room.ts": "throw new Error('server code ran');",
      "app/(room).tsx": `import { Route } from "@expressive/dev"; import { enter } from "~api/room"; export default class Room extends Route { label = typeof enter; }`,
    }));
    const server = await serve(root, { name: "api-paths", enforce: "pre", resolveId: id => (id === "~api/room" ? join(root, "api/room.ts") : undefined) }, SOURCES, [expressive()]);

    expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).toContain('label: "undefined"');
  });

  it("will close while generating routes", { timeout: 30_000 }, async () => {
    let release!: () => void;
    let start!: () => void;
    const held = new Promise<void>(resolve => (release = resolve));
    const started = new Promise<void>(resolve => (start = resolve));
    const server = await serve(project({
      "app/index.tsx": PAGE,
      "app/later.ts": "export const later = 1;",
      "app/(a).tsx": `globalThis.routeStarted(); await globalThis.routeHeld; await import("./later"); export default () => null;`,
    }));

    Object.assign(globalThis, { routeStarted: start, routeHeld: held });

    const routes = server.transformRequest("/.expressive/routes.tsx").then(() => "generated", () => "failed");

    await started;

    const closed = server.close().then(() => "closed");

    release();

    expect(await closed).toBe("closed");
    expect(await routes).toBe("failed");
    delete (globalThis as any).routeStarted;
    delete (globalThis as any).routeHeld;
  });

  it("will reload once an edit fixes a route tree that failed to generate, and log an edit that breaks it", { timeout: 30_000 }, async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE, "app/(about).tsx": "export const Page = () => 1;" }));
    const about = join(root, "app/(about).tsx");
    const server = await serve(root);
    const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
    const sent: unknown[] = [];

    server.ws.send = ((payload: { triggeredBy?: string }) =>
      void (payload.triggeredBy || sent.push(payload))) as any;

    await expect(server.transformRequest("/.expressive/routes.tsx")).rejects.toThrow("app/(about).tsx");

    writeFileSync(about, "export default () => 1;");
    server.watcher.emit("change", about);
    await vi.waitFor(() => expect(sent).toEqual([{ type: "full-reload" }]), { timeout: 15_000 });
    await server.transformRequest("/.expressive/routes.tsx");

    writeFileSync(about, "export const Page = () => 1;");
    server.watcher.emit("change", about);
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.stringContaining("app/(about).tsx")), { timeout: 15_000 });
  });

  it("builds the node service for a single-file project, with no page patterns", async () => {
    const { server } = await buildBoth({ "app.tsx": "export default () => <h1>hi</h1>" }, { assetsDir: "static/" });

    expect(server).toContain('from "@expressive/web/server"');
    expect(server).toMatch(/compose\(\{\}, \{\s*api: null,\s*pages: \{ "?assetsDir"?: "static" \}\s*\}\)/);
    expect(server).toMatch(/import\.meta\.url\)\), env, "static"\)/);
  });

  const FETCH = {
    "index.ts": `
      export { Counter } from "./counter";
      export default {
        target: "fetch",
        port: 8080,
        async handle({ request, env, ctx, next }: any) {
          const { pathname } = new URL(request.url);
          ((globalThis as any).handled ??= []).push(pathname);
          ctx.waitUntil(Promise.reject(new Error("late")));
          if (request.headers.has("x-fail")) throw new Error("no session");
          if (pathname === "/hello") return (await import("./hello")).hello(env);
          const reply = await next();
          reply.headers.set("x-handled", "1");
          return reply;
        },
      };
    `,
    "hello.ts": "export const hello = (env: any) => Response.json({ name: env.NAME ?? null });",
    "counter.ts": "export class Counter {}",
    "app/index.tsx": PAGE,
    "api/shop/index.ts": `
      import { Current, Unauthorized } from "@expressive/rpc";
      export default () => { if ((globalThis.hostCurrent ?? Current).get().request.headers.has("x-deny")) throw new Unauthorized("Sign in"); };
    `,
    "api/shop.ts": "export async function price() { return 3; }",
    "app/(shop)/index.tsx": "import { price } from '../../api/shop'; export default () => price",
    "app/(tally)/index.tsx": "import { add, bound } from '../../api/tally'; export default () => [add, bound]",
    "api/tally.ts": `
      import { Current } from "@expressive/rpc";
      export class Over extends Error { status = 409 }
      export async function add(a: number, b: number) { if (a > 9) throw new Over("Too big"); return a + b }
      export async function bound() { return ((globalThis.hostCurrent ?? Current).get().env as any).NAME; }
    `,
    "public/robots.txt": "robots",
    "public/map/index.html": "map",
    "api/item/[id].ts": `import { Current } from "@expressive/rpc"; export const GET = () => (((globalThis as any).hostCurrent ?? Current).get().params);`,
    "api/(page).ts": "export const GET = () => ({ n: 1 });",
    "api/page/[n].ts": "export function GET(this: { n: string }) { return { n: Number(this.n) }; }",
    "api/docs/[...path].ts": "export function GET(this: { path: string[] }) { return this.path; }",
    "api/desk.ts": "export class Taken extends Error { status = 409; } export async function desk(n: number) { if (n > 1) throw new Taken('big'); return n; }",
    "app/(desk).tsx": "import { desk, Taken } from '../api/desk'; export default () => [desk, Taken]",
  };

  const post = (path: string, name: string, body: string, deny = false) =>
    new Request(`http://localhost${path}/${name}`, { method: "POST", headers: { "content-type": "application/json", ...(deny && { "x-deny": "1" }) }, body });

  it("builds the fetch entry: settings, api/ routes and named exports composed, the app exported, every dependency bundled", async () => {
    const root = project(FETCH);
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: SOURCES });

    await build(quiet(clientBuild(root)));
    await build(quiet(serverBuild(root)));

    const dir = join(root, "dist/server");
    const code = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(file => /\.m?js$/.test(file)).map(file => readFileSync(join(dir, file), "utf8")).join("\n");
    const { default: handler, ...named } = await import(join(dir, "index.js"));
    const env = { NAME: "prod" };
    const ctx = { waitUntil: (promise: Promise<unknown>) => void promise.catch(() => {}) };
    const imports = [...code.matchAll(/from\s*"([^"]+)"|import\s*"([^"]+)"/g)].map(([, a, b]) => a ?? b).filter(spec => !spec.startsWith("./"));

    expect(await (await handler.fetch(post("/api/tally", "add", "[2, 3]"), env, ctx)).json()).toEqual(5);
    expect(await (await handler.fetch(post("/api/shop", "price", "[]"), env, ctx)).json()).toEqual(3);
    const denied = await handler.fetch(post("/api/shop", "price", "[]", true), env, ctx);
    expect([denied.status, await denied.json()]).toEqual([401, expect.objectContaining({ detail: "Sign in" })]);
    expect(await (await handler.fetch(post("/api/tally", "bound", "[]"), env, ctx)).json()).toEqual("prod");
    expect((await handler.fetch(post("/api/tally", "add", "[10, 0]"), env, ctx)).status).toBe(409);
    expect(await (await handler.fetch(new Request("http://localhost/hello"), env, ctx)).json()).toEqual({ name: "prod" });
    expect(await (await handler.fetch(new Request("http://localhost/api/item/7"), env, ctx)).json()).toEqual({ id: "7" });
    expect(await (await handler.fetch(new Request("http://localhost/api/docs/a/b"), env, ctx)).json()).toEqual(["a", "b"]);
    expect(await (await handler.fetch(new Request("http://localhost/api/page"), env, ctx)).json()).toEqual({ n: 1 });
    expect(await (await handler.fetch(new Request("http://localhost/api/page/3"), env, ctx)).json()).toEqual({ n: 3 });
    expect(code).toMatch(/calls:\s*\{\s*"?desk"?:\s*\["n"\]\s*\},\s*classes:\s*\{\s*"\/api\/desk#Taken":\s*"Taken"\s*\}/);
    expect(await (await handler.fetch(post("/api/desk", "desk", "[1]"), env, ctx)).json()).toEqual(1);
    expect(await (await handler.fetch(post("/api/desk", "desk", "[2]"), env, ctx)).json()).toEqual({ type: "/api/desk#Taken", detail: "big", status: 409 });
    expect((await handler.fetch(new Request("http://localhost/api/item/7/x", { headers: { accept: "text/html" } }), env, ctx)).status).toBe(404);
    expect((await handler.fetch(new Request("http://localhost/"), env, ctx)).headers.get("x-handled")).toBe("1");

    const ASSETS = { fetch: async (request: Request) => new URL(request.url).pathname === "/200.html" ? new Response("shell") : new Response(null, { status: 404 }) };
    const page = (path: string) => handler.fetch(new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }), { ...env, ASSETS }, ctx);

    expect([(await page("/shop")).status, (await page("/nope")).status, await (await page("/nope")).text()]).toEqual([200, 404, "shell"]);
    expect(Object.keys(handler)).toEqual(["fetch"]);
    expect(Object.keys(named)).toEqual(["Counter"]);
    expect([...new Set(imports)].sort()).toEqual(["node:async_hooks"]);
    expect(code).not.toContain("createServer");
    expect(code).not.toMatch(/octet-stream|immutable|function (layered|served|fileResponse|staticFile|local)\b/);
  });

  const STORE = {
    "node_modules/store/package.json": `{ "name": "store", "type": "module", "exports": { ".": "./index.js", "./rpc-runtime": "./rpc-runtime.js" } }`,
    "node_modules/store/index.js": "const rows = new Map(); export class Table { static server() { return ({ add }) => { const kept = rows.get(this.name) ?? rows.set(this.name, []).get(this.name); if (add) kept.push({ ...new this(), ...add }); return kept; }; } }",
    "node_modules/store/rpc-runtime.js": "export class Table { static client({ address }, send) { return class extends this { static address = address; static add = values => send({ add: values }); }; } }",
  };

  const built = async (root: string, { plugins = [], ...options }: { env?: boolean; plugins?: Plugin[] } = {}) => {
    const quiet = (config: InlineConfig) => ({ ...config, plugins: [...config.plugins!, ...plugins], configFile: false as const, logLevel: "silent" as const, resolve: SOURCES, environments: { ssr: { resolve: { noExternal: true as const } } } });

    await build(quiet(clientBuild(root, options)));
    await build(quiet(serverBuild(root, options)));

    return import(join(root, "dist/server/index.js"));
  };

  it("builds a root server.ts as the fetch entry, its exports kept, spreading the app", async () => {
    const root = project({
      ...FETCH,
      "index.ts": FETCH["index.ts"].replace(`export { Counter } from "./counter";`, ""),
      "server.ts": `
        import app from "@expressive/dev/fetch";
        export { Counter } from "./counter";
        export const Room = 1;
        export default { ...app, cron: (env: any) => [env.NAME, typeof app.fetch] };
      `,
    });
    const { default: handler, ...named } = await built(root);
    const env = { NAME: "prod" };

    expect(Object.keys(handler).sort()).toEqual(["cron", "fetch"]);
    expect(handler.cron(env)).toEqual(["prod", "function"]);
    expect(Object.keys(named).sort()).toEqual(["Counter", "Room"]);
    expect(await (await handler.fetch(post("/api/tally", "add", "[2, 3]"), env)).json()).toEqual(5);
    expect(readdirSync(join(root, "dist/server"))).not.toContain("app.js");
  });

  it("will fail a fetch build whose index.ts exports what server.ts replaces, by name", async () => {
    const root = project({ ...FETCH, "server.ts": `import app from "@expressive/dev/fetch"; export default app;` });
    const listener = project({ ...FETCH, "index.ts": FETCH["index.ts"].replace(`export { Counter } from "./counter";`, ""), "server.ts": `import handler from "@expressive/dev/node"; export default handler;` });

    await expect(built(root)).rejects.toThrow("index.ts exports Counter, which server.ts replaces as the entry - export them from server.ts.");
    await expect(built(listener)).rejects.toThrow("@expressive/dev/node is a Node listener - on the fetch target, import @expressive/dev/fetch.");
  });

  it("will warn when server.ts never imports the app", async () => {
    const root = project({ "server.ts": `export default { fetch: () => new Response("own") };`, "app/index.tsx": PAGE });
    const warnings: string[] = [];
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: SOURCES });
    const server = serverBuild(root, { write: false });

    server.build!.rollupOptions = { ...server.build!.rollupOptions, external: ["@expressive/dev/server"], onwarn: warning => void warnings.push(warning.message) };
    await build(quiet(clientBuild(root, { write: false })));
    await build(quiet(server));

    expect(warnings).toContainEqual(expect.stringContaining("server.ts never imports @expressive/web/fetch or @expressive/web/node, so the server serves none of the app"));
  });

  it("builds a root server.ts on node, its default the app over dist/client and process.env, and a listener beside it", async () => {
    vi.stubEnv("NAME", "node");
    const root = project({
      "index.ts": `export default { handle: async ({ request, env, next }: any) => new URL(request.url).pathname === "/name" ? Response.json(env.NAME) : next() };`,
      "server.ts": `import app from "@expressive/dev/fetch"; import handler from "@expressive/dev/node"; export { handler }; export default app;`,
      "app/index.tsx": PAGE,
      "public/robots.txt": "robots",
      "api/tally.ts": "export async function add(a: number, b: number) { return a + b }",
      "app/(tally).tsx": "import { add } from '../api/tally'; export default () => add",
    });
    const { default: app } = await built(root, { env: false });
    const { handler } = await import(join(root, "dist/server/app.js"));
    const html = { headers: { accept: "text/html" } };
    const { createServer } = await import("node:http");
    const listening = createServer(handler).listen(0);

    await new Promise(done => listening.once("listening", done));

    const base = `http://localhost:${(listening.address() as { port: number }).port}`;
    const robots = await fetch(base + "/robots.txt");
    const bad = await new Promise<string>(done => {
      const socket = connect((listening.address() as { port: number }).port, "localhost", () => void socket.end("GET / HTTP/1.1\r\nHost: a:b\r\nConnection: close\r\n\r\n"));
      let out = "";
      socket.on("data", chunk => (out += chunk));
      socket.on("close", () => done(out.split("\r\n")[0]));
    });

    expect([robots.status, await robots.text()]).toEqual([200, "robots"]);
    expect(await (await fetch(base + "/api/tally/add", { method: "POST", headers: { "content-type": "application/json" }, body: "[1, 2]" })).json()).toBe(3);
    expect(await (await fetch(base + "/name")).json()).toBe("node");
    expect(bad).toBe("HTTP/1.1 400 Bad Request");
    listening.closeAllConnections();
    listening.close();

    expect(Object.keys(app)).toEqual(["fetch"]);
    expect(await (await app.fetch(new Request("http://localhost/robots.txt"))).text()).toBe("robots");
    expect(await (await app.fetch(new Request("http://localhost/tally", html))).text()).toContain('<div id="root">');
    expect(await (await app.fetch(post("/api/tally", "add", "[2, 3]"))).json()).toEqual(5);
    expect(await (await app.fetch(new Request("http://localhost/name"))).json()).toBe("node");
    expect(readFileSync(join(root, "dist/server/index.js"), "utf8")).toContain('export default (await import("./app.js")).default;');
    vi.unstubAllEnvs();
  });

  it("will run the built server in a CommonJS project", async () => {
    const root = project({ "package.json": `{ "type": "commonjs" }`, "index.ts": `export default { target: "fetch" };`, "server.ts": `import app from "@expressive/dev/fetch"; console.log(typeof app.fetch);`, "api/(hi).ts": "export const GET = () => 1;" });
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: SOURCES, environments: { ssr: { resolve: { noExternal: true as const } } } });

    await build(quiet(clientBuild(root)));
    await build(quiet(serverBuild(root)));

    expect(execFileSync(process.execPath, [join(root, "dist/server/index.js")], { encoding: "utf8" })).toBe("function\n");
  });

  it("will find the node runtime beside the plugin, else name what is missing", () => {
    expect(runtime()).toBe(join(PACKAGES, "dev/src/server/local.ts"));
    expect(() => runtime("file:///nowhere/chunk.js")).toThrow("@expressive/dev is missing its node runtime, server/local.js, beside /nowhere/chunk.js - reinstall the package.");
  });

  it("will fail a client import of /fetch or /node at build, and any import of either in dev", async () => {
    const root = realpathSync(project({ "app/index.tsx": `import app from "@expressive/dev/fetch"; export default () => String(app);` }));
    const listener = realpathSync(project({ "app/index.tsx": `import handler from "@expressive/dev/node"; export default () => String(handler);` }));
    const quiet = (config: InlineConfig, resolve = SOURCES) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve });
    const server = await serve(root);
    const dev = (name: string) => `@expressive/dev/${name} exists only in \`expressive dev build\`'s server bundle`;

    await expect(build(quiet(clientBuild(root, { write: false })))).rejects.toThrow("app/index.tsx imports @expressive/dev/fetch - the built server app, for server.ts only.");
    await expect(build(quiet(clientBuild(listener, { write: false })))).rejects.toThrow("app/index.tsx imports @expressive/dev/node - the built server app, for server.ts only.");
    await expect(build(quiet(clientBuild(root, { write: false }), ALIASED))).rejects.toThrow("Client code imports @expressive/dev/fetch");
    await expect(server.environments.ssr.pluginContainer.resolveId("@expressive/dev/fetch", join(root, "api/x.ts"))).rejects.toThrow(dev("fetch"));
    await expect(server.environments.ssr.pluginContainer.resolveId("@expressive/dev/node", join(root, "api/x.ts"))).rejects.toThrow(dev("node"));
    await expect(server.environments.client.pluginContainer.resolveId("@expressive/dev/fetch", join(root, "app/index.tsx"))).rejects.toThrow(dev("fetch"));
    await expect(server.environments.ssr.transformRequest(join(PACKAGES, "dev/src/fetch.ts"))).rejects.toThrow(dev("fetch"));
    await expect(server.environments.ssr.transformRequest(join(PACKAGES, "dev/src/node.ts"))).rejects.toThrow(dev("node"));
  });

  const DESCRIBED = {
    "package.json": `{ "name": "shop" }`,
    "index.ts": `export default { target: "fetch" };`,
    "api/(openapi.json).ts": `import spec from "@expressive/dev/openapi";\n/** @internal */\nexport const GET = () => spec();`,
    "api/(stock).ts": "export const GET = () => ({ count: 1 });",
  };

  const typed = (files: Record<string, string>) => {
    const root = realpathSync(project(files));

    mkdirSync(join(root, "node_modules"));
    symlinkSync(dirname(createRequire(import.meta.url).resolve("typescript/package.json")), join(root, "node_modules/typescript"));

    return root;
  };

  it.each(["fetch", "node"])("will serve the app's OpenAPI document from a %s build, for the route which imports it", async target => {
    const { default: app } = await built(typed({ ...DESCRIBED, "index.ts": `export default { target: "${target}" };`, "server.ts": `import app from "@expressive/dev/fetch"; export default app;` }));
    const document = await (await app.fetch(new Request("http://localhost/api/openapi.json"))).json();

    expect(document).toMatchObject({ openapi: "3.1.0", info: { title: "shop" } });
    expect(Object.keys(document.paths)).toEqual(["/api/stock"]);
  });

  it("will serve the OpenAPI document in dev, as each edit leaves it", async () => {
    const root = typed(DESCRIBED);
    const server = await serve(root);
    const other = await serve(root);
    const { default: spec } = await server.ssrLoadModule("/.expressive/openapi.ts");
    const paths = async () => Object.keys((await spec()).paths);

    await other.close();
    await server.listen(0);

    const { port } = server.httpServer!.address() as { port: number };
    const served = await (await fetch(`http://localhost:${port}/api/openapi.json`)).json();

    expect(Object.keys(served.paths)).toEqual(["/api/stock"]);

    writeFileSync(join(root, "api/(late).ts"), "/** @security none */\nexport const GET = () => 1;");
    expect(await paths()).toEqual(["/api/stock"]);
    for (const event of ["add", "all"]) server.watcher.emit(event, join(root, "api/(late).ts"));
    await expect(paths()).rejects.toThrow("@security takes");

    writeFileSync(join(root, "api/(late).ts"), "export const GET = () => 1;");
    expect(await paths()).toEqual(["/api/late", "/api/stock"]);
  });

  it("will fail a client import of the OpenAPI document", async () => {
    const root = typed({ ...DESCRIBED, "app/index.tsx": `import spec from "@expressive/dev/openapi"; export default () => String(spec);` });

    for (const resolve of [SOURCES, ALIASED])
      await expect(build({ ...clientBuild(root, { write: false }), configFile: false, logLevel: "silent", resolve })).rejects.toThrow("app/index.tsx imports @expressive/dev/openapi - it lists every route, so only a route serves it.");
  });

  it("will build @expressive/dev/fetch through an alias to its source", async () => {
    const root = project({ "server.ts": `import app from "@expressive/dev/fetch"; export default app;`, "index.ts": `export default { target: "fetch" };`, "app/index.tsx": PAGE });
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: ALIASED });

    await build(quiet(clientBuild(root)));
    await build(quiet(serverBuild(root)));

    const { default: app } = await import(join(root, "dist/server/index.js"));

    expect((await app.fetch(new Request("http://localhost/x"))).status).toBe(404);
  });

  const lines = (file: string) => readFileSync(file, "utf8").split("\n").length;

  it.each([["node", false], ["node", true], ["node", "esbuild"], ["node", "terser"], ["fetch", false], ["fetch", true], ["fetch", "terser"]] as const)("will keep a class's name where the bundle holds another of it (%s, minify %s)", async (target, minify) => {
    const root = project({
      "server.ts": `import app from "@expressive/dev/fetch"; export default app;`,
      "index.ts": `export default { target: "${target}" };`,
      "server/event.ts": "export class Event {}",
      "server/other.ts": "export const fired = () => new Event('x').type; export class Mark {}; export const held = { Alone: class {} }",
      "server/mark.ts": "export class Mark {}",
      "api/(names).ts": "import { Event } from '../server/event'; import { Mark } from '../server/mark'; import { held, fired, Mark as Other } from '../server/other'; export const GET = () => [Event.name, Mark.name, Other.name, held.Alone.name, fired()];",
    });
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: ALIASED });
    const server = quiet(serverBuild(root));

    await build(quiet(clientBuild(root)));
    const late: Plugin = { name: "late", enforce: "post", configEnvironment: name => (name === "ssr" ? { build: { minify } } : undefined) };

    await build({ ...server, plugins: [server.plugins, late], build: { ...server.build, rollupOptions: { output: [server.build!.rollupOptions!.output as object] } } });

    const { default: app } = await import(join(root, "dist/server/index.js"));

    expect(await (await app.fetch(new Request("http://localhost/api/names"))).json()).toEqual(["Event", "Mark", "Mark", "Alone", "x"]);
    expect(lines(join(root, "dist/server/app.js")) < 20).toBe(!!minify);
  });

  it("will serve in production only the calls the client imports, bundling no plain module nothing reaches", async () => {
    const root = project({
      "server.ts": `import app from "@expressive/dev/fetch"; export default app;`,
      "index.ts": `export default { target: "fetch" };`,
      "app/index.tsx": "import { used, Taken } from '../api/calls'; export default () => [used, Taken]",
      "api/calls.ts": "export class Taken extends Error {} export async function used() { return 'used'; } export async function unused() { return 'UNUSED_MARK'; } export const spare = 'SPARE_MARK';",
      "api/fixtures/reset.ts": "export async function resetDatabase() { return 'RESET_MARK'; }",
      "api/(hello).ts": "import { greet } from './greet'; export const GET = () => greet();",
      "api/greet.ts": "export const greet = () => 'GREET_MARK'; export const other = () => 'OTHER_MARK';",
    });
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: ALIASED });

    await build(quiet(clientBuild(root)));
    await build(quiet(serverBuild(root)));

    const { default: app } = await import(join(root, "dist/server/index.js"));
    const call = async (path: string) => (await app.fetch(new Request(`http://localhost/api/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }))).status;
    const bundle = readdirSync(join(root, "dist/server"), { recursive: true })
      .filter(file => String(file).endsWith(".js"))
      .map(file => readFileSync(join(root, "dist/server", String(file)), "utf8"))
      .join("\n");

    expect([await call("calls/used"), await call("calls/unused"), await call("fixtures/reset/resetDatabase")]).toEqual([200, 404, 404]);
    expect(await (await app.fetch(new Request("http://localhost/api/hello"))).text()).toBe("GREET_MARK");
    expect(bundle).not.toMatch(/UNUSED_MARK|SPARE_MARK|RESET_MARK|OTHER_MARK/);
  });

  it("will log an error a built call throws unexpectedly, its reply generic", async () => {
    const root = project({
      "server.ts": `import app from "@expressive/dev/fetch"; export default app;`,
      "index.ts": `export default { target: "fetch" };`,
      "app/index.tsx": "import { boom } from '../api/x'; export default () => String(boom);",
      "api/x.ts": "export async function boom() { throw new Error('no database'); }",
    });
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: ALIASED });

    await build(quiet(clientBuild(root)));
    await build(quiet(serverBuild(root)));

    const { default: app } = await import(join(root, "dist/server/index.js"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const reply = await app.fetch(new Request("http://localhost/api/x/boom", { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }));

      expect([reply.status, await reply.json()]).toEqual([500, { status: 500, detail: "Internal error." }]);
      expect(error.mock.calls).toEqual([[new Error("no database")]]);
    } finally {
      error.mockRestore();
    }
  });

  it("builds the fetch entry from index.ts alone, bundling neither index.dev.ts's imports, node:fs, nor router or dom code", async () => {
    const root = project({
      "index.ts": `
        import { config } from "@expressive/dev";
        export default config({ target: "fetch", handle: ({ env }) => Response.json({ same: env === (globalThis as any).hostEnv }) });
      `,
      "index.dev.ts": `
        import settings from "./index.ts";
        import { open } from "./local";
        settings.env = () => ({ DB: open() });
        export default settings;
      `,
      "local.ts": `import { readFileSync } from "node:fs"; export const open = () => ["index-dev-only", readFileSync];`,
      "app/index.tsx": PAGE,
      "node_modules/@expressive/dev/package.json": JSON.stringify({ name: "@expressive/dev", type: "module", exports: "./index.js" }),
      "node_modules/@expressive/dev/index.js": "export const config = settings => settings;",
    });
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: SOURCES });

    await build(quiet(clientBuild(root)));
    await build(quiet(serverBuild(root)));

    const dir = join(root, "dist/server");
    const code = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(file => /\.m?js$/.test(file)).map(file => readFileSync(join(dir, file), "utf8")).join("\n");
    const imports = [...code.matchAll(/from\s*"([^"]+)"|import\s*"([^"]+)"/g)].map(([, a, b]) => a ?? b).filter(spec => !spec.startsWith("./"));
    const { default: handler } = await import(join(dir, "index.js"));
    const env = ((globalThis as any).hostEnv = { NAME: "prod" });

    expect(await (await handler.fetch(new Request("http://localhost/"), env)).json()).toEqual({ same: true });
    expect([...new Set(imports)].sort()).toEqual(["node:async_hooks"]);
    expect(code).not.toContain("index-dev-only");
    expect(code).toMatch(/\/\/#region \S*rpc\/src\//);
    expect(code).not.toMatch(/(from|import)\s*"node:(fs|path|util)"/);
    expect(code).not.toMatch(/octet-stream|immutable|function (layered|served|fileResponse|staticFile|local)\b|getBuiltinModule/);
    expect(code).not.toMatch(/\/\/#region \S*(router|dom|env)\/src\/|\/\/#region \S*dev\/src\/client\//);
    delete (globalThis as any).hostEnv;
  });

  it("will fail a build and the dev server on a 0.6 setting or a bindings export, by name", async () => {
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: SOURCES });
    const old = project({ "index.ts": "export default { around: (next: any) => next() };", "app/index.tsx": PAGE });
    const bindings = project({ "index.ts": "export const bindings = () => ({}); export default {};", "app/index.tsx": PAGE });
    const misplaced = project({ "index.ts": "export default { env: () => ({}) };", "index.dev.ts": "export default {};", "app/index.tsx": PAGE });
    const host = expressive();

    await expect(build(quiet(serverBuild(old)))).rejects.toThrow("`fetch` and `around` became `handle`.");
    await expect(build(quiet(clientBuild(misplaced)))).rejects.toThrow("index.ts: `env` is set in index.dev.ts, never index.ts.");
    await serve(bindings, host);
    await expect(host[0].api!.config()).rejects.toThrow("`bindings` became `settings.env`, set in index.dev.ts.");

    const hosted = expressive();
    await serve(project({ "index.ts": "export default { target: 'fetch', host: () => ({}) };", "app/index.tsx": PAGE }), hosted);
    await expect(hosted[0].api!.config()).rejects.toThrow("`host` became server.ts beside index.ts");
  });

  it("will run handle in dev around calls, pages and public files, but not Vite's own requests", async () => {
    (globalThis as any).hostCurrent = Current;
    (globalThis as any).handled = [];
    const root = project(FETCH);
    const server = await serve(root);
    const error = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
    await server.listen(0);
    const at = (path: string) => new URL(path, server.resolvedUrls!.local[0]);
    const call = (headers: Record<string, string> = {}) => fetch(at("/api/tally/add"), { method: "POST", headers: { "content-type": "application/json", ...headers }, body: "[1, 2]" });

    await server.transformRequest("/app/(tally)/index.tsx");

    const added = await call();
    const refused = await call({ "x-fail": "1" });
    const shell = await fetch(at("/invite/abc"), { headers: { accept: "text/html" } });
    const missing = await fetch(at("/missing.json"));

    expect(await added.json()).toEqual(3);
    expect(added.headers.get("x-handled")).toBe("1");
    expect([refused.status, (await refused.json()).detail]).toEqual([500, "no session"]);
    expect(await (await fetch(at("/hello"))).json()).toEqual({ name: null });
    expect(await shell.text()).toMatch(/\/@vite\/client[^]*<div id="root"><\/div>/);
    expect([shell.status, shell.headers.get("x-handled")]).toEqual([404, "1"]);
    expect((await fetch(at("/shop"), { headers: { accept: "text/html" } })).status).toBe(200);
    expect(await (await fetch(at("/robots.txt"))).text()).toBe("robots");
    expect(await (await fetch(at("/map/"), { headers: { accept: "text/html" } })).text()).toBe("map");
    expect([missing.status, missing.headers.get("x-handled"), missing.headers.has("x-expressive-fell")]).toEqual([404, "1", false]);

    for (const path of ["/@vite/client", "/app/index.tsx", "/index.ts?import", "/.expressive/main.tsx"]) await fetch(at(path));

    await vi.waitFor(() => expect(error).toHaveBeenCalledWith("waitUntil: Error: late"));
    expect((globalThis as any).handled.splice(0)).toEqual(["/api/tally/add", "/api/tally/add", "/invite/abc", "/missing.json", "/hello", "/shop", "/robots.txt", "/map/"]);
    delete (globalThis as any).hostCurrent;
    delete (globalThis as any).handled;
  });

  it("will skip handle outside base, under a proxy, for Vite's flags and for source files outside public/", async () => {
    const root = realpathSync(project({
      "index.ts": "export default { handle({ request }: any) { ((globalThis as any).handled ??= []).push(new URL(request.url).pathname + new URL(request.url).search); return new Response('handled'); } };",
      "app/index.tsx": PAGE,
      "public/robots.txt": "robots",
      "src/util.ts": "export {};",
    }));
    (globalThis as any).handled = [];
    const server = await createServer({
      root,
      base: "/base/",
      configFile: false,
      logLevel: "silent",
      plugins: [expressive()],
      resolve: SOURCES,
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { watch: null, proxy: { "/proxied": "http://127.0.0.1:9", "^/re/.*": "http://127.0.0.1:9" } },
    });
    servers.push(server);
    await server.listen(0);
    const origin = new URL(server.resolvedUrls!.local[0]).origin;

    for (const path of ["/outside", "/proxied/a", "/re/b", "/base/src/util.ts", "/base/x?url", "/base/x?raw=", "/base/robots.txt", "/base/x?url=https://a", "/base/%E0", "/base/page"])
      await fetch(origin + path).catch(() => {});

    expect((globalThis as any).handled.splice(0)).toEqual(["/base/robots.txt", "/base/x?url=https://a", "/base/%E0", "/base/page"]);
    delete (globalThis as any).handled;
  });

  it("will hand a request handle passes to no answer on to Vite's stack, as handle forwarded it", async () => {
    const echo = {
      name: "echo",
      configureServer(server: ViteDevServer) {
        server.middlewares.use("/echo", async (req, res) => {
          let body = "";
          for await (const chunk of req) body += chunk;
          res.end(`${req.method} ${req.originalUrl} ${req.headers["x-forwarded"] ?? "-"} ${body}`);
        });
      },
    };
    const server = await createServer({
      root: project({
        "index.ts": `export default {
          async handle({ request, next }: any) {
            const url = new URL(request.url);
            if (url.pathname === "/old") return next(new Request(new URL("/echo?moved", url), { method: request.method, headers: { ...Object.fromEntries(request.headers), "x-forwarded": "1" }, body: request.body, duplex: "half" } as any));
            if (url.pathname === "/restyled") return new Response("restyled", { headers: (await next()).headers });
            if (request.headers.has("x-cookie")) {
              const reply = await next();
              reply.headers.append("set-cookie", "a=1");
              return reply;
            }
            if (request.headers.has("x-peek")) await request.clone().text();
            if (request.headers.has("x-read")) await request.text();
          },
        };`,
        "app/index.tsx": PAGE,
      }),
      configFile: false,
      logLevel: "silent",
      plugins: [expressive(), echo],
      resolve: SOURCES,
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { watch: null },
    });
    servers.push(server);
    await server.listen(0);
    const at = (path: string) => new URL(path, server.resolvedUrls!.local[0]);
    const text = async (path: string, init?: RequestInit) => (await fetch(at(path), init)).text();
    const error = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});

    expect(await text("/echo")).toBe("GET /echo - ");
    expect(await text("/echo", { method: "POST", body: "untouched" })).toBe("POST /echo - untouched");
    expect(await text("/old", { method: "POST", body: "moved" })).toBe("POST /echo?moved 1 moved");
    expect(await text("/echo", { method: "POST", body: "peeked", headers: { "x-peek": "1" } })).toBe("POST /echo - peeked");
    expect(await text("/old")).toBe("GET /echo?moved 1 ");
    expect((await fetch(at("/echo"), { headers: { "x-cookie": "1" } })).headers.get("set-cookie")).toBe("a=1");
    expect([...(await fetch(at("/restyled"))).headers.keys()].filter(name => name.startsWith("x-"))).toEqual([]);
    expect((await fetch(at("/echo"), { method: "POST", body: "gone", headers: { "x-read": "1" } })).status).toBe(500);
    expect((await fetch(at("/nowhere"), { method: "POST", body: "x", headers: { "x-peek": "1" } })).status).toBe(404);
    error.mockRestore();
  });

  it("will pass a shell that fails to transform under handle to Vite's error handler, or log it under a reply of handle's own", async () => {
    const boom = { name: "boom", transformIndexHtml() { throw new Error("boom"); } };
    const server = await createServer({
      root: project({ "index.ts": "export default { async handle({ request, next }: any) { const reply = await next(); if (request.headers.has('x-own')) return new Response('own'); } };", "app/index.tsx": PAGE }),
      configFile: false,
      logLevel: "silent",
      plugins: [expressive(), boom],
      resolve: SOURCES,
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { watch: null },
    });
    servers.push(server);
    await server.listen(0);

    const error = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});

    expect((await fetch(new URL("/", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } })).status).toBe(500);
    expect(await (await fetch(new URL("/", server.resolvedUrls!.local[0]), { headers: { accept: "text/html", "x-own": "1" } })).text()).toBe("own");
    expect(error).toHaveBeenCalledWith("Error: boom");
  });

  it("will serve Vite's own requests while index.ts fails its check", async () => {
    const server = await serve(project({ "index.ts": "export default { around: (next: any) => next() };", "app/index.tsx": PAGE }));
    await server.listen(0);
    const at = (path: string) => new URL(path, server.resolvedUrls!.local[0]);

    expect((await fetch(at("/@vite/client"))).status).toBe(200);
    expect((await fetch(at("/"), { headers: { accept: "text/html" } })).status).toBe(500);
  });

  it("will run folder gates under the fetch target in dev", async () => {
    const server = await serve(project({
      "index.ts": `export default { target: "fetch" };`,
      "app/index.tsx": PAGE,
      "api/index.ts": "export default () => {}",
      "api/shop/index.ts": `export default () => { throw new Error("Sign in"); };`,
      "api/shop.ts": "export async function price() { return 3; }",
      "api/tally.ts": "export async function add(a: number, b: number) { return a + b; }",
      "app/calls.ts": "export { price } from '../api/shop'; export { add } from '../api/tally';",
    }));
    await server.listen(0);
    const call = async (at: string, name: string, body: string) => {
      const res = await fetch(new URL(`${at}/${name}`, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body });
      return [res.status, await res.json()];
    };

    expect(await call("/api/tally", "add", "[2, 3]")).toEqual([404, expect.anything()]);

    await server.transformRequest("/app/calls.ts");

    expect(await call("/api/tally", "add", "[2, 3]")).toEqual([200, 5]);
    expect(await call("/api/shop", "price", "[]")).toEqual([500, expect.objectContaining({ detail: "Sign in" })]);
  });

  it("will answer a call the client imports whether or not the browser loaded its stub, and none it doesn't", async () => {
    (globalThis as any).hostRpc = await import("@expressive/rpc");

    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "api/vault/index.ts": "const { Current, Redirect } = (globalThis as any).hostRpc; export default () => { if (!Current.get().request.headers.has('x-pass')) throw new Redirect('/login'); };",
      "api/vault.ts": "export async function open(code: string) { return code; }",
      "api/broken.ts": "export async function open( {",
      "api/billing.ts": "if (!process.env.BILLING_KEY_UNSET) throw new Error('BILLING_KEY is not set.'); export async function pay() {}",
      "app/vault.ts": "import { open } from '../api/vault'; export default open;",
    }));
    const server = await serve(root);
    const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
    await server.listen(0);

    const call = async (headers: Record<string, string> = {}, name = "open") => {
      const res = await fetch(new URL(`/api/vault/${name}`, server.resolvedUrls!.local[0]), { method: "POST", redirect: "manual", headers: { "content-type": "application/json", ...headers }, body: '{"code":"a"}' });
      return [res.status, res.headers.get("content-type"), await res.json()];
    };

    expect((await call({ "x-pass": "1" }))[0]).toBe(404);
    await server.transformRequest("/app/vault.ts");

    const cold = [await call(), await call({ "x-pass": "1" })];

    await server.transformRequest("/api/vault.ts");

    expect(cold).toEqual([await call(), await call({ "x-pass": "1" })]);
    expect(cold).toEqual([
      [400, "application/problem+json", { type: "http:Redirect", status: 302, location: "/login", detail: "/login" }],
      [200, "application/json", "a"],
    ]);
    expect(logged).toHaveBeenCalledWith(expect.stringMatching(/^api\/broken\.ts: /));

    writeFileSync(join(root, "api/vault.ts"), "export async function shut(code: string) { return code; } export async function open(code: string) { return code; }");
    server.watcher.emit("change", join(root, "api/vault.ts"));

    expect([(await call({ "x-pass": "1" }, "shut"))[0], (await call({ "x-pass": "1" }))[0]]).toEqual([404, 200]);

    writeFileSync(join(root, "app/vault.ts"), "import { shut } from '../api/vault'; export default shut;");
    await server.reloadModule(server.moduleGraph.getModuleById(join(root, "app/vault.ts"))!);
    await server.transformRequest("/app/vault.ts");

    expect([(await call({ "x-pass": "1" }, "shut"))[0], (await call({ "x-pass": "1" }))[0]]).toEqual([200, 404]);
  });

  it("will answer an edited call before Vite has handled the change", async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE, "api/vault.ts": "export async function open() { return 1; }", "app/vault.ts": "export * from '../api/vault';" }));
    const server = await serve(root, expressive(), SOURCES, [{ name: "held", watchChange: () => new Promise(() => {}) }]);
    await server.listen(0);
    await server.transformRequest("/app/vault.ts");

    const call = async (name: string) => (await fetch(new URL(`/api/vault/${name}`, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).status;

    expect(await call("open")).toBe(200);

    writeFileSync(join(root, "api/vault.ts"), "export async function shut() { return 2; }");
    server.watcher.emit("change", join(root, "api/vault.ts"));

    expect([await call("shut"), await call("open")]).toEqual([200, 404]);
  });

  describe("_ modules", () => {
    const RPC = "const { Current, Forbidden } = (globalThis as any).hostRpc;";
    const MVC = "const { Model } = (globalThis as any).hostMvc;";

    const HIDDEN = {
      "index.html": "<html><body></body></html>",
      "app/index.tsx": PAGE,
      "server/session.ts": `${MVC} export class Session extends Model { user = "ann"; }`,
      "app/_index.ts": `${RPC} import { Session } from "../server/session"; export default () => { if (!Current.get().request.headers.has("x-pass")) throw new Forbidden("Sign in."); Session.new(); (globalThis as any).order = ["root"]; }; export async function ping() { return "pong"; }`,
      "app/(admin)/index.tsx": `import * as report from "./_report"; import { save, Taken } from "./_index"; import { ping } from "../_index"; export default () => <h1>{String([report, save, Taken, ping])}</h1>;`,
      "app/(admin)/_index.ts": "export class Taken extends Error { status = 409; } export async function save(name: string) { if (name === 'taken') throw new Taken('taken'); return name; } export async function hidden() {}",
      "app/(admin)/_report.ts": `import { Session } from "../../server/session"; export default () => void (globalThis as any).order.push("report"); export async function monthly() { return [(globalThis as any).order, Session.get().user]; }`,
    };

    beforeAll(async () => {
      (globalThis as any).hostRpc = await import("@expressive/rpc");
    });

    it("will answer a _ module's calls on page paths in dev, gates outermost first, and follow edits", async () => {
      const root = realpathSync(project(HIDDEN));
      const server = await serve(root);
      const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      await server.listen(0);

      const at = (path: string, init?: RequestInit) => fetch(new URL(path, server.resolvedUrls!.local[0]), init);
      const call = async (path: string, body = "[]", pass = true) => {
        const res = await at(path, { method: "POST", headers: { "content-type": "application/json", ...(pass && { "x-pass": "1" }) }, body });
        return [res.status, res.status === 404 ? null : await res.json()];
      };

      expect((await call("/admin/save", '["a"]'))[0]).toBe(404);

      await server.transformRequest("/app/(admin)/index.tsx");

      expect(await call("/admin/save", '["a"]')).toEqual([200, "a"]);
      expect(await call("/admin/save", '{"name":"b"}')).toEqual([200, "b"]);
      expect(await call("/admin/save", '["a"]', false)).toEqual([403, expect.objectContaining({ detail: "Sign in." })]);
      expect(await call("/admin/save", '["taken"]')).toEqual([409, expect.objectContaining({ type: "/admin#Taken", detail: "taken" })]);
      expect(await call("/admin/report/monthly")).toEqual([200, [["root", "report"], "ann"]]);
      expect(await call("/ping")).toEqual([200, "pong"]);
      expect((await call("/admin/hidden"))[0]).toBe(404);

      const page = await at("/admin/save", { headers: { accept: "text/html" } });
      const put = await at("/admin/save", { method: "PUT", headers: { "content-type": "application/json", "x-pass": "1" }, body: "[]" });

      expect([page.status, page.headers.get("content-type")]).toEqual([404, "text/html"]);
      expect((await at("/admin", { headers: { accept: "text/html" } })).status).toBe(200);
      expect(put.status).toBe(404);

      const stub = (await server.transformRequest("/app/(admin)/_report.ts"))!.code;

      expect(stub).toContain('"/admin/report"');
      expect(stub).toContain("/.expressive/call.ts");
      expect(stub).not.toContain("Session");
      writeFileSync(join(root, "app/_index.test.ts"), "export const t = 1;");
      await expect(server.transformRequest("/app/_index.test.ts")).rejects.toThrow("app/_index.test.ts: server code but no `_` module - the client never loads it.");

      writeFileSync(join(root, "app/(admin)/_report.ts"), `export async function monthly() { return 1; } export async function weekly() { return 7; }`);
      server.watcher.emit("change", join(root, "app/(admin)/_report.ts"));

      expect(await call("/admin/report/weekly")).toEqual([200, 7]);

      writeFileSync(join(root, "app/(admin)/_odd.ts"), "export class Odd extends Error { type = 1; } export async function odd() {}");
      server.watcher.emit("add", join(root, "app/(admin)/_odd.ts"));
      server.watcher.emit("change", join(root, "index.html"));

      expect(await call("/admin/odd/odd")).toEqual([500, { message: expect.stringMatching(/^app\/\(admin\)\/_odd\.ts: Odd declares `type`/) }]);
      expect(await call("/admin/save", '["a"]')).toEqual([200, "a"]);
      await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.stringMatching(/^app\/\(admin\)\/_odd\.ts: Odd declares `type`/)));

      rmSync(join(root, "app/(admin)/_odd.ts"));
      server.watcher.emit("unlink", join(root, "app/(admin)/_odd.ts"));
      expect(await call("/admin/save", '["a"]')).toEqual([200, "a"]);

      writeFileSync(join(root, "app/(admin)/_broke.ts"), "export async function f(");
      server.watcher.emit("add", join(root, "app/(admin)/_broke.ts"));

      expect(await call("/admin/broke/f")).toEqual([500, { message: expect.stringContaining("app/(admin)/_broke.ts: it doesn't parse - ") }]);
      expect(await call("/admin/save", '["a"]')).toEqual([200, "a"]);
      await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.stringContaining("app/(admin)/_broke.ts: it doesn't parse - ")));

      rmSync(join(root, "app/(admin)/_broke.ts"));
      mkdirSync(join(root, "app/lib"));
      writeFileSync(join(root, "app/lib/_x.ts"), "");
      server.watcher.emit("add", join(root, "app/lib/_x.ts"));

      expect(await call("/admin/save", '["a"]')).toEqual([500, { message: expect.stringContaining("app/lib/_x.ts: a `_` module has no address here") }]);

      rmSync(join(root, "app/lib"), { recursive: true });
      rmSync(join(root, "app/(admin)/_report.ts"));
      server.watcher.emit("unlink", join(root, "app/(admin)/_report.ts"));

      expect([(await call("/admin/save", '["a"]'))[0], (await call("/admin/report/weekly"))[0]]).toEqual([200, 404]);
    });

    it("will serve the calls a plugin's page imports, compiled only after the host reads it", async () => {
      const root = realpathSync(project({
        "app/index.tsx": PAGE,
        "app/guide.page": "---\ntitle: Hi\n---\nimport { save } from './_actions';\nimport { ping } from '../api/health';\n# Hi",
        "app/_actions.ts": "export async function save() { return 'saved'; }",
        "app/_other.ts": "export async function hidden() {}",
        "api/health.ts": "export async function ping() { return 'pong'; }",
      }));
      const page: Plugin = {
        name: "page",
        api: { expressiveRoutes: { extensions: [".page"] } },
        transform: (code, id) => (id.endsWith(".page") ? `${code.match(/^import .*$/gm)?.join("\n") ?? ""}\nexport default () => [save, ping];` : undefined),
      };
      const server = await serve(root, expressive(), SOURCES, [page]);
      await server.listen(0);

      const call = async (path: string) => {
        const res = await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" });
        return res.ok ? await res.json() : res.status;
      };

      await server.transformRequest("/app/guide.page");

      expect([await call("/actions/save"), await call("/api/health/ping"), await call("/other/hidden")]).toEqual(["saved", "pong", 404]);
    });

    it("will refuse a client import of a _ file that is no module or a name that isn't a call, and any import from outside the module's folder", async () => {
      const root = realpathSync(project({
        ...HIDDEN,
        "app/(admin)/_index.ts": "export const helper = () => {}; export async function save() {} export type Row = { id: string };",
        "app/_x.test.ts": "export type Row = { id: string }; export const x = 1;",
        "app/(admin)/_bad.ts": "export class Bad extends Error { type = 1; } export async function f() {}",
        "app/(admin)/(a).tsx": "import { helper } from './_index'; export default () => <p>{String(helper)}</p>;",
        "app/(admin)/(b).tsx": "import * as x from '../_x.test'; export default () => <p>{String(x)}</p>;",
        "app/(admin)/(c).tsx": "import { f } from './_bad'; export default () => <p>{String(f)}</p>;",
        "app/(admin)/t.ts": "import { type Row } from '../_x.test'; export const t = 1;",
        "app/(admin)/(leaf).tsx": "import { monthly } from './_report'; export default () => <p>{String(monthly)}</p>;",
        "app/(blog).tsx": "import { monthly } from './(admin)/_report'; export default () => <p>{String(monthly)}</p>;",
        "api/x.ts": "import { ping } from '../app/_index'; export const x = ping;",
      }));
      const server = await serve(root);
      const resolve = (spec: string, importer: string, options?: object) => server.environments.client.pluginContainer.resolveId(spec, join(root, importer), options);

      await expect(server.transformRequest("/app/(admin)/(a).tsx")).rejects.toThrow("app/(admin)/(a).tsx imports app/(admin)/_index.ts - `helper` is not a call - the client imports only async functions, Error classes and types from a `_` module.");

      writeFileSync(join(root, "app/(admin)/_late.ts"), "export async function late() {}");
      writeFileSync(join(root, "app/(admin)/(late).tsx"), "import { late } from './_late'; export default () => <p>{String(late)}</p>;");

      await expect(server.transformRequest("/app/(admin)/(late).tsx")).rejects.toThrow("app/(admin)/_late.ts isn't among the `_` modules generation found - check its name and place, then save it again.");
      await expect(server.transformRequest("/app/(admin)/(b).tsx")).rejects.toThrow("app/(admin)/(b).tsx imports app/_x.test.ts - it is server code but no `_` module; the client imports only a `_` module's calls, Error classes and types.");
      await expect(server.transformRequest("/app/(admin)/_bad.ts")).rejects.toThrow("app/(admin)/_bad.ts: Bad declares `type`");
      await expect(server.transformRequest("/app/(blog).tsx")).rejects.toThrow("app/(blog).tsx imports app/(admin)/_report.ts - a `_` module is private to app/(admin)/ and below; move what both need to api/.");
      await expect(server.ssrLoadModule("/api/x.ts")).rejects.toThrow("api/x.ts imports app/_index.ts - a `_` module is private to app/ and below");
      expect((await resolve("../_x.test", "app/(admin)/t.ts"))?.id).toBe(join(root, "app/_x.test.ts"));
      expect((await server.transformRequest("/app/(admin)/(leaf).tsx"))!.code).toContain("_report");
      expect(await resolve("./_report", "app/(admin)/index.tsx", { scan: true })).toMatchObject({ id: `\0${join(root, "app/(admin)/_report.ts")}`, external: true });
    });

    it("will fail a build on a problem in a _ module the client doesn't import", async () => {
      await expect(built(project({ ...HIDDEN, "app/(admin)/_bad.ts": "export class Bad extends Error { type = 1; } export async function f() {}" }))).rejects.toThrow("app/(admin)/_bad.ts: Bad declares `type`");
    });

    it("will stub a _ module's error class extending another module's by its id", async () => {
      const root = realpathSync(project({
        ...HIDDEN,
        "api/errors.ts": "export class Refused extends Error {}",
        "app/_index.ts": "export class Base extends Error {} export async function ping() {}",
        "app/(admin)/_index.ts": "import { Base } from '../_index'; import { Refused } from '../../api/errors'; export class Taken extends Base {} export class Denied extends Refused {} export async function save() {}",
      }));
      const server = await serve(root);
      const stub = (await server.transformRequest("/app/(admin)/_index.ts"))!.code;

      expect(stub).toContain('define("/admin#Taken", "Taken", "/#Base")');
      expect(stub).toContain('define("/admin#Denied", "Denied", "/api/errors#Refused")');
    });

    const GATES = (rpc: string) => ({
      "index.html": "<html><body></body></html>",
      "index.ts": `export default { target: "fetch" };`,
      "app/index.tsx": "import { ping } from './_index'; export default () => <h1>{String(ping)}</h1>;",
      "server/gate.ts": `${rpc} const has = (name: string) => Current.get().request.headers.has(name); export const gate = () => { if (!has("x-pass")) throw new Forbidden("Sign in."); }; export default () => { if (!has("x-admin")) throw new Forbidden("Admins only."); };`,
      "app/_index.ts": `export { gate as default } from "../server/gate"; export async function ping() { return "pong"; }`,
      "app/(admin)/index.tsx": "import { save } from './_index'; export default () => <h1>{String(save)}</h1>;",
      "app/(admin)/_index.ts": `export { default } from "../../server/gate"; export async function save() { return "saved"; }`,
      "app/(admin)/(users)/index.tsx": "import { list } from './_index'; export default () => <h1>{String(list)}</h1>;",
      "app/(admin)/(users)/_index.ts": "export async function list() { return ['ann']; }",
      "app/(blog)/index.tsx": "import { read } from './_index'; export default () => <h1>{String(read)}</h1>;",
      "app/(blog)/_index.ts": "export async function read() { return 'read'; }",
    });

    const gated = async (fetch: (request: Request) => Promise<Response>) => {
      const call = async (path: string, ...names: string[]) => {
        const res = await fetch(new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json", ...Object.fromEntries(names.map(name => [name, "1"])) }, body: "[]" }));
        const text = await res.text();

        return [res.status, text.startsWith("{") ? JSON.parse(text).detail : text.slice(0, 15)];
      };
      const value = async (path: string, ...names: string[]) => {
        const res = await fetch(new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json", ...Object.fromEntries(names.map(name => [name, "1"])) }, body: "[]" }));
        return [res.status, await res.json()];
      };

      expect(await call("/ping")).toEqual([403, "Sign in."]);
      expect(await value("/ping", "x-pass")).toEqual([200, "pong"]);
      expect(await call("/admin/save", "x-pass")).toEqual([403, "Admins only."]);
      expect(await value("/admin/save", "x-pass", "x-admin")).toEqual([200, "saved"]);
      expect(await call("/admin/users/list", "x-pass")).toEqual([403, "Admins only."]);
      expect(await value("/admin/users/list", "x-pass", "x-admin")).toEqual([200, ["ann"]]);
      expect(await value("/blog/read", "x-pass")).toEqual([200, "read"]);
      expect([await call("/%61dmin/save", "x-pass"), await call("/admin//save", "x-pass")]).toEqual(Array(2).fill([403, "Admins only."]));
      expect((await call("//admin/save", "x-pass"))[0]).toBeGreaterThanOrEqual(400);
    };

    it("will run a re-exported default as a gate in dev, outermost first over calls below it", async () => {
      const root = realpathSync(project(GATES("const { Current, Forbidden } = (globalThis as any).hostRpc;")));
      const server = await serve(root);
      await server.listen(0);

      for (const page of ["index.tsx", "(admin)/index.tsx", "(admin)/(users)/index.tsx", "(blog)/index.tsx"]) await server.transformRequest(`/app/${page}`);

      await gated(request => fetch(server.resolvedUrls!.local[0].replace(/\/$/, "") + new URL(request.url).pathname, { method: "POST", headers: request.headers, body: "[]" }));
    });

    it("will refuse calls at or below a _ module while it is empty, as a save leaves it, in dev", async () => {
      const files = GATES("const { Current, Forbidden } = (globalThis as any).hostRpc;");
      const root = realpathSync(project(files));
      const server = await serve(root);
      const gate = join(root, "app/(admin)/_index.ts");

      await server.listen(0);
      for (const page of ["index.tsx", "(admin)/index.tsx", "(admin)/(users)/index.tsx"]) await server.transformRequest(`/app/${page}`);

      const list = async () => (await fetch(new URL("/admin/users/list", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: "[]" })).status;
      const save = (source: string) => {
        writeFileSync(gate, source);
        server.watcher.emit("change", gate);
      };
      const status = (source: string) => (save(source), list());

      expect(await status("")).toBe(500);
      expect(await status(files["app/(admin)/_index.ts"])).toBe(403);

      save("export async function save() {}");
      const rewritten = saveOnWait(100, gate, () => writeFileSync(gate, files["app/(admin)/_index.ts"]));
      expect(await list()).toBe(403);
      expect(rewritten).toHaveBeenCalled();

      expect(await status("")).toBe(500);
      writeFileSync(gate, files["app/(admin)/_index.ts"]);
      expect(await list()).toBe(403);

      rmSync(gate);
      server.watcher.emit("unlink", gate);
      const restored = saveOnWait(100, gate, () => writeFileSync(gate, files["app/(admin)/_index.ts"]));
      expect(await list()).toBe(403);
      expect(restored).toHaveBeenCalled();

      rmSync(gate);
      server.watcher.emit("unlink", gate);
      expect(await list()).toBe(200);
    });

    it("will serve a _ module in a [name] folder at the param's path, its calls and gate reading the params on this, the gates above their own, in dev and a build", async () => {
      const files = {
        "index.html": "<html><body></body></html>",
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": PAGE,
        "app/(order)/_index.ts": "export default function (this: object) { if (Object.keys(this).length) throw new Error('params above'); }",
        "app/(order)/[id]/index.tsx": `import { Route } from "@expressive/dev"; import { total } from "./_index"; import { log } from "./_notes"; export default class Order extends Route { id = ""; render() { return <h1>{String([total, log])}</h1>; } }`,
        "app/(order)/[id]/_index.ts": "export default function (this: { id: string }) { if (this.id === '0') throw new Error('no order 0'); } export async function total(n: number): Promise<string>; export async function total(this: { id: string }, n: number) { return this.id + ':' + n; }",
        "app/(order)/[id]/_notes.ts": "export async function log(this: { id: string }, n: number) { return 'logged ' + this.id + n; }",
      };
      const { default: app } = await built(project(files));
      const server = await serve(realpathSync(project(files)));
      await server.listen(0);
      await server.transformRequest("/app/(order)/[id]/index.tsx");
      const stub = await server.transformRequest("/app/(order)/[id]/_index.ts");
      const post = { method: "POST", headers: { "content-type": "application/json" }, body: '{ "n": 2 }' };

      expect(stub!.code).toContain('"/order/:id"');

      for (const [path, status, reply] of [["/order/7/total", 200, "7:2"], ["/order/a%20b/notes/log", 200, "logged a b2"], ["/order/0/total", 500, undefined]] as const) {
        const dev = await fetch(new URL(path, server.resolvedUrls!.local[0]), post);
        const prod = await app.fetch(new Request(`http://localhost${path}`, post), {}, {});
        const body = (reply: Response) => (reply.status === 200 ? reply.json() : undefined);

        expect([path, prod.status, dev.status, await body(prod), await body(dev)]).toEqual([path, status, status, reply, reply]);
      }

      expect((await fetch(new URL("/order/7", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } })).status).toBe(200);
      expect((await app.fetch(new Request("http://localhost/order/total", post), {}, {})).status).toBe(404);
      expect((await app.fetch(new Request("http://localhost/order/7/8/total", post), {}, {})).status).toBe(404);
    });

    it("will serve a _ module's remote class the page imports at the param's path of its [name] folder, in dev and a build", async () => {
      const files = {
        ...STORE,
        "index.html": "<html><body></body></html>",
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": PAGE,
        "app/(order)/[id]/index.tsx": `import { Line } from "./_index"; export default () => <h1>{Line.name}</h1>;`,
        "app/_index.ts": "export default () => {};",
        "app/(order)/_index.ts": "export async function open() {}",
        "app/(order)/[id]/_index.ts": "import { Table } from 'store'; export class Line extends Table {} export class Idle extends Table {}",
      };
      const { default: app } = await built(project(files));
      const server = await serve(realpathSync(project(files)));
      await server.listen(0);
      await server.transformRequest("/app/(order)/[id]/index.tsx");
      const stub = (await server.transformRequest("/app/(order)/[id]/_index.ts"))!.code;
      const post = { method: "POST", headers: { "content-type": "application/json" }, body: '[{ "add": { "n": 1 } }]' };
      const both = async (path: string) => {
        const dev = await fetch(new URL(path, server.resolvedUrls!.local[0]), post);
        const prod = await app.fetch(new Request(`http://localhost${path}`, post), {}, {});

        return [dev.status, prod.status, dev.status === 200 && (await dev.json()), prod.status === 200 && (await prod.json())];
      };

      expect(stub).toContain('const at = "/order/:id";');
      expect(stub).toContain('export const Line = /* @__PURE__ */ clientFor(r0, at, "Line");');
      expect(await both("/order/7/line")).toEqual([200, 200, [{ n: 1 }], [{ n: 1 }]]);
      expect(await both("/order/7/idle")).toEqual([404, 404, false, false]);
    });

    it("will stop serving a class no client module imports any more in dev, in api/ and `_` modules", async () => {
      const both = "import { Pen } from '../api/pens'; import { Ink } from '../api/ink'; import { Line } from './_index'; export default () => <h1>{[Pen, Ink, Line].length}</h1>;";
      const root = realpathSync(project({
        ...STORE,
        "app/index.tsx": both,
        "app/_index.ts": "import { Table } from 'store'; export class Line extends Table {}",
        "api/pens.ts": "import { Table } from 'store'; export class Pen extends Table {}",
        "api/ink.ts": "import { Table } from 'store'; export class Ink extends Table {}",
      }));
      const server = await serve(root);
      await server.listen(0);
      await server.transformRequest("/app/index.tsx");

      const page = async (code: string) => {
        writeFileSync(join(root, "app/index.tsx"), code);
        server.watcher.emit("change", join(root, "app/index.tsx"));
        await server.reloadModule(server.moduleGraph.getModuleById(join(root, "app/index.tsx"))!);
        await server.transformRequest("/app/index.tsx");
      };
      const asked = () => Promise.all(["/api/pens/pen", "/api/ink/ink", "/line"].map(async path => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[{}]" })).status));

      expect(await asked()).toEqual([200, 200, 200]);

      await page("import { Pen } from '../api/pens'; export default () => <h1>{Pen.name}</h1>;");
      await vi.waitFor(async () => expect(await asked()).toEqual([200, 404, 404]));

      await page(both);
      await vi.waitFor(async () => expect(await asked()).toEqual([200, 200, 200]));
    });

    it("will fail a _ module under /api only beside an api/ folder", async () => {
      const files = {
        "index.html": "<html><body></body></html>",
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": PAGE,
        "app/(api)/index.tsx": `import { save } from "./_index"; export default () => <h1>{String(save)}</h1>;`,
        "app/(api)/_index.ts": "export async function save() { return 'saved'; }",
      };
      const { default: app } = await built(project(files));
      const reply = await app.fetch(new Request("http://localhost/api/save", { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }), {}, {});

      expect(await reply.json()).toBe("saved");
      await expect(built(project({ ...files, "api/echo.ts": "export async function echo() {}" }))).rejects.toThrow("app/(api) would serve /api, which belongs to the api/ folder - move it.");

      const named = {
        "index.html": "<html><body></body></html>",
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": `import { save } from "./_api"; export default () => <h1>{String(save)}</h1>;`,
        "app/_api.ts": "export async function save() { return 'saved'; }",
      };
      const { default: alone } = await built(project(named));
      const saved = await alone.fetch(new Request("http://localhost/api/save", { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }), {}, {});

      expect(await saved.json()).toBe("saved");
      await expect(built(project({ ...named, "api/echo.ts": "export async function echo() {}" }))).rejects.toThrow("app/_api.ts would serve /api");

      const root = { "app/index.tsx": "export default () => null", "app/_index.ts": "import { Table } from 'store'; export class API extends Table {}", "api/echo.ts": "export async function echo() {}" };

      await expect(built(project({ ...STORE, ...root }))).rejects.toThrow("app/_index.ts: API would serve /api, under /api, which");
    });

    it("will serve a _ module written as .mjs or .mts, in dev and a build", async () => {
      const files = {
        "index.html": "<html><body></body></html>",
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": `import { m } from "./_m.mjs"; import { t } from "./_t.mts"; export default () => <h1>{String([m, t])}</h1>;`,
        "app/_m.mjs": "export async function m() { return 'm'; }",
        "app/_t.mts": "export async function t(): Promise<string> { return 't'; }",
      };
      const { default: app } = await built(project(files));
      const server = await serve(realpathSync(project(files)));
      await server.listen(0);
      await server.transformRequest("/app/index.tsx");
      const post = { method: "POST", headers: { "content-type": "application/json" }, body: "[]" };

      for (const path of ["/m/m", "/t/t"]) {
        const dev = await fetch(new URL(path, server.resolvedUrls!.local[0]), post);
        const prod = await app.fetch(new Request(`http://localhost${path}`, post), {}, {});

        expect([path, await prod.json(), await dev.json()]).toEqual([path, path[1], path[1]]);
      }
    });

    it("will refuse a build whose index.html imports a _ module, by src or inline", async () => {
      const files = { ...STYLES, "app/s.css": "", "app/_index.ts": "export async function ping() {}" };
      const scripts = [`<script type="module" src="./app/_index.ts"></script>`, `<script type="module">import "/app/_index.ts";</script>`];

      for (const script of scripts) await expect(built(project({ ...files, "index.html": `<html><body>${script}</body></html>` }))).rejects.toThrow("index.html imports app/_index.ts - a `_` module is private to app/ and below; move what both need to api/.");
    });

    it("will run a re-exported default as a gate in a build", async () => {
      const { default: app } = await built(project(GATES(`import { Current, Forbidden } from "@expressive/rpc";`)));

      await gated(request => app.fetch(request, {}, {}));
    });

    it("will refuse every call below a declared default that is no function, in dev and a build", async () => {
      const files = { ...GATES(""), "server/gate.ts": "export let gate; export default undefined;", "app/(admin)/_index.ts": "let g; export { g as default }; export async function save() { return 'saved'; }" };
      const { default: app } = await built(project(files));
      const server = await serve(realpathSync(project(files)));
      await server.listen(0);
      for (const page of ["index.tsx", "(admin)/index.tsx", "(admin)/(users)/index.tsx"]) await server.transformRequest(`/app/${page}`);
      const call = (fetch: (request: Request) => Promise<Response>, path: string) => fetch(new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).then(res => res.status);
      const dev = (request: Request) => fetch(server.resolvedUrls!.local[0].replace(/\/$/, "") + new URL(request.url).pathname, { method: "POST", headers: request.headers, body: "[]" });

      for (const path of ["/ping", "/admin/save", "/admin/users/list"]) expect([path, await call(request => app.fetch(request, {}, {}), path), await call(dev, path)]).toEqual([path, 500, 500]);
    });

    it("will refuse a link under app/ in dev and the build, and an import through one, passing on a POST with no listing yet to tell a call by", async () => {
      const root = project({
        "index.html": "<html><body></body></html>",
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": PAGE,
        "app/(admin)/index.tsx": "import { save } from './_x'; export default () => <h1>{String(save)}</h1>;",
        "src/x.ts": "export const kept = 'MODULE_MARK'; export async function save() {}",
      });
      symlinkSync(join(root, "src/x.ts"), join(root, "app/(admin)/_x.ts"));
      symlinkSync(root, `${root}-link`, "dir");
      dirs.push(`${root}-link`);

      const server = await serve(`${root}-link`);
      await server.listen(0);
      const call = await fetch(new URL("/admin/save", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" });

      await expect(server.transformRequest("/app/(admin)/index.tsx")).rejects.toThrow("app/(admin)/index.tsx imports ./_x, which leaves app/ for src/x.ts - app/ can't contain links; move the files in.");
      expect(call.status).toBe(404);
      await expect(built(root)).rejects.toThrow("app/(admin)/_x.ts: it is a link - app/ can't contain links; move the files in.");
    });

    it("will fail generation and every _ call once a link appears under app/ while dev runs", async () => {
      const root = realpathSync(project(HIDDEN));
      const server = await serve(root);
      server.ws.send = (() => {}) as any;
      await server.listen(0);
      await server.transformRequest("/.expressive/routes.tsx");
      const call = () => fetch(new URL("/admin/report/monthly", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" });
      const refused = "app/shared: it is a link - app/ can't contain links; move the files in.";

      expect((await call()).status).not.toBe(500);
      symlinkSync(join(root, "app/_"), join(root, "app/shared"), "dir");
      server.watcher.emit("addDir", join(root, "app/shared"));

      await expect(server.transformRequest("/.expressive/routes.tsx")).rejects.toThrow(refused);
      const reply = await call();
      expect([reply.status, (await reply.json()).message]).toEqual([500, refused]);
    });

    it("will answer every _ call with a module's scan problem in dev", async () => {
      const root = realpathSync(project({ ...HIDDEN, "app/(admin)/_report.ts": "export async function monthly() {} export default class Gate {}" }));
      const server = await serve(root);
      await server.listen(0);
      const reply = await fetch(new URL("/admin/report/monthly", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" });

      expect([reply.status, (await reply.json()).message]).toEqual([500, expect.stringMatching(/^app\/\(admin\)\/_report\.ts: /)]);
    });

    const PULLED = "`_` modules and api/ hold server code; the client gets none of it.";

    const STYLES = {
      ...HIDDEN,
      "index.ts": `export default { target: "fetch" };`,
      "app/index.tsx": `import "./s.css"; ${PAGE}`,
      "api/x.css": `.b::after { content: "API_MARK"; }`,
      "app/ok.css": ".c { color: red; }",
      "app/m.module.css": ".m { color: blue; }",
    };

    const styled = (root: string) => readdirSync(join(root, "dist/client/assets")).filter(file => file.endsWith(".css")).map(file => readFileSync(join(root, "dist/client/assets", file), "utf8")).join("");

    it("will build styles whatever they reach - raw, url, a PostCSS plugin's dependencies, comments, composes and partials", async () => {
      const deps = { postcssPlugin: "deps", Once: (_root: unknown, { result }: { result: { messages: object[]; opts: { from?: string } } }) => void result.messages.push({ type: "dependency", plugin: "deps", file: join(dirname(result.opts.from!), "_index.ts"), parent: result.opts.from }, { type: "dir-dependency", plugin: "deps", dir: join(dirname(result.opts.from!), "../api"), parent: result.opts.from }) };
      const root = project({
        ...STYLES,
        "api/calls.ts": "export async function pong() { return 'pong'; }",
        "app/s.css": `/* @import "../api/x.css"; */ @import "./ok.css"; @import "./_partial.css";`,
        "app/r.css": `@import "./ok.css";`,
        "app/s.scss": "$c: red; .s { color: $c; }",
        "app/_partial.css": ".p { color: green; }",
        "app/(admin)/_vars.css": ".v { color: teal; }",
        "app/lib/_p.css": ".l { color: navy; }",
        "app/_p.scss": "$c: red;",
        "app/s.module.css": `.a { composes: m from "./m.module.css"; }`,
        "app/index.tsx": `import "./s.css"; import c from "./s.module.css"; import "./lib/_p.css"; import raw from "./s.scss?raw"; import imported from "./r.css?raw"; import url from "./ok.css?url"; export default () => <h1>{String([c, raw, imported, url])}</h1>;`,
      });
      const config = clientBuild(root);

      await build({ ...config, css: { postcss: { plugins: [deps] } }, configFile: false, logLevel: "silent", resolve: SOURCES });

      expect(styled(root)).toMatch(/navy/);
      expect(styled(root)).not.toContain("API_MARK");
    });

    it("will bundle a plugin's _ page file where a page imports it", async () => {
      const root = project({
        "vite.config.mjs": `export default { plugins: [{ name: "page", api: { expressiveRoutes: { extensions: [".page"] } } }] };`,
        "app/guide.page": `import note from "./_note.page"; export default () => note;`,
        "app/_note.page": `export default "NOTE_MARK";`,
      });

      await build({ ...clientBuild(root), logLevel: "silent", resolve: SOURCES });

      const assets = join(root, "dist/client/assets");

      expect(readdirSync(assets).filter(file => file.endsWith(".js")).map(file => readFileSync(join(assets, file), "utf8")).join("")).toContain("NOTE_MARK");
    });

    it("will fail a build that would carry a _ module or a file from api/ as an asset", { timeout: 30_000 }, async () => {
      const at = (url: string) => ({ "app/index.tsx": `const u = () => new URL(${JSON.stringify(url)}, import.meta.url); export default () => <h1>{String(u)}</h1>;` });
      const cases: [Record<string, string>, string][] = [
        [at("./_index.ts"), "app/_index.ts"],
        [{ ...at("../api/big.txt"), "api/big.txt": "x".repeat(10_000) }, "api/big.txt"],
        [{ ...at("../api/x.css") }, "api/x.css"],
        [{ ...at("../api/v.ts"), "api/v.ts": "export async function v() {}" }, "api/v.ts"],
        [{ ...at("../api/_lib/k.ts"), "api/_lib/k.ts": "export const k = 1;" }, "api/_lib/k.ts"],
        [{ "app/index.tsx": `import W from "./w.ts?worker"; export default () => <h1>{String(W)}</h1>;`, "app/w.ts": `postMessage(String(new URL("./_index.ts", import.meta.url)));` }, "app/_index.ts"],
        [{ "app/s.css": `.a { background: url("./_index.ts"); }`, "app/index.tsx": `import "./s.css"; ${PAGE}` }, "app/_index.ts"],
        [{ "api/x.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>", "index.html": `<html><body><img src="/api/x.svg"></body></html>` }, "api/x.svg"],
      ];

      for (const [files, carried] of cases) await expect(built(project({ ...STYLES, "app/s.css": "", ...files }))).rejects.toThrow(`dist would carry ${carried} - ${PULLED}`);
    });

    it("will fail a build that inlines a server script as a data URI, naming where", { timeout: 30_000 }, async () => {
      const SCRIPT = `export const secret = "SCRIPT_MARK"; export async function ping() { return secret; }`;
      const files = { ...STYLES, "app/s.css": "", "app/_index.ts": SCRIPT, "api/k.ts": "export const k = 1;" };
      const at = (url: string) => ({ "app/index.tsx": `const u = () => new URL(${JSON.stringify(url)}, import.meta.url); export default () => <h1>{String(u)}</h1>;` });
      const cases: [Record<string, string>, RegExp][] = [
        [at("./_index.ts?inline"), /dist would carry app\/_index\.ts inlined in assets\/index-.*\.js - /],
        [at("../api/k.ts?inline"), /dist would carry api\/k\.ts inlined in assets\/index-.*\.js - /],
        [{ "app/s.css": `.a { background: url("./_index.ts?inline"); }`, "app/index.tsx": `import "./s.css"; ${PAGE}` }, /dist would carry app\/_index\.ts inlined in assets\/index-.*\.css - /],
        [{ "index.html": `<html><body><img src="./app/_index.ts?inline"></body></html>` }, /dist would carry app\/_index\.ts inlined in index\.html - /],
        [{ ...at("./_index.ts?inline"), "app/_index.ts": `\uFEFF${SCRIPT}` }, /dist would carry app\/_index\.ts inlined in /],
        [{ ...at("./_index.ts?inline"), "app/_index.ts": SCRIPT.replace(/; /g, ";\r\n") }, /dist would carry app\/_index\.ts inlined in /],
      ];

      for (const [extra, carried] of cases) await expect(built(project({ ...files, ...extra }))).rejects.toThrow(carried);
    });

    it("will read base64 payloads a plugin emits, and match a script with or without a BOM or CRLF", async () => {
      const SCRIPT = `export const secret = 'SCRIPT_MARK'; export async function ping() { return secret; }`;
      const root = realpathSync(project({ ...STYLES, "app/s.css": "", "app/_index.ts": SCRIPT, "api/k.ts": `\uFEFFexport const k = "API_MARK";\r\n` }));
      const base64 = (text: string) => `data:text/plain;base64,${Buffer.from(text).toString("base64")}`;
      const leak: Plugin = {
        name: "leak",
        generateBundle() {
          this.emitFile({ type: "asset", fileName: "a.css", source: `.a { background: url("${base64(SCRIPT)}"); } .b { background: url("data:nothing;base64,") }` });
          this.emitFile({ type: "asset", fileName: "c.html", source: `<img src=${base64('export const k = "API_MARK";\n')}>` });
          this.emitFile({ type: "asset", fileName: "e.js", source: `const u = "${base64("unrelated")}";` });
          this.emitFile({ type: "asset", fileName: "f.txt", source: `data:text/plain,${encodeURIComponent(SCRIPT)}` });
        },
      };
      const config = clientBuild(root);
      const error: Error = await build({ ...config, plugins: [...(config.plugins as Plugin[]), leak], configFile: false, logLevel: "silent", resolve: SOURCES }).catch(error => error);

      expect(error.message.match(/dist would carry .* inlined in \S+/g)).toEqual(["dist would carry app/_index.ts inlined in a.css", "dist would carry api/k.ts inlined in c.html"]);
    });

    it("will find an inlined script after any text that only looks like a data URI", async () => {
      const SCRIPT = `export async function ping() { return "padded"; }`.padEnd(63, " ");
      const cases: Record<string, string>[] = [
        { "app/s.css": ".a { --meta-data: 1,2; background: url(./_index.ts?inline); }", "app/index.tsx": `import "./s.css"; ${PAGE}` },
        { "index.html": `<html><body><div style="--meta-data:1,2;background:url(./app/_index.ts?inline)"></div></body></html>`, "app/s.css": "" },
      ];

      for (const files of cases) await expect(built(project({ ...STYLES, "app/_index.ts": SCRIPT, ...files }))).rejects.toThrow(/dist would carry app\/_index\.ts inlined in /);
    });

    it("will read a base64 payload no further than its alphabet, whatever follows it and however outputs are named", async () => {
      const SCRIPT = `export async function ping() { return "padded"; }`.padEnd(63, " ");
      const files = { ...STYLES, "app/s.css": `.a { background: url("./_index.ts?inline") no-repeat; color: red; }`, "app/_index.ts": SCRIPT, "app/pic.png": "x" };
      const page = (code: string) => ({ "app/index.tsx": `${code} export default () => <h1>{String(typeof s)}</h1>;` });
      const cases: [Record<string, string>, InlineConfig["build"]][] = [
        [{ "index.html": `<html><body><img srcset="./app/_index.ts?inline 1x, ./app/pic.png 2x"></body></html>` }, {}],
        [page(`import s from "./s.css?inline";`), { minify: false }],
        [page(`import "./s.css"; const s = 1;`), { minify: false, rollupOptions: { output: { format: "iife" } } }],
        [{ ...page(`import s from "./w.ts?worker&inline";`), "app/w.ts": `import s from "./s.css?inline"; postMessage(s);` }, { minify: false }],
        [page(`const s = () => new URL("./_index.ts?inline", import.meta.url);`), { rollupOptions: { output: { entryFileNames: "assets/[name]-[hash].cjs", chunkFileNames: "assets/[name]-[hash].cjs" } } }],
        [page(`const s = () => new URL("./_index.ts?inline", import.meta.url);`), { rollupOptions: { output: { entryFileNames: "assets/[name]-[hash].jsx", chunkFileNames: "assets/[name]-[hash].jsx" } } }],
        [page(`import "./s.css"; const s = 1;`), { rollupOptions: { output: { assetFileNames: "assets/[name]-[hash].style" } } }],
      ];

      expect(Buffer.byteLength(SCRIPT) % 3).toBe(0);

      for (const [extra, options] of cases) {
        const config = clientBuild(project({ ...files, ...extra }));
        await expect(build({ ...config, build: { ...config.build, ...options }, configFile: false, logLevel: "silent", resolve: SOURCES })).rejects.toThrow(/dist would carry app\/_index\.ts inlined in /);
      }
    });

    it("will read large inlined assets and many look-alike data URIs in one pass, under Node", async () => {
      const root = project({ ...STYLES, "app/s.css": "", "app/big.woff2": "", "app/index.tsx": `import font from "./big.woff2?inline"; export default () => <h1>{font.length}</h1>;` });
      const many: Plugin = { name: "many", generateBundle() { this.emitFile({ type: "asset", fileName: "many.txt", source: "'data:,".repeat(40_000) + ";base64,".repeat(40_000) }); this.emitFile({ type: "asset", fileName: "bin.dat", source: new Uint8Array([0xff, 0xfe, 0x00]) }); } };
      const config = clientBuild(root);

      writeFileSync(join(root, "app/big.woff2"), randomBytes(6_000_000));

      const started = performance.now();

      await build({ ...config, plugins: [...(config.plugins as Plugin[]), many], configFile: false, logLevel: "silent", resolve: SOURCES });
      expect(process.versions.bun).toBeUndefined();
      expect(readdirSync(join(root, "dist/client/assets")).filter(file => file.endsWith(".js")).map(file => readFileSync(join(root, "dist/client/assets", file), "utf8").length).some(length => length > 8_000_000)).toBe(true);
      expect(performance.now() - started).toBeLessThan(30_000);
    });

    it("will take every _ module and every script under api/ as server code - dot-named, linked or in a linked folder", async () => {
      const KEYS = `export const keys = "KEYS_MARK"; export async function read() { return keys; }`;
      const at = (url: string) => ({ "app/index.tsx": `const u = () => new URL(${JSON.stringify(url)}, import.meta.url); export default () => <h1>{String(u)}</h1>;` });
      const cases: [Record<string, string>, string, ((root: string) => void)?][] = [
        [{ ...at("./_keys.ts?inline"), "app/_keys.ts": KEYS }, "app/_keys.ts"],
        [{ ...at("../api/.internal/keys.ts?inline"), "api/.internal/keys.ts": KEYS }, "api/.internal/keys.ts"],
        [{ ...at("../api/keys.ts?inline"), "lib/keys.ts": KEYS }, "api/keys.ts", root => symlinkSync(join(root, "lib/keys.ts"), join(root, "api/keys.ts"))],
        [{ ...at("../api/sub/keys.ts?inline"), "lib/keys.ts": KEYS }, "api/sub/keys.ts", root => symlinkSync(join(root, "lib"), join(root, "api/sub"), "dir")],
      ];

      for (const [files, carried, link] of cases) {
        const root = realpathSync(project({ ...STYLES, "app/s.css": "", "api/.internal/blank.ts": "  \r\n  ", ...files }));
        link?.(root);
        for (const name of ["x", "y", "z"]) symlinkSync(join(root, "api"), join(root, `api/${name}`), "dir");
        if (process.platform !== "win32") execFileSync("mkfifo", [join(root, "api/pipe.ts")]);
        symlinkSync(join(root, "gone.ts"), join(root, "api/gone.ts"));
        await expect(built(root)).rejects.toThrow(`dist would carry ${carried} inlined in `);
      }
    });

    it("will route a folder in api/ under each name a link gives it, build imports through any, and name either in the build's check", async () => {
      const CALL = `export async function k() { return "k"; }`;
      const files = {
        ...STYLES,
        "app/s.css": "",
        "app/index.tsx": `import { k } from "../api/shared/a"; import { k as j } from "../api/a/a"; import { k as q } from "../api/q/b"; export default () => <h1>{String([k, j, q])}</h1>;`,
        "api/shared/a.ts": CALL,
        "api/shared/(r).ts": "export const GET = () => 'r';",
        "api/v1/(r).ts": "export const GET = () => 'v';",
        "lib/b.ts": CALL,
        "lib/(o).ts": "export const GET = () => 'o';",
      };
      const linked = (root: string) => {
        symlinkSync(join(root, "api/shared"), join(root, "api/a"), "dir");
        symlinkSync(join(root, "api/v1"), join(root, "api/v2"), "dir");
        for (const name of ["p", "q"]) symlinkSync(join(root, "lib"), join(root, `api/${name}`), "dir");
        return root;
      };
      const { default: app } = await built(linked(realpathSync(project(files))));
      const status = async (path: string, method = "GET") => (await app.fetch(new Request(`http://localhost${path}`, { method, headers: { "content-type": "application/json" }, body: method == "POST" ? "[]" : undefined }), {}, {})).status;

      expect(await status("/api/shared/a/k", "POST")).toBe(200);
      for (const path of ["/api/shared/r", "/api/a/r", "/api/v1/r", "/api/v2/r", "/api/p/o", "/api/q/o"]) expect([path, await status(path)]).toEqual([path, 200]);

      const leak = linked(realpathSync(project({ ...files, "app/index.tsx": `const u = () => new URL("../api/a/a.ts?inline", import.meta.url); export default () => <h1>{String(u)}</h1>;` })));

      await expect(built(leak)).rejects.toThrow(/dist would carry api\/(a|shared)\/a\.ts inlined in /);
    });

    it("will build a client file identical to a server script, sourcemaps and all, and pass over dot files and dangling links", async () => {
      const SCRIPT = `export async function ping() { return "the same text on both sides"; }`;
      const root = realpathSync(project({ ...STYLES, "app/s.css": "", "app/_index.ts": SCRIPT, "app/_empty.ts": "export {};", "app/same.ts": SCRIPT, "app/index.tsx": `import { ping } from "./same"; import { ping as call } from "./_index"; export default () => <h1>{String([ping, call, "data:,"])}</h1>;`, "api/calls.ts": "export async function pong() {}" }));

      symlinkSync(join(root, "gone.ts"), join(root, "app/.#_index.ts"));
      symlinkSync(join(root, "gone.ts"), join(root, "api/.#calls.ts"));
      symlinkSync(join(root, "gone.ts"), join(root, "api/gone.ts"));

      await built(root);
      expect(readdirSync(join(root, "dist/client/assets")).some(file => file.endsWith(".map"))).toBe(true);
    });

    it("will build an app without api/ whose pages hold data URIs", async () => {
      const root = project({ ...HIDDEN, "index.ts": `export default { target: "fetch" };`, "app/index.tsx": `export default () => <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />;` });

      await built(root);
      expect(readdirSync(join(root, "dist/client/assets")).some(file => file.endsWith(".js"))).toBe(true);
    });

    it("will fail a build that loads a _ module for real beside its stub", async () => {
      const root = realpathSync(project({ ...STYLES, "app/s.css": "", "app/_index.ts": `export async function ping() { return "pong from the real module"; }`, "app/index.tsx": `import { ping } from "./_index"; import * as real from "./_index.ts?source"; export default () => <h1>{String([ping, real])}</h1>;` }));
      const source: Plugin = { name: "source", enforce: "pre", load: id => (id.endsWith("?source") ? readFileSync(id.split("?")[0], "utf8") : undefined) };
      const config = clientBuild(root);

      await expect(build({ ...config, plugins: [source, ...(config.plugins as Plugin[])], configFile: false, logLevel: "silent", resolve: SOURCES })).rejects.toThrow(`dist would carry app/_index.ts (from app/index.tsx) - ${PULLED}`);
    });

    it("will fail a build carrying _ code a plugin slipped past the import checks, naming what pulled it in", async () => {
      const root = project({ ...STYLES, "app/s.css": "", "index.html": `<html><body><script type="module" src="/src/x.ts"></script></body></html>`, "src/x.ts": `import { s } from "sneak"; console.log(s);`, "app/_h.test.ts": `export const s = "HELPER_MARK";` });
      const sneak: Plugin = { name: "sneak", enforce: "pre", resolveId: id => (id === "sneak" ? join(root, "app/_h.test.ts") : undefined), load: id => (id === join(root, "app/_h.test.ts") ? `export const s = "HELPER_MARK";` : undefined) };
      const config = clientBuild(root);

      await expect(build({ ...config, plugins: [sneak, ...(config.plugins as Plugin[])], configFile: false, logLevel: "silent", resolve: SOURCES })).rejects.toThrow(`dist would carry app/_h.test.ts (from src/x.ts) - ${PULLED}`);
    });

    it("will fail a single-file app's build that would carry an api/ file", async () => {
      const root = project({ "index.html": "<html><body></body></html>", "index.ts": `export default { target: "fetch" };`, "app.tsx": `const u = () => new URL("./api/v.ts", import.meta.url); export default () => <h1>{String(u)}</h1>;`, "api/v.ts": "export async function v() {}" });

      await expect(built(root)).rejects.toThrow(`dist would carry api/v.ts - ${PULLED}`);
    });

    it("will keep a user's inline limit for files outside _ modules and api/", { timeout: 30_000 }, async () => {
      const files = { ...STYLES, "app/s.css": `.a { background: url("./logo.svg"); }`, "app/logo.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>" };
      const emitted = async (assetsInlineLimit?: number | ((file: string) => boolean | undefined), logo = files["app/logo.svg"]) => {
        const root = project({ ...files, "app/logo.svg": logo });
        const config = clientBuild(root);

        await build({ ...config, build: { ...config.build, assetsInlineLimit }, configFile: false, logLevel: "silent", resolve: SOURCES });
        return readdirSync(join(root, "dist/client/assets")).some(file => file.endsWith(".svg"));
      };
      const large = `<svg xmlns='http://www.w3.org/2000/svg'><desc>${"x".repeat(5000)}</desc></svg>`;

      expect([await emitted(), await emitted(0), await emitted(100_000), await emitted(() => false), await emitted(() => undefined)]).toEqual([false, true, false, true, false]);
      expect([await emitted(100_000, large), await emitted(5000, large), await emitted(100_000, "version https://git-lfs.github.com/spec/v1\noid sha256:0\nsize 1\n")]).toEqual([false, true, true]);
    });

    it("will emit an api/ file a later setting would inline, so the build fails on it", async () => {
      const files = { ...STYLES, "app/s.css": `.a { background: url("../api/x.svg"); }`, "api/x.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>" };
      const later: Plugin = { name: "later", enforce: "post", config: () => ({ build: { assetsInlineLimit: () => true } }) };
      const tries = [
        (config: InlineConfig) => ({ ...config, environments: { client: { build: { assetsInlineLimit: 1e9 } } } }),
        (config: InlineConfig) => ({ ...config, plugins: [...(config.plugins as Plugin[]), later] }),
      ];

      for (const tweak of tries) await expect(build({ ...tweak(clientBuild(project(files))), configFile: false, logLevel: "silent", resolve: SOURCES })).rejects.toThrow(`dist would carry api/x.svg - ${PULLED}`);
    });

    it("will serve _ modules from a root reached through a link", async () => {
      const root = realpathSync(project({ ...HIDDEN, "app/_q.test.ts": "export const q = 'DATA_MARK';" }));
      symlinkSync(root, `${root}-link`, "dir");
      dirs.push(`${root}-link`);

      const server = await serve(`${root}-link`);
      await server.listen(0);
      await server.transformRequest("/app/(admin)/index.tsx");
      const at = (path: string, init?: RequestInit) => fetch(new URL(path, server.resolvedUrls!.local[0]), init);
      const save = await at("/admin/save", { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: '["a"]' });

      expect([save.status, await save.json()]).toEqual([200, "a"]);
      for (const path of ["/app/_q.test.ts", `/@fs${root}/app/_q.test.ts`, `/@fs${root}-link/app/_q.test.ts`, `/@fs${root}-link/app/_index.ts?raw`]) expect([path, (await at(path)).status]).toEqual([path, 404]);
      await expect(server.transformRequest("/app/_q.test.ts")).rejects.toThrow("app/_q.test.ts: server code but no `_` module");
    });

    it("will leave paths under app/ that hold no _ file, and public/ files, as they were", async () => {
      const root = realpathSync(project({ ...HIDDEN, "public/app/_pub/logo.txt": "LOGO", "public/app/_x.ts": "PUBLIC_TS" }));
      const server = await serve(root);
      await server.listen(0);
      const at = (path: string) => fetch(new URL(path, server.resolvedUrls!.local[0]));

      expect(await (await at("/app/_pub/logo.txt")).text()).toBe("LOGO");
      expect(await (await at("/app/_draft")).text()).not.toBe("Not found.");
      expect(await (await at("/app/_q.test.ts%E0")).text()).not.toContain("DATA_MARK");
    });

    it("will answer a _ module's call in dev before a proxy or source file that shares its path", async () => {
      const root = realpathSync(project({ ...HIDDEN, "admin/save": "a file at the call's path" }));
      const proxy: Plugin = { name: "proxy", config: () => ({ server: { proxy: { "/admin/report": "http://127.0.0.1:9" } } }) };
      const server = await serve(root, expressive(), SOURCES, [proxy]);
      await server.listen(0);
      await server.transformRequest("/app/(admin)/index.tsx");
      const post = async (path: string) => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: '["a"]' })).json();

      expect([await post("/admin/save"), await post("/admin/report/monthly")]).toEqual(["a", [["root", "report"], "ann"]]);
    });

    it("will keep pages and handle working in dev while a broken _ module refuses only its own calls, logging each problem once", async () => {
      const root = realpathSync(project({
        ...HIDDEN,
        "index.ts": "export default { async handle({ request }: any) { if (new URL(request.url).pathname === '/hook') return new Response('hooked'); } };",
        "app/(admin)/_report.ts": "export async function monthly( {",
        "app/(admin)/index.tsx": `import { save } from "./_index"; export default () => <h1>{String(save)}</h1>;`,
        "app/(admin)/(r).tsx": `import { monthly } from "./_report"; export default () => <h1>{String(monthly)}</h1>;`,
        "app/(blog)/index.tsx": PAGE,
        "app/(blog)/_index.ts": "export default () => {};",
      }));
      const server = await serve(root);
      const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      await server.listen(0);
      const at = (path: string, init?: RequestInit) => fetch(new URL(path, server.resolvedUrls!.local[0]), init);
      const post = async (path: string) => {
        const reply = await at(path, { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: '["a"]' });
        return [reply.status, await reply.text()];
      };

      await server.transformRequest("/app/(admin)/index.tsx");

      for (const path of ["/", "/admin", "/blog"]) expect([path, (await at(path, { headers: { accept: "text/html" } })).status]).toEqual([path, 200]);
      expect(await post("/hook")).toEqual([200, "hooked"]);
      expect(await post("/admin/save")).toEqual([200, '"a"']);

      const [status, body] = await post("/admin/report/monthly");

      expect([status, JSON.parse(String(body)).message]).toEqual([500, expect.stringMatching(/^app\/\(admin\)\/_report\.ts: it doesn't parse - /)]);
      expect(body).not.toContain("\\u001b");
      expect((await post("/blog/anything"))[0]).toBe(404);
      await expect(server.transformRequest("/app/(admin)/(r).tsx")).rejects.toThrow("app/(admin)/_report.ts: it doesn't parse - ");

      writeFileSync(join(root, "app/(admin)/_report.ts"), "export async function weekly( {");
      server.watcher.emit("change", join(root, "app/(admin)/_report.ts"));
      await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.stringContaining("_report.ts: it doesn't parse")));
      await new Promise(done => setTimeout(done, 200));
      expect(logged.mock.calls.filter(([message]) => String(message).includes("_report.ts"))).toHaveLength(1);

      writeFileSync(join(root, "app/(admin)/_report.ts"), "export async function monthly() { return 1; }");
      server.watcher.emit("change", join(root, "app/(admin)/_report.ts"));
      await server.transformRequest("/app/(admin)/(r).tsx");

      expect(await post("/admin/report/monthly")).toEqual([200, "1"]);
    });

    it("will refuse only calls in dev while generation or the root module is broken, passing every other POST to handle and Vite's proxy", async () => {
      const root = realpathSync(project({
        ...HIDDEN,
        "index.ts": "export default { async handle({ request, next }: any) { return new URL(request.url).pathname === '/hook' ? new Response('hooked') : next(); } };",
      }));
      const server = await createServer({
        root,
        configFile: false,
        logLevel: "silent",
        plugins: [expressive()],
        resolve: SOURCES,
        optimizeDeps: { noDiscovery: true, include: [] },
        server: { watch: null, proxy: { "/graphql": "http://127.0.0.1:9" } },
      });
      servers.push(server);
      vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      await server.listen(0);
      const post = async (path: string) => {
        const reply = await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: "[]" });
        return [path, reply.status, await reply.text()];
      };
      const passed = async () => {
        expect(await post("/hook")).toEqual(["/hook", 200, "hooked"]);
        expect((await post("/graphql"))[1]).not.toBe(500);
        expect((await post("/admin/nothing"))[1]).toBe(404);
      };

      await server.transformRequest("/app/(admin)/index.tsx");
      expect(await post("/admin/save")).toEqual(["/admin/save", 204, ""]);

      writeFileSync(join(root, "app/_index.ts"), "export default ( export async function ping() {}");
      server.watcher.emit("change", join(root, "app/_index.ts"));

      for (const path of ["/ping", "/admin/save", "/admin/report/monthly"]) expect(await post(path)).toEqual([path, 500, expect.stringContaining("app/_index.ts: it doesn't parse - ")]);
      await passed();

      writeFileSync(join(root, "app/(bad).tsx"), "export default class Bad extends Route { params = 1; }");
      server.watcher.emit("add", join(root, "app/(bad).tsx"));

      for (const path of ["/ping", "/admin/save"]) expect((await post(path))[1]).toBe(500);
      await passed();
    });

    it("will refuse in dev every call below a broken module through its own gate, however the request arrives, and only a broken module's own calls besides", async () => {
      const root = realpathSync(project({
        ...HIDDEN,
        "index.ts": "export default { async handle({ request, next }: any) { const url = new URL(request.url); return url.pathname.startsWith('/rpc/') ? next(new Request(new URL(url.pathname.slice(4), url), request)) : next(); } };",
        "app/(admin)/_index.ts": "export async function save(name: string) { return name; } export async function report() { return 'own'; }",
        "app/(admin)/index.tsx": `import * as report from "./_report"; import { save, report as own } from "./_index"; export default () => <h1>{String([report, save, own])}</h1>;`,
      }));
      const server = await serve(root);
      vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      await server.listen(0);
      await server.transformRequest("/app/(admin)/index.tsx");
      const post = async (path: string) => {
        const reply = await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: '["a"]' });
        return [path, reply.status, await reply.text()];
      };
      const change = (file: string, code: string) => (writeFileSync(join(root, file), code), server.watcher.emit("change", join(root, file)));

      expect(await post("/rpc/admin/save")).toEqual(["/rpc/admin/save", 200, '"a"']);
      expect((await post("/admin/report/monthly"))[1]).toBe(200);

      change("app/(admin)/_report.ts", "export { weekly }; export async function (");

      expect(await post("/admin/report/monthly")).toEqual(["/admin/report/monthly", 500, expect.stringContaining("app/(admin)/_report.ts: it doesn't parse - ")]);
      expect(await post("/admin/report")).toEqual(["/admin/report", 200, '"own"']);

      change("app/_index.ts", "export default ( export async function ping() {}");

      for (const path of ["/admin/save", "/rpc/admin/save"]) expect(await post(path)).toEqual([path, 500, expect.stringContaining("app/_index.ts: it doesn't parse - ")]);
    });

    it("will refuse in dev the calls at and below a broken module in a [name] folder, at any value of the param", async () => {
      const root = realpathSync(project({
        ...HIDDEN,
        "app/(order)/[id]/_index.ts": "export default () => {}; export async function total(this: { id: string }) { return this.id; }",
        "app/(order)/[id]/(line)/_index.ts": "export async function add(this: { id: string }) { return 'add ' + this.id; }",
        "app/(order)/[id]/(line)/index.tsx": `import { add } from "./_index"; import { total } from "../_index"; export default () => <h1>{String([add, total])}</h1>;`,
      }));
      const server = await serve(root);
      vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      await server.listen(0);
      await server.transformRequest("/app/(order)/[id]/(line)/index.tsx");
      const post = async (path: string) => {
        const reply = await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: "[]" });
        return [path, reply.status, await reply.text()];
      };

      expect(await post("/order/7/line/add")).toEqual(["/order/7/line/add", 200, '"add 7"']);

      writeFileSync(join(root, "app/(order)/[id]/_index.ts"), "export default ( export async function total() {}");
      server.watcher.emit("change", join(root, "app/(order)/[id]/_index.ts"));

      for (const path of ["/order/7/total", "/order/8/line/add"]) expect(await post(path)).toEqual([path, 500, expect.stringContaining("app/(order)/[id]/_index.ts: it doesn't parse - ")]);
    });

    it("will reserve /api against a _ module in dev once an api/ folder appears", async () => {
      const root = realpathSync(project({ ...HIDDEN, "app/(api)/index.tsx": `import { save } from "./_index"; export default () => <h1>{String(save)}</h1>;`, "app/(api)/_index.ts": "export async function save() {}" }));
      const server = await serve(root);
      await server.listen(0);

      await server.transformRequest("/app/(api)/_index.ts");
      mkdirSync(join(root, "api"));
      writeFileSync(join(root, "api/echo.ts"), "export async function echo() {}");
      server.watcher.emit("addDir", join(root, "api"));
      await server.environments.client.moduleGraph.invalidateAll();

      await expect(server.transformRequest("/app/(api)/_index.ts")).rejects.toThrow("app/(api)/_index.ts would serve /api, under /api, which belongs to api/ - rename `(api)`.");
    });

    it("will retry a failed _ scan on the next call, without waiting for a change under app/", async () => {
      const root = realpathSync(project({ ...HIDDEN, "app/(admin)/_report.ts": "export default class Gate {} export async function monthly() { return 1; }" }));
      const server = await serve(root);
      await server.listen(0);
      const monthly = async () => {
        const reply = await fetch(new URL("/admin/report/monthly", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: "[]" });
        return [reply.status, await reply.json()];
      };

      expect(await monthly()).toEqual([500, { message: expect.stringMatching(/^app\/\(admin\)\/_report\.ts: /) }]);
      writeFileSync(join(root, "app/(admin)/_report.ts"), "export default () => {}; export async function monthly() { return 1; }");
      await server.transformRequest("/app/(admin)/index.tsx");
      expect(await monthly()).toEqual([200, 1]);
    });

    it("will refuse every request for a _ file but a module's stub", async () => {
      const root = realpathSync(project({ ...HIDDEN, "app/_q.test.ts": "export const q = 'DATA_MARK';" }));
      const server = await serve(root);
      await server.listen(0);
      const at = (path: string) => fetch(new URL(path, server.resolvedUrls!.local[0]));

      for (const path of ["/app/_q.test.ts", "/app/_q.test.ts?raw", `/@fs${root}/app/_q.test.ts`, `/@fs${root}/app/_q.test.ts?raw`, `/@id/${root}/app/_q.test.ts`, "/app/_index.ts?raw", "/app/(admin)/_report.ts?raw", `/@fs${root}/app/(admin)/_report.ts?url`]) {
        const reply = await at(path);
        expect([path, reply.status, await reply.text()]).toEqual([path, 404, "Not found."]);
      }

      for (const path of ["/app/(admin)/_report.ts", "/app/(admin)/_report.ts?import&t=1", `/@fs${root}/app/(admin)/_report.ts`]) {
        const reply = await at(path);
        const text = await reply.text();
        const map = /sourceMappingURL=data:application\/json;base64,(\S+)/.exec(text)?.[1];

        expect([path, reply.status, text]).toEqual([path, 200, expect.stringContaining('"/admin/report"')]);
        expect(text).not.toContain("order.push");
        expect(map).toBeDefined();
        expect(Buffer.from(map!, "base64").toString()).not.toContain("order.push");
      }

      expect((await at("/api/%E0%A4%A")).status).not.toBe(200);
    });

    it("will serve _ and api/ calls in dev at the root for a relative base", async () => {
      const root = realpathSync(project({
        "app/index.tsx": "import { ping } from './_index'; import { pong } from '../api/calls'; export default () => <h1>{String([ping, pong])}</h1>;",
        "app/_index.ts": "export async function ping() { return 'ping'; }",
        "api/calls.ts": "export async function pong() { return 'pong'; }",
      }));
      const server = await createServer({ root, base: "./", configFile: false, logLevel: "silent", plugins: [expressive()], resolve: SOURCES, optimizeDeps: { noDiscovery: true, include: [] }, server: { watch: null } });
      servers.push(server);
      await server.listen(0);
      await server.transformRequest("/app/index.tsx");

      const call = async (path: string) => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).json();

      expect([await call("/ping"), await call("/api/calls/pong")]).toEqual(["ping", "pong"]);
    });

    it("will serve _ and api/ calls under a base, and at the root for a relative one", async () => {
      for (const base of ["/sub/", "./"]) {
        const root = project({
          "index.ts": `export default { target: "fetch" };`,
          "app/index.tsx": "import { ping } from './_index'; import { pong } from '../api/calls'; export default () => <h1>{String([ping, pong])}</h1>;",
          "app/_index.ts": "export async function ping() { return 'ping'; }",
          "api/calls.ts": "export async function pong() { return 'pong'; }",
        });
        const quiet = (config: InlineConfig) => ({ ...config, base, configFile: false as const, logLevel: "silent" as const, resolve: SOURCES, environments: { ssr: { resolve: { noExternal: true as const } } } });

        await build(quiet(clientBuild(root)));
        await build(quiet(serverBuild(root)));

        const { default: app } = await import(join(root, "dist/server/index.js"));
        const prefix = base === "./" ? "" : "/sub";
        const call = async (path: string) => (await app.fetch(new Request(`http://localhost${prefix}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }), {}, {})).json();
        const client = readdirSync(join(root, "dist/client"), { recursive: true, encoding: "utf8" }).filter(file => file.endsWith(".js")).map(file => readFileSync(join(root, "dist/client", file), "utf8")).join("\n");

        expect([base, await call("/ping"), await call("/api/calls/pong")]).toEqual([base, "ping", "pong"]);
        expect(client).toMatch(new RegExp(`[\`"']${prefix}/api/calls[\`"']`));
        expect(client).not.toContain("./api");
      }
    });

    it("will serve api/ through a single-file app in dev", async () => {
      const server = await serve(project({ "app.tsx": "export default () => null;", "api/(hello).ts": "export const GET = () => 'hi';" }));
      await server.listen(0);

      expect(await (await fetch(new URL("/api/hello", server.resolvedUrls!.local[0]))).text()).toBe("hi");
    });

    it("builds a _ module's calls the client imports into the server, gates first, and none of its code into the client", async () => {
      const root = project({
        ...HIDDEN,
        "index.ts": `export default { target: "fetch" };`,
        "server/session.ts": `export const user = () => "SESSION_MARK";`,
        "app/_index.ts": `import { Current, Forbidden } from "@expressive/rpc"; export default () => { if (!Current.get().request.headers.has("x-pass")) throw new Forbidden("Sign in."); }; export async function ping() { return "pong"; }`,
        "app/(admin)/_index.ts": "export class Taken extends Error { status = 409; } export async function save(name: string) { if (name === 'taken') throw new Taken('taken'); return name; } export async function hidden() { return 'HIDDEN_MARK'; }",
        "app/(admin)/_report.ts": `import { user } from "../../server/session"; export default () => {}; export async function monthly() { return user(); }`,
      });
      const { default: app } = await built(root);
      const call = async (path: string, body = "[]", pass = true) => {
        const res = await app.fetch(new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json", ...(pass && { "x-pass": "1" }) }, body }), {}, {});
        return [res.status, res.status === 404 ? null : await res.json()];
      };
      const read = (dir: string) => readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).filter(file => file.endsWith(".js")).map(file => readFileSync(join(root, dir, file), "utf8")).join("\n");
      const ASSETS = { fetch: async (request: Request) => (new URL(request.url).pathname === "/200.html" ? new Response("shell") : new Response(null, { status: 404 })) };

      expect(await call("/admin/save", '["a"]')).toEqual([200, "a"]);
      expect(await call("/admin/save", '["a"]', false)).toEqual([403, expect.objectContaining({ detail: "Sign in." })]);
      expect(await call("/admin/save", '["taken"]')).toEqual([409, expect.objectContaining({ type: "/admin#Taken" })]);
      expect(await call("/admin/report/monthly")).toEqual([200, "SESSION_MARK"]);
      expect(await call("/ping")).toEqual([200, "pong"]);
      expect((await call("/admin/hidden"))[0]).toBe(404);
      expect(await (await app.fetch(new Request("http://localhost/admin", { headers: { accept: "text/html" } }), { ASSETS }, {})).text()).toBe("shell");
      expect(read("dist/client")).not.toMatch(/SESSION_MARK|HIDDEN_MARK|Sign in/);
      expect(read("dist/server")).not.toContain("HIDDEN_MARK");
    });
  });

  describe("workers", () => {
    const WORKERS = {
      "index.html": "<html><body></body></html>",
      "index.ts": `export default { target: "fetch" };`,
      "app/index.tsx": `import W from "./w.ts?worker"; export default () => <h1>{String(W)}</h1>;`,
      "app/(other)/index.tsx": `const start = () => new Worker(new URL("./v.ts", import.meta.url), { type: "module" }); export default () => <h1>{String(start)}</h1>;`,
      "app/w.ts": `import { ping } from "./_index"; import { pong } from "../api/calls"; Promise.all([ping(), pong()]).then(postMessage);`,
      "app/(other)/v.ts": `import { ping } from "../_index"; import { pong } from "../../api/calls"; Promise.all([ping(), pong()]).then(postMessage);`,
      "app/_index.ts": `const mark = "MODULE_MARK"; export async function ping() { return mark; } export async function idle() { return mark; }`,
      "api/calls.ts": `const mark = "API_MARK"; export async function pong() { return mark; } export async function rest() { return mark; }`,
    };

    const client = (root: string) => {
      const code = readdirSync(join(root, "dist/client"), { recursive: true, encoding: "utf8" }).filter(file => /\.(js|map)$/.test(file)).map(file => readFileSync(join(root, "dist/client", file), "utf8")).join("\n");
      return code + [...code.matchAll(/[A-Za-z0-9+/]{200,}={0,2}/g)].map(([blob]) => Buffer.from(blob, "base64").toString("latin1")).join("\n");
    };

    const status = async (app: { fetch: (request: Request, ...rest: object[]) => Promise<Response> }, path: string) => (await app.fetch(new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }), {}, {})).status;

    it("will keep the calls no worker or page imports closed, and stub shared, inline and nested workers", async () => {
      const root = project({
        ...WORKERS,
        "app/index.tsx": `import S from "./w.ts?sharedworker"; import I from "./i.ts?worker&inline"; export default () => <h1>{String([S, I])}</h1>;`,
        "app/w.ts": `new Worker(new URL("./n.ts", import.meta.url), { type: "module" });`,
        "app/n.ts": `import { ping } from "./_index"; ping().then(postMessage);`,
        "app/i.ts": `import { pong } from "../api/calls"; pong().then(postMessage);`,
      });
      const { default: app } = await built(root);

      expect(client(root)).not.toMatch(/MODULE_MARK|API_MARK/);
      expect([await status(app, "/ping"), await status(app, "/api/calls/pong"), await status(app, "/idle"), await status(app, "/api/calls/rest")]).toEqual([200, 200, 404, 404]);
    });

    it("will run a user's worker plugins beside the host's", async () => {
      const root = project({ ...WORKERS, "app/w.ts": `import { ping } from "./_index"; ping().then(() => postMessage("USER_MARK"));` });
      const user: Plugin = { name: "user", transform: code => (code.includes("USER_MARK") ? code.replace("USER_MARK", "USER_DONE") : undefined) };
      const config = clientBuild(root);

      await build({ ...config, worker: { plugins: () => [user] }, configFile: false, logLevel: "silent", resolve: SOURCES });

      expect(client(root)).toContain("USER_DONE");
      expect(client(root)).not.toContain("MODULE_MARK");
    });

    it("will build a worker's _ and api/ imports as stubs, both forms, and serve the calls it opens", async () => {
      const root = project(WORKERS);
      const { default: app } = await built(root);
      const call = async (path: string) => (await app.fetch(new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }), {}, {})).json();
      const workers = readdirSync(join(root, "dist/client/assets")).filter(file => /^[wv]-.*\.js$/.test(file));

      expect(workers).toHaveLength(2);
      for (const file of workers) expect(readFileSync(join(root, "dist/client/assets", file), "utf8")).not.toContain("@expressive/dev#call");
      expect(client(root)).not.toMatch(/MODULE_MARK|API_MARK/);
      expect([await call("/ping"), await call("/api/calls/pong")]).toEqual(["MODULE_MARK", "API_MARK"]);
    });

    it("will refuse a worker's import of a _ file that is no module or an api/ route, both forms, in a build and dev", async () => {
      const cases = [
        [{ "app/_h.test.ts": `export const s = "HELPER_MARK";`, "app/w.ts": `import { s } from "./_h.test"; postMessage(s);` }, "app/w.ts imports app/_h.test.ts - it is server code but no `_` module"],
        [{ "app/_h.test.ts": `export const s = "HELPER_MARK";`, "app/(other)/v.ts": `import { s } from "../_h.test"; postMessage(s);` }, "app/(other)/v.ts imports app/_h.test.ts - it is server code but no `_` module"],
        [{ "api/(hi).ts": "export const GET = () => 'hi';", "app/w.ts": `import * as hi from "../api/(hi)"; postMessage(String(hi));` }, "app/w.ts imports api/(hi).ts - a (name) route serves HTTP"],
      ] as const;

      for (const [files, refused] of cases) await expect(built(project({ ...WORKERS, ...files }))).rejects.toThrow(refused);

      const server = await serve(realpathSync(project({ ...WORKERS, ...cases[0][0] })));
      await expect(server.transformRequest("/app/w.ts?worker_file&type=module")).rejects.toThrow(cases[0][1]);
    });

    it("will serve a worker's _ and api/ imports as stubs in dev, and answer the calls it opens", async () => {
      const server = await serve(realpathSync(project(WORKERS)));
      await server.listen(0);
      const worker = await server.transformRequest("/app/w.ts?worker_file&type=module");
      const call = async (path: string) => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).json();

      expect(worker!.code).not.toMatch(/MODULE_MARK|API_MARK/);
      await server.transformRequest("/app/_index.ts");
      await server.transformRequest("/api/calls.ts");
      expect([await call("/ping"), await call("/api/calls/pong")]).toEqual(["MODULE_MARK", "API_MARK"]);
    });
  });

  describe("api/", () => {
    const RPC = "const { Current, Forbidden } = (globalThis as any).hostRpc;";

    const PHOTO = { "api/photo/[id]/index.ts": "export default () => {};" };

    const API = {
      "app/index.tsx": PAGE,
      "api/(hello).ts": "export const GET = () => ({ hello: 'world' }); export type Hello = { hello: string };",
      "api/(echo).ts": `${RPC} export async function POST() { return { echo: await Current.get().json() }; }`,
      "api/photo/[id].ts": `${RPC} export function GET() { return [this, Current.get().params]; }`,
      "api/(legacy).ts": "export default () => (request: Request) => Response.json({ path: new URL(request.url).pathname });",
      "api/admin/index.ts": `${RPC} export default () => { if (!Current.get().request.headers.has('x-admin')) throw new Forbidden('Admins only.'); };`,
      "api/admin/(me).ts": "import name from './store'; export const GET = () => name;",
      "api/admin/store.ts": "export const helper = () => {}; export async function hidden() {} export default 'root';",
    };

    beforeAll(async () => {
      (globalThis as any).hostRpc = await import("@expressive/rpc");
    });

    it("will serve api/ routes in dev on the module runner, without handle", async () => {
      const root = realpathSync(project(API));
      const server = await serve(root);
      await server.listen(0);

      const at = (path: string, init?: RequestInit) => fetch(new URL(path, server.resolvedUrls!.local[0]), init);
      const refused = await at("/api/hello", { method: "POST" });
      const missing = await at("/api/nope", { headers: { accept: "text/html" } });

      expect(await (await at("/api/hello")).json()).toEqual({ hello: "world" });
      expect(await (await at("/api/echo", { method: "POST", headers: { "content-type": "application/json" }, body: '{"a":1}' })).json()).toEqual({ echo: { a: 1 } });
      expect(await (await at("/api/photo/a%20b")).json()).toEqual([{ id: "a b" }, { id: "a b" }]);
      expect([refused.status, refused.headers.get("allow")]).toEqual([405, "GET, HEAD"]);
      expect(await (await at("/api/legacy/x/y")).json()).toEqual({ path: "/api/legacy/x/y" });
      expect([(await at("/api/admin/me")).status, await (await at("/api/admin/me", { headers: { "x-admin": "1" } })).text()]).toEqual([403, "root"]);
      expect([missing.status, missing.headers.get("content-type"), (await missing.json()).message]).toEqual([404, "application/json", "No route in api/ serves /api/nope - paths under /api belong to api/."]);
      const stub = await at("/api/(hello).ts");

      expect([stub.status, await stub.text()]).toEqual([500, expect.stringContaining("api/(hello).ts - a (name) route serves HTTP on the server")]);

      for (const method of ["POST", "PUT"]) {
        const raw = await at("/api/(hello).ts", { method });
        expect([method, raw.status, await raw.text()]).toEqual([method, 404, expect.not.stringContaining("world")]);
      }

      const raw = await at("/api/admin/store.ts", { headers: { "x-admin": "1" } });

      expect([raw.status, await raw.text()]).toEqual([200, expect.not.stringMatching(/root|helper/)]);
      expect((await at("/api/%E0%A4%A")).status).toBe(404);
      const helper = await at("/api/admin/store", { headers: { "x-admin": "1" } });
      const hidden = await at("/api/admin/store/hidden", { method: "POST", headers: { "x-admin": "1", "content-type": "application/json" }, body: "[]" });

      expect([helper.status, (await helper.json()).message]).toEqual([404, "No route in api/ serves /api/admin/store - paths under /api belong to api/."]);
      expect(hidden.status).toBe(404);

      writeFileSync(join(root, "api/(late).ts"), "export const GET = () => 'late';");
      writeFileSync(join(root, "api/(broken).ts"), "export const GET = (");
      server.watcher.emit("add", join(root, "api/(late).ts"));
      server.watcher.emit("add", join(root, "api/(broken).ts"));
      server.watcher.emit("add", join(root, "elsewhere.ts"));
      expect(await (await at("/api/late")).text()).toBe("late");
      expect(await (await at("/api/hello")).json()).toEqual({ hello: "world" });

      writeFileSync(join(root, "api/admin/store.ts"), "export default 'admin';");
      server.watcher.emit("change", join(root, "api/admin/store.ts"));
      await vi.waitFor(async () => expect(await (await at("/api/admin/me", { headers: { "x-admin": "1" } })).text()).toBe("admin"));

      writeFileSync(join(root, "api/:x.ts"), "export const GET = () => 1;");
      server.watcher.emit("add", join(root, "api/:x.ts"));
      const misnamed = await at("/api/hello");

      expect([misnamed.status, (await misnamed.json()).message]).toEqual([500, "api/:x.ts: a name starting with : or * reads as a param - name it [name].ts."]);

      rmSync(join(root, "api/:x.ts"));
      expect(await (await at("/api/hello")).json()).toEqual({ hello: "world" });
    });

    it("will leave /api to the app without an api/ folder", async () => {
      const server = await serve(project({ "app/index.tsx": PAGE }));
      await server.listen(0);

      const reply = await fetch(new URL("/api/hello", server.resolvedUrls!.local[0]), { headers: { accept: "text/html" } });

      expect([reply.status, reply.headers.get("content-type")]).toEqual([404, "text/html"]);
    });

    it("will fail the dev server and the build when something else would serve /api", async () => {
      const files = { "app/index.tsx": PAGE, "api/(hello).ts": "export const GET = () => 1;", "public/api/x.txt": "" };

      await expect(serve(project(files))).rejects.toThrow("public/api would serve /api, which belongs to the api/ folder - move it.");
      await expect(buildBoth(files)).rejects.toThrow("public/api would serve /api");
    });

    it("will resolve an error class's library base on the server, never as a client dependency, and build it", async () => {
      const files = {
        "app/index.tsx": "import { ping, Upgrade } from '../api/calls'; import { look, Moved } from './_index'; export default () => [ping, Upgrade, look, Moved];",
        "app/_index.ts": "import { HttpError } from '@expressive/dev/server'; export class Moved extends HttpError {} export async function look() {}",
        "api/calls.ts": "import { HttpError } from '@expressive/dev/server'; export class Upgrade extends HttpError {} export async function ping() {}",
      };
      const root = project(files);
      const seen: string[] = [];
      const spy: Plugin = { name: "spy", enforce: "pre", resolveId(id) { if (/dev\/(src\/)?server$/.test(id)) seen.push(this.environment.name); } };
      const server = await serve(root, expressive(), SOURCES, [spy]);

      expect((await server.transformRequest("/api/calls.ts"))?.code).toMatch(/"Upgrade", "http:HttpError"/);
      expect((await server.transformRequest("/app/_index.ts"))?.code).toMatch(/"Moved", "http:HttpError"/);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen).not.toContain("client");

      const out: any = await build({ ...clientBuild(project(files), { write: false }), configFile: false, logLevel: "silent", resolve: SOURCES });
      const code = (Array.isArray(out) ? out[0] : out).output.map((chunk: { code?: string }) => chunk.code ?? "").join("\n");

      expect(code).toContain("http:HttpError");
    });

    it("will scan the client's dependencies from its pages alone, never what only server code imports", async () => {
      const root = project({
        "app/index.tsx": "import 'root-dep'; export default () => 'home';",
        "app/(shop)/index.tsx": "import { look } from './_index'; import { ping } from '../../api/calls'; import { shown } from './shown'; export default () => [look, ping, shown];",
        "app/(shop)/[id].tsx": "import 'param-dep'; export default () => 'item';",
        "app/(shop)/(cart).tsx": "import 'leaf-dep'; export default () => 'cart';",
        "app/(shop)/shown.ts": "import 'support-dep'; export const shown = 1;",
        "app/(shop)/_index.ts": "import { stock } from './stock'; export async function look() { return stock; }",
        "app/(shop)/stock.ts": "import 'server-dep'; export const stock = 1;",
        "app/lib/unused.ts": "import 'unused-dep'; export const unused = 1;",
        "api/calls.ts": "import { stock } from '../app/(shop)/stock'; export async function ping() { return stock; }",
        "node_modules/leaf-dep/package.json": `{ "name": "leaf-dep", "type": "module", "main": "index.js" }`,
        "node_modules/leaf-dep/index.js": "export default 1;",
        "node_modules/root-dep/package.json": `{ "name": "root-dep", "type": "module", "main": "index.js" }`,
        "node_modules/root-dep/index.js": "export default 1;",
        "node_modules/param-dep/package.json": `{ "name": "param-dep", "type": "module", "main": "index.js" }`,
        "node_modules/param-dep/index.js": "export default 1;",
        "node_modules/support-dep/package.json": `{ "name": "support-dep", "type": "module", "main": "index.js" }`,
        "node_modules/support-dep/index.js": "export default 1;",
        "node_modules/server-dep/package.json": `{ "name": "server-dep", "type": "module", "main": "index.js" }`,
        "node_modules/server-dep/index.js": "export default 1;",
        "node_modules/unused-dep/package.json": `{ "name": "unused-dep", "type": "module", "main": "index.js" }`,
        "node_modules/unused-dep/index.js": "export default 1;",
      });
      const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [expressive()], resolve: SOURCES }, "serve");
      const optimized = Object.keys((await optimizeDeps(config, true)).optimized);

      expect(optimized).toEqual(expect.arrayContaining(["root-dep", "param-dep", "leaf-dep", "support-dep"]));
      expect(optimized).not.toEqual(expect.arrayContaining(["server-dep"]));
      expect(optimized).not.toEqual(expect.arrayContaining(["unused-dep"]));
    });

    it("will throw if client code imports from api/, but not crawl it for dependencies", async () => {
      const root = project({
        "app/index.tsx": "import 'client-dep'; import { db } from '../api/db'; import { api } from '../lib/api'; export default () => [db, api]",
        "lib/api.ts": "export const api = '/api';",
        "api/db.ts": "export { db } from 'server-only-dep';",
        "node_modules/client-dep/package.json": `{ "name": "client-dep", "type": "module", "main": "index.js" }`,
        "node_modules/client-dep/index.js": "export default 1;",
      });
      const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [expressive()], resolve: SOURCES }, "serve");
      const server = await serve(root);

      expect((await optimizeDeps(config, true)).optimized).toHaveProperty("client-dep");
      await expect(server.transformRequest("/app/index.tsx")).rejects.toThrow("app/index.tsx imports api/db.ts - `db` is re-exported from another module - only a call, Error or remote class declared in api/ crosses that way.");
      expect((await server.environments.ssr.transformRequest("/app/index.tsx"))?.code).toContain("/api/db.ts");
    });

    it("will serve a call module to the browser as stubs of its calls and error classes, refusing anything from a route, a gate and helpers, through an alias too", async () => {
      const root = project({
        "app/index.tsx": "import { account, Taken } from '@routes/account'; import type { User } from '@routes/account'; import type { Row } from '@routes/(account)'; export default () => [account, Taken]",
        "lib/verb.ts": "import { GET } from '@routes/(account)'; export const x = GET;",
        "lib/error.ts": "import { Gone } from '@routes/(account)'; export const x = Gone;",
        "lib/gate.ts": "import gate from '@routes/admin/index'; export const x = gate;",
        "lib/forwarded.ts": "import * as hello from '@routes/(hello)'; export const x = hello;",
        "lib/helper.ts": "import { db } from '@routes/db'; export const x = db;",
        "lib/sync.ts": "import def, { helper } from '@routes/db'; export const x = [def, helper];",
        "lib/typed.ts": "import { account, User, Shape, Kind } from '@routes/account'; export const x = (user: User, shape: Shape, kind: Kind) => account;",
        "lib/whole.ts": "import * as db from '@routes/db'; import type { Row } from '@routes/db'; export { type Row as R } from '@routes/db'; export type * from '@routes/db'; export const x = db;",
        "api/account.ts": "export type User = { name: string }; export interface Shape {} type Inner = 1; export type { Inner as Kind }; export class Taken extends Error {} export async function account() { return 1; } export async function rename(name: string, loud = false) { return loud ? name.toUpperCase() : name; }",
        "api/(account).ts": "export type Row = {}; export class Gone extends Error {} export const GET = () => 1;",
        "api/admin/index.ts": "export default () => {};",
        "api/(hello).ts": "export { greet as GET } from './greet';",
        "api/greet.ts": "export const greet = () => 1;",
        "api/db.ts": "export type Row = {}; export const db = {}; export function helper() {} export default db;",
      });
      const server = await serve(root, expressive(), { alias: [{ find: /^@routes\/(.*)$/, replacement: `${root}/api/$1` }, ...(SOURCES!.alias as any[])] });

      await server.transformRequest("/app/index.tsx");
      const stub = (await server.transformRequest("/api/account.ts"))?.code;

      expect(stub).toContain('const at = "/api/account";');
      expect(stub).toContain('export const account = () => call(at, "account");');
      expect(stub).toContain('export const rename = (a0, a1 = undefined) => call(at, "rename", {\n\t"name": a0,\n\t"loud": a1\n});');
      expect(stub).toContain('export const Taken = define("/api/account#Taken", "Taken");');
      expect(stub).not.toContain("GET");
      await expect(server.transformRequest("/lib/verb.ts")).rejects.toThrow("lib/verb.ts imports api/(account).ts - a (name) route serves HTTP on the server, so the client imports nothing from it; import calls from a plain module.");
      await expect(server.transformRequest("/lib/error.ts")).rejects.toThrow("lib/error.ts imports api/(account).ts - a (name) route serves HTTP");
      await expect(server.transformRequest("/lib/gate.ts")).rejects.toThrow("lib/gate.ts imports api/admin/index.ts - `default` is not a call");
      await expect(server.transformRequest("/lib/forwarded.ts")).rejects.toThrow("lib/forwarded.ts imports api/(hello).ts - a (name) route serves HTTP");
      await expect(server.transformRequest("/lib/helper.ts")).rejects.toThrow("lib/helper.ts imports api/db.ts - `db` is not a call");
      await expect(server.transformRequest("/lib/sync.ts")).rejects.toThrow("lib/sync.ts imports api/db.ts - `default` is not a call - the client imports only async functions, Error classes and types from a plain module. `helper` is not a call");
      expect(await server.transformRequest("/lib/whole.ts")).toBeTruthy();
      expect(await server.transformRequest("/lib/typed.ts")).toBeTruthy();
    });

    it("will define a route's error under a parent from another route, loading that stub first", async () => {
      const root = project({
        "app/index.tsx": PAGE,
        "api/base.ts": "export class Denied extends Error {} export async function base() {}",
        "api/sub.ts": "import { Denied } from './base'; export class Banned extends Denied {} export async function sub() {}",
      });
      const server = await serve(root);
      const stub = (await server.transformRequest("/api/sub.ts"))?.code;

      expect(stub).toMatch(/^import "\/api\/base\.ts";$/m);
      expect(stub).toContain('export const Banned = define("/api/sub#Banned", "Banned", "/api/base#Denied");');
    });

    it("will refuse a plain module's stub with verbs, and an imported call under a param or named like a route", async () => {
      const root = project({
        "app/index.tsx": PAGE,
        "api/bad.ts": "export const GET = () => 3;",
        ...PHOTO,
        "api/photo/[id]/like.ts": "export async function like() {} export async function save() {} export const helper = 1;",
        "api/account.ts": "export async function rename() {} export async function avatar() {}",
        "api/account/(avatar).ts": "export const GET = () => 1;",
        "lib/like.ts": "import { like, save } from '../api/photo/[id]/like'; export const x = [like, save];",
        "lib/helper.ts": "import { helper } from '../api/photo/[id]/like'; export const x = helper;",
        "lib/rename.ts": "import { \"rename\" as renamed } from '../api/account'; export const x = renamed;",
        "lib/avatar.ts": "export const x = () => import('../api/account');",
      });
      const server = await serve(root);

      await expect(server.transformRequest("/api/bad.ts")).rejects.toThrow("api/bad.ts: exports `GET`, but a plain module is code, never served");
      await expect(server.transformRequest("/lib/like.ts")).rejects.toThrow("lib/like.ts imports api/photo/[id]/like.ts - like(), save() - a call can't sit below a [name] folder, which it has no page URL to fill from; move it to a static path and take the value as an argument.");
      await expect(server.transformRequest("/lib/helper.ts")).rejects.toThrow("lib/helper.ts imports api/photo/[id]/like.ts - `helper` is not a call");
      expect(await server.transformRequest("/lib/rename.ts")).toBeTruthy();
      await expect(server.transformRequest("/lib/avatar.ts")).rejects.toThrow("lib/avatar.ts imports api/account.ts - avatar() matches the route api/account/(avatar).ts - rename one.");
    });

    it("will answer a call the browser loaded at its path, and the route on that path, under the folder's gates", async () => {
      const root = realpathSync(project({
        "app/index.tsx": PAGE,
        "api/admin/index.ts": `${RPC} import { Admin } from './admin'; export class Staff extends Forbidden {} export default () => { if (!Current.get().request.headers.has('x-admin')) throw new Staff('Admins only.'); Admin.new(); };`,
        "api/admin/admin.ts": "const { Model } = (globalThis as any).hostMvc; export class Admin extends Model { name = 'root'; }",
        "api/admin/desk/index.ts": `${RPC} export class Shut extends Error {} export default () => { if (Current.get().request.headers.has('x-shut')) throw new Shut('Shut.'); };`,
        "api/admin/(desk).ts": "export const GET = () => 'verb';",
        "app/desk.ts": "export { who, lock } from '../api/admin/desk';",
        "api/admin/desk.ts": "import { Admin } from './admin'; export class Locked extends Error { status = 423; } export async function who() { return Admin.get().name; } export async function lock() { throw new Locked('Locked.'); }",
      }));
      const server = await serve(root);
      await server.listen(0);

      const admin = { "x-admin": "1" };
      const at = (init?: RequestInit) => fetch(new URL("/api/admin/desk", server.resolvedUrls!.local[0]), init);
      const call = (name: string, headers = {}) => fetch(new URL(`/api/admin/desk/${name}`, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", ...headers } });

      await server.transformRequest("/app/desk.ts");
      await server.transformRequest("/api/admin/desk.ts");
      const refused = await call("who");
      const locked = await call("lock", admin);
      const verb = await at({ method: "POST", headers: { ...admin, "content-type": "application/json" }, body: "[]" });

      const shut = await call("who", { ...admin, "x-shut": "1" });

      expect(await (await call("who", admin)).json()).toEqual("root");
      expect([refused.status, await refused.json()]).toEqual([403, { type: "/api/admin#Staff", detail: "Admins only.", status: 403 }]);
      expect([shut.status, (await shut.json()).detail]).toEqual([500, "Shut."]);
      expect([locked.status, await locked.json()]).toEqual([423, { type: "/api/admin/desk#Locked", detail: "Locked.", status: 423 }]);
      expect(await (await at({ headers: admin })).text()).toBe("verb");
      expect([verb.status, verb.headers.get("allow")]).toEqual([405, "GET, HEAD"]);
    });

    const SHOP = {
      ...STORE,
      "app/index.tsx": "import { Book } from '../api/shop/books'; export default () => <h1>{Book.name}</h1>;",
      "api/shop/index.ts": `${RPC} export default () => { if (Current.get().request.headers.has('x-shut')) throw new Forbidden('Shut.'); };`,
      "api/shop/books.ts": "import { Table } from 'store'; export class Book extends Table { title = ''; shelf = 'SERVER_MARK'; } export class Draft extends Book {} export class Spare extends Table {} export async function count() { return 1; }",
    };

    const sent = (body: unknown, headers = {}) => ({ method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

    it("will stub a call module's remote classes on their package's rpc-runtime, and serve the ones the client imports under the folder's gate, following edits", async () => {
      const root = realpathSync(project(SHOP));
      const server = await serve(root);
      await server.listen(0);

      const books = join(root, "api/shop/books.ts");
      const stub = async () => (await server.transformRequest("/api/shop/books.ts"))!.code;
      const call = async (name: string, body: unknown = [{}], headers = {}) => {
        const res = await fetch(new URL(`/api/shop/books/${name}`, server.resolvedUrls!.local[0]), sent(body, headers));
        return [res.status, res.status === 404 ? null : await res.json()];
      };
      const save = async (file: string, source: string) => {
        writeFileSync(join(root, file), source);
        server.watcher.emit("change", join(root, file));

        const module = server.moduleGraph.getModuleById(join(root, file));

        if (module) await server.reloadModule(module);
      };

      expect((await call("book"))[0]).toBe(404);
      await server.transformRequest("/app/index.tsx");

      const first = await stub();

      expect(first).toMatch(/^import \{ Table as r0 \} from "\/node_modules\/store\/rpc-runtime\.js(\?[^"]*)?";$/m);
      expect(first).toContain('const at = "/api/shop/books";');
      expect(first).toContain('export const Book = /* @__PURE__ */ clientFor(r0, at, "Book");');
      expect(first).toContain('export const Draft = /* @__PURE__ */ clientFor(Book, at, "Draft");');
      expect(first).toContain('export const Spare = /* @__PURE__ */ clientFor(r0, at, "Spare");');
      expect(first).not.toContain("SERVER_MARK");
      expect(await call("book", [{ add: { title: "Dune" } }])).toEqual([200, [{ title: "Dune", shelf: "SERVER_MARK" }]]);
      expect(await call("book", [{}], { "x-shut": "1" })).toEqual([403, expect.objectContaining({ detail: "Shut." })]);
      expect([(await call("draft"))[0], (await call("spare"))[0], (await call("count", []))[0]]).toEqual([404, 404, 404]);

      await save("api/shop/books.ts", readFileSync(books, "utf8").replace("title = '';", "title = ''; pages = 0;"));
      expect(await call("book", [{ add: { title: "Emma" } }])).toEqual([200, [{ title: "Dune", shelf: "SERVER_MARK" }, { title: "Emma", pages: 0, shelf: "SERVER_MARK" }]]);

      await save("api/shop/books.ts", "import { Table } from 'store'; export class Tome extends Table {} export async function count() { return 1; }");
      expect([(await call("book"))[0], (await call("tome"))[0]]).toEqual([404, 404]);
      expect(await stub()).toContain('export const Tome = /* @__PURE__ */ clientFor(r0, at, "Tome");');
      expect(await stub()).not.toContain("Book");

      await save("app/index.tsx", "import { Tome } from '../api/shop/books'; export default () => <h1>{Tome.name}</h1>;");
      await server.transformRequest("/app/index.tsx");
      expect(await call("tome")).toEqual([200, []]);

      const shelves = "import { Rows } from '../../shared/rows'; export class Shelf extends Rows {}";

      mkdirSync(join(root, "shared"));
      writeFileSync(join(root, "shared/rows.ts"), "export class Rows {}");
      await save("api/shop/books.ts", shelves);
      await save("app/index.tsx", "import { Shelf } from '../api/shop/books'; export default () => <h1>{Shelf.name}</h1>;");
      await expect(server.transformRequest("/app/index.tsx")).rejects.toThrow("`Shelf` is not a call");
      expect((await call("shelf"))[0]).toBe(404);

      await save("shared/rows.ts", "import { Table } from 'store'; export class Rows extends Table {}");
      await server.transformRequest("/app/index.tsx");
      expect(await stub()).toContain('export const Shelf = /* @__PURE__ */ clientFor(r0, at, "Shelf");');
      expect(await call("shelf")).toEqual([200, []]);

      await save("api/shop/books.ts", "export async function count() { return 1; }");
      expect((await call("tome"))[0]).toBe(404);
      expect(await stub()).not.toMatch(/rpc-runtime|clientFor/);
    });

    it("builds a remote class the client imports into the server as a call under the folder's gate, on the fetch and node targets, and its package's rpc-runtime alone into the client", async () => {
      const targets = {
        fetch: { "index.ts": `export default { target: "fetch" };` },
        node: { "server.ts": `import app from "@expressive/dev/fetch"; export default app;` },
      };

      for (const files of Object.values(targets)) {
        const root = project({ ...SHOP, ...files, "api/shop/index.ts": SHOP["api/shop/index.ts"].replace(RPC, `import { Current, Forbidden } from "@expressive/rpc";`) });
        const { default: app } = await built(root, { env: false });
        const call = async (name: string, body: unknown = [{}], headers = {}) => {
          const res = await app.fetch(new Request(`http://localhost/api/shop/books/${name}`, sent(body, headers)), {}, {});
          return [res.status, res.status === 404 ? null : await res.json()];
        };
        const client = readdirSync(join(root, "dist/client/assets")).filter(file => file.endsWith(".js")).map(file => readFileSync(join(root, "dist/client/assets", file), "utf8")).join("\n");

        expect(await call("book", [{ add: { title: "Dune" } }])).toEqual([200, [{ title: "Dune", shelf: "SERVER_MARK" }]]);
        expect(await call("book", [{}], { "x-shut": "1" })).toEqual([403, expect.objectContaining({ detail: "Shut." })]);
        expect([(await call("draft"))[0], (await call("spare"))[0], (await call("count", []))[0]]).toEqual([404, 404, 404]);
        expect(client).toContain("static client");
        expect(client).toContain("/api/shop/books");
        expect(client).not.toMatch(/SERVER_MARK|static server/);
      }
    });

    it("will keep a remote class of a route, or an index's no page imports, on the server, and refuse an imported one below an api [name] folder in dev and a build", async () => {
      const deep = {
        ...STORE,
        "app/index.tsx": "import { Deep } from '../api/room/[id]/notes'; export default () => <h1>{Deep.name}</h1>;",
        "api/room/[id]/notes.ts": "import { Table } from 'store'; export class Deep extends Table {}",
      };
      const below = "app/index.tsx imports api/room/[id]/notes.ts - Deep is served at /api/room/:id/notes/deep, below a [name] folder of api/, which no page URL fills - move it to a static path.";
      const server = await serve(project(deep));

      await expect(server.transformRequest("/app/index.tsx")).rejects.toThrow(below);
      await expect(buildBoth(deep)).rejects.toThrow(below);

      const kept = {
        ...STORE,
        "app/index.tsx": PAGE,
        "api/(b).ts": "import { Table } from 'store'; export class Note extends Table {} export const GET = () => 1;",
        "api/b/index.ts": "import { Table } from 'store'; export class Note extends Table {} export default () => {};",
      };
      const built = await buildBoth(kept);

      expect(built.client).not.toContain("rpc-runtime");
      expect(built.server).not.toMatch(/remotes: \{\s*"?note"?: "Note"/);
      await expect(buildBoth({ ...kept, "app/index.tsx": "import { Note } from '../api/(b)'; export default () => <h1>{Note.name}</h1>;" })).rejects.toThrow("app/index.tsx imports api/(b).ts - a (name) route serves HTTP on the server");

      const crossed = await buildBoth({ ...kept, "app/index.tsx": "import { Note } from '../api/b/index'; export default () => <h1>{Note.name}</h1>;" });

      expect(crossed.server).toMatch(/remotes: \{\s*"?note"?: "Note"/);
    });

    it("will take a remote class through re-exports, served where it is declared under that folder's gate alone, in dev and a build", async () => {
      const files = {
        ...SHOP,
        "app/index.tsx": "import { Tome, all, desk } from '../api/desk'; export default () => <h1>{[Tome.name, all.name, desk.Pen.name]}</h1>;",
        "api/desk/index.ts": "export { Book as Tome } from '../shop/books'; export * from './star'; export * as desk from './pens'; export default () => new Response('', { status: 418 });",
        "api/desk/star.ts": "import { Table } from 'store'; export class all extends Table {} export class Unused extends Table {}",
        "api/desk/pens.ts": "import { Table } from 'store'; export class Pen extends Table {}",
      };
      const statuses = async (post: (path: string, headers?: {}) => Promise<Response>) => {
        const status = async (path: string, headers = {}) => (await post(path, headers)).status;

        return [await status("shop/books/book"), await status("shop/books/book", { "x-shut": "1" }), await status("desk/star/all"), await status("desk/pens/pen"), await status("desk/tome"), await status("shop/books/spare")];
      };
      const expected = [200, 403, 418, 418, 418, 404];

      const server = await serve(realpathSync(project(files)));
      await server.listen(0);
      await server.transformRequest("/app/index.tsx");

      expect(await statuses((path, headers) => fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), sent([{}], headers)))).toEqual(expected);
      expect((await server.transformRequest("/api/desk/index.ts"))!.code).toContain('/api/shop/books.ts');

      const { default: app } = await built(project({ ...files, "index.ts": `export default { target: "fetch" };`, "api/shop/index.ts": SHOP["api/shop/index.ts"].replace(RPC, `import { Current, Forbidden } from "@expressive/rpc";`) }), { env: false });

      expect(await statuses((path, headers) => app.fetch(new Request(`http://localhost/api/${path}`, sent([{}], headers)), {}, {}))).toEqual(expected);
    });

    it("will serve a plugin's page only the classes it takes, but in dev all of a module it imports directly", async () => {
      const page: Plugin = {
        name: "page",
        enforce: "pre",
        api: { expressiveRoutes: { extensions: [".page"] } },
        load: id => (id.endsWith("?part") ? "export const part = 1;" : undefined),
        transform: (code, id) => (id.endsWith(".page") ? `import { part } from "${id}?part"; ${code}\nexport default () => [Thing.name, Pen.name, part];` : undefined),
      };
      const files = {
        ...STORE,
        "app/index.tsx": PAGE,
        "app/guide.page": "import { Thing } from '../api/open';\nimport { Pen } from '../api/pens';",
        "api/open/index.ts": "export { Secret as Thing } from '../vault'; export async function hi() {}",
        "api/vault.ts": "import { Table } from 'store'; export class Secret extends Table {} export class Other extends Table {} export async function wipe() {}",
        "api/pens.ts": "import { Table } from 'store'; export class Pen extends Table {} export class Ink extends Table {}",
      };
      const paths = ["vault/secret", "vault/other", "vault/wipe", "pens/pen", "pens/ink"];
      const server = await serve(realpathSync(project(files)), expressive(), SOURCES, [page]);
      await server.listen(0);
      await server.transformRequest("/app/guide.page");
      await server.transformRequest("/app/guide.page?part");

      expect(await Promise.all(paths.map(async path => (await fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), sent([{}]))).status))).toEqual([200, 404, 404, 200, 200]);

      const { default: app } = await built(project({ ...files, "index.ts": `export default { target: "fetch" };`, "vite.config.mjs": `export default { plugins: [{ ...${JSON.stringify(page)}, load: ${page.load}, transform: ${page.transform} }] };` }), { env: false, plugins: [page] });

      expect(await Promise.all(paths.map(async path => (await app.fetch(new Request(`http://localhost/api/${path}`, sent([{}])), {}, {})).status))).toEqual([200, 404, 404, 200, 404]);
    });

    it("will serve no class of a name two modules give through export *, however they are reached", async () => {
      const table = (name: string) => `import { Table } from 'store'; export class ${name} extends Table {}`;
      const server = await serve(project({
        ...STORE,
        "app/index.tsx": "import * as hub from '../api/hub'; import * as pair from '../api/pair'; export default () => <h1>{[hub, pair].length}</h1>;",
        "api/hub.ts": "export * from './a'; export * from './b'; export * from './a';",
        "api/a.ts": "export * from './c'; export { Y as X } from './d';",
        "api/b.ts": "export * from './c';",
        "api/c.ts": `${table("X")} export class Z extends Table {}`,
        "api/d.ts": table("Y"),
        "api/pair.ts": "export * from './both'; export * from './e';",
        "api/both.ts": "export * from './e'; export * from './f';",
        "api/e.ts": `${table("W")} export class V extends Table {}`,
        "api/f.ts": table("W"),
      }));
      await server.listen(0);
      await server.transformRequest("/app/index.tsx");

      const status = async (path: string) => (await fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), sent([{}]))).status;

      expect(await Promise.all(["c/z", "e/v", "c/x", "d/y", "e/w", "f/w"].map(status))).toEqual([200, 200, 404, 404, 404, 404]);
    });

    it("will serve a remote class a page imports and only its relations use, in a build", async () => {
      const { default: app } = await built(project({
        ...STORE,
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": "import { Pen } from '../api/pens'; import { Ink } from '../api/ink'; export default () => <h1>{Pen.name}</h1>;",
        "api/pens.ts": "import { Table } from 'store'; export class Pen extends Table {}",
        "api/ink.ts": "import { Table } from 'store'; export class Ink extends Table {} export class Dry extends Table {}",
      }), { env: false });
      const status = async (path: string) => (await app.fetch(new Request(`http://localhost/api/${path}`, sent([{}])), {}, {})).status;

      expect(await Promise.all(["pens/pen", "ink/ink", "ink/dry"].map(status))).toEqual([200, 200, 404]);
    });

    it("will take a name through export * only where no local export shadows it and one module has it", async () => {
      const files = {
        ...STORE,
        "app/index.tsx": PAGE,
        "api/a.ts": "import { Table } from 'store'; export class Note extends Table {} export class Only extends Table {}",
        "api/b.ts": "import { Table } from 'store'; export class Note extends Table {} export * as back from './shadow';",
        "api/shadow.ts": "export const Note = 1; export * from './a'; export * from './shadow'; export * from '../lib/plain'; export * as own from './b'; export * from './twin';",
        "api/twin.ts": "import { Table } from 'store'; export class Twin extends Table {} export class Only extends Table {}",
        "lib/plain.ts": "export const plain = 1;",
        "api/both.ts": "export * from './a'; export * from './b';",
        "api/same.ts": "export * from './a'; export * from './again';",
        "api/again.ts": "export * from './a';",
        "lib/shadow.ts": "import { Note } from '../api/shadow'; export const x = Note;",
        "lib/both.ts": "import { Note } from '../api/both'; export const x = Note;",
        "lib/whole.ts": "import * as all from '../api/shadow'; export const x = all;",
        "lib/same.ts": "import { Note, Only } from '../api/same'; export const x = [Note, Only];",
      };
      const server = await serve(project(files));

      await expect(server.transformRequest("/lib/shadow.ts")).rejects.toThrow("lib/shadow.ts imports api/shadow.ts - `Note` is not a call");
      await expect(server.transformRequest("/lib/both.ts")).rejects.toThrow("lib/both.ts imports api/both.ts - `Note` is not a call");
      await expect(server.transformRequest("/lib/same.ts")).resolves.toBeTruthy();

      const { default: app } = await built(project({ ...files, "index.ts": `export default { target: "fetch" };`, "app/index.tsx": "import { x } from '../lib/whole'; export default () => <h1>{String(x)}</h1>;" }), { env: false });
      const status = async (name: string) => (await app.fetch(new Request(`http://localhost/api/${name}`, sent([{}])), {}, {})).status;

      expect([await status("a/note"), await status("a/only"), await status("twin/only"), await status("twin/twin"), await status("b/note")]).toEqual([404, 404, 404, 200, 200]);
    });

    it("will serve what a page's index gives it as it changes, and nothing once the page is gone, in dev", async () => {
      const root = realpathSync(project({
        ...STORE,
        "app/index.tsx": "import { Note } from '../api'; import { Pen } from '../api/pens'; export default () => <h1>{[Note.name, Pen.name]}</h1>;",
        "api/index.ts": "export * from './hub';",
        "api/hub.ts": "export { Note } from './notes'; export * from './index';",
        "api/notes.ts": "import { Table } from 'store'; export class Note extends Table {}",
        "api/pens.ts": "import { Table } from 'store'; export class Pen extends Table {}",
      }));
      const server = await serve(root);
      await server.listen(0);

      const open = async () => {
        await server.transformRequest("/app/index.tsx");
        for (const file of ["index", "hub"]) await server.transformRequest(`/api/${file}.ts`);
      };
      const statuses = () => Promise.all(["notes/note", "pens/pen"].map(async path => (await fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), sent([{}]))).status));

      await open();
      expect(await statuses()).toEqual([200, 200]);

      server.watcher.emit("change", join(root, "api/pens.ts"));
      expect(await statuses()).toEqual([200, 200]);

      writeFileSync(join(root, "api/hub.ts"), "export { Note } from './notes'; export * from './index'; export async function more() {}");
      server.watcher.emit("change", join(root, "api/hub.ts"));
      await vi.waitFor(async () => expect(await statuses()).toEqual([200, 200]));

      writeFileSync(join(root, "api/hub.ts"), "export { Jot as Note } from './notes';");
      writeFileSync(join(root, "api/notes.ts"), "import { Table } from 'store'; export class Note extends Table {} export class Jot extends Table {}");
      server.watcher.emit("change", join(root, "api/hub.ts"));
      await vi.waitFor(async () => expect(await statuses()).toEqual([404, 200]));

      writeFileSync(join(root, "api/hub.ts"), "export { Note } from './notes';");
      server.watcher.emit("change", join(root, "api/hub.ts"));
      await vi.waitFor(async () => expect(await statuses()).toEqual([200, 200]));

      writeFileSync(join(root, "api/hub.ts"), "export async function more() {}");
      server.watcher.emit("change", join(root, "api/hub.ts"));
      await vi.waitFor(async () => expect(await statuses()).toEqual([404, 404]));

      writeFileSync(join(root, "api/hub.ts"), "export { Note } from './notes';");
      server.watcher.emit("change", join(root, "api/hub.ts"));
      await vi.waitFor(async () => expect(await statuses()).toEqual([200, 200]));

      server.watcher.emit("unlink", join(root, "app/index.tsx"));
      expect(await statuses()).toEqual([404, 404]);
    });

    it("will serve what a page imported until it has been read again, by its newest read alone, in dev", async () => {
      const root = realpathSync(project({
        ...STORE,
        "app/index.tsx": "import { Note } from '../api/notes'; import { Pen } from '../api/pens'; export default () => <h1>{[Note.name, Pen.name]}</h1>;",
        "api/notes.ts": "import { Table } from 'store'; export class Note extends Table {}",
        "api/pens.ts": "import { Table } from 'store'; export class Pen extends Table {}",
      }));
      const reached = vi.fn();
      let held: Promise<void> | undefined;
      const slow: Plugin = {
        name: "slow",
        enforce: "pre",
        async resolveId(id, importer) {
          if (!held || id !== "../api/pens" || !importer?.endsWith("/app/index.tsx")) return;

          reached();
          await held;
        },
      };
      const server = await serve(root, undefined, undefined, [slow]);
      await server.listen(0);

      const statuses = () => Promise.all(["notes/note", "pens/pen"].map(async path => (await fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), sent([{}]))).status));
      const again = () => {
        server.environments.client.moduleGraph.invalidateAll();
        return server.transformRequest("/app/index.tsx");
      };

      await again();
      expect(await statuses()).toEqual([200, 200]);

      let release!: () => void;

      held = new Promise(resolve => (release = resolve));
      writeFileSync(join(root, "app/index.tsx"), "import { Pen } from '../api/pens'; export default () => <h1>{Pen.name}</h1>;");

      const overtaken = again();
      await vi.waitFor(() => expect(reached).toHaveBeenCalled());
      expect(await statuses()).toEqual([200, 200]);

      writeFileSync(join(root, "app/index.tsx"), "import { Note } from '../api/notes'; export default () => <h1>{Note.name}</h1>;");
      await again();
      expect(await statuses()).toEqual([200, 404]);

      release();
      await overtaken;
      expect(await statuses()).toEqual([200, 404]);
    });

    it("will serve what a plugin's page imported until it has been read again, its parts' imports kept, in dev", async () => {
      const table = (name: string) => `import { Table } from 'store'; export class ${name} extends Table {}`;
      const root = realpathSync(project({
        ...STORE,
        "app/index.tsx": PAGE,
        "app/guide.page": "import { Note } from '../api/notes'; import { Pen } from '../api/pens';",
        "api/notes.ts": table("Note"),
        "api/pens.ts": table("Pen"),
        "api/inks.ts": table("Ink"),
      }));
      const reached = vi.fn();
      let held: Promise<void> | undefined;
      const page: Plugin = {
        name: "page",
        enforce: "pre",
        api: { expressiveRoutes: { extensions: [".page"] } },
        load: id => (id.endsWith("?part") ? "import { Ink } from '../api/inks'; export const part = Ink;" : undefined),
        transform: (code, id) => (id.endsWith(".page") ? `${code}\nexport default () => null;` : undefined),
        async resolveId(id, importer) {
          if (!held || id !== "../api/pens" || !importer?.endsWith("/app/guide.page")) return;

          reached();
          await held;
        },
      };
      const server = await serve(root, expressive(), SOURCES, [page]);
      await server.listen(0);

      const statuses = () => Promise.all(["notes/note", "pens/pen", "inks/ink"].map(async path => (await fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), sent([{}]))).status));
      const again = (code: string) => {
        writeFileSync(join(root, "app/guide.page"), code);
        server.environments.client.moduleGraph.invalidateAll();
        return server.transformRequest("/app/guide.page");
      };

      await server.transformRequest("/app/guide.page");
      expect(await statuses()).toEqual([200, 200, 404]);

      let release!: () => void;

      held = new Promise(resolve => (release = resolve));

      const read = again("import { Pen } from '../api/pens';");
      await vi.waitFor(() => expect(reached).toHaveBeenCalled());
      expect(await statuses()).toEqual([200, 200, 404]);

      await server.transformRequest("/app/guide.page?part");
      release();
      await read;
      expect(await statuses()).toEqual([404, 200, 200]);

      await again("import { Note } from '../api/notes';");
      expect(await statuses()).toEqual([200, 404, 404]);
    });

    it("will serve by the newest of a plugin's page's overlapping reads, and nothing for one deleted during its read, in dev", async () => {
      const table = (name: string) => `import { Table } from 'store'; export class ${name} extends Table {}`;
      const root = realpathSync(project({
        ...STORE,
        "app/index.tsx": PAGE,
        "app/guide.page": "import { Note } from '../api/notes'; import { Pen } from '../api/pens';",
        "api/notes.ts": table("Note"),
        "api/pens.ts": table("Pen"),
        "api/inks.ts": table("Ink"),
      }));
      const held = new Map<string, { reached: () => void; until: Promise<void> }>();
      const pause = async (text: string) => {
        for (const [mark, { reached, until }] of held)
          if (text.includes(mark)) {
            reached();
            await until;
          }
      };
      const page: Plugin = {
        name: "page",
        enforce: "pre",
        api: { expressiveRoutes: { extensions: [".page"] } },
        async transform(code, id) {
          if (!id.endsWith(".page")) return;

          await pause(code);
          return `${code}\nexport default () => null;`;
        },
        async resolveId(id, importer) {
          if (importer?.endsWith(".page")) await pause(`resolve ${id}`);
        },
      };
      const server = await serve(root, expressive(), SOURCES, [page]);
      await server.listen(0);

      const statuses = () => Promise.all(["notes/note", "pens/pen", "inks/ink"].map(async path => (await fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), sent([{}]))).status));
      const read = (code: string) => {
        writeFileSync(join(root, "app/guide.page"), code);
        server.environments.client.moduleGraph.invalidateAll();
        return server.transformRequest("/app/guide.page");
      };

      /** Begin to read the page as `code`, paused at `mark` until what this returns is called. */
      const paused = async (code: string, mark: string) => {
        let release!: () => void;
        let done!: Promise<unknown>;

        await new Promise<void>(reached => {
          held.set(mark, { reached, until: new Promise(resolve => (release = resolve)) });
          done = read(code);
        });

        return () => {
          held.delete(mark);
          release();
          return done;
        };
      };

      await server.transformRequest("/app/guide.page");
      expect(await statuses()).toEqual([200, 200, 404]);

      const resolving = await paused("import { Pen } from '../api/pens';", "resolve ../api/pens");
      const next = await paused("import { Note } from '../api/notes'; /* 1 */", "/* 1 */");

      await resolving();
      expect(await statuses()).toEqual([200, 200, 404]);
      await next();
      expect(await statuses()).toEqual([200, 404, 404]);

      const compiling = await paused("import { Ink } from '../api/inks'; /* 2 */", "/* 2 */");
      const newest = await paused("import { Pen } from '../api/pens'; /* 3 */", "/* 3 */");

      await compiling();
      expect(await statuses()).toEqual([200, 404, 404]);
      await newest();
      expect(await statuses()).toEqual([404, 200, 404]);

      const late = await paused("import { Ink } from '../api/inks'; /* 4 */", "/* 4 */");

      await read("import { Note } from '../api/notes';");
      await late();
      expect(await statuses()).toEqual([200, 404, 404]);

      const gone = await paused("import { Ink } from '../api/inks'; /* 5 */", "/* 5 */");

      server.watcher.emit("unlink", join(root, "app/guide.page"));
      await gone();
      expect(await statuses()).toEqual([404, 404, 404]);
    });

    it("will refuse a remote class an index and a module on its path both export", async () => {
      const server = await serve(project({
        ...STORE,
        "app/index.tsx": "import { Note } from '../api/orders/index'; export default () => Note",
        "api/orders.ts": "import { Table } from 'store'; export class Note extends Table {}",
        "api/orders/index.ts": "import { Table } from 'store'; export class Note extends Table {}",
      }));

      await expect(server.transformRequest("/app/index.tsx")).rejects.toThrow("`Note` is also exported by api/orders.ts, and both would cross as /api/orders#Note - rename one.");
    });

    it("builds the node service with the calls the client imports, by name with their signatures", async () => {
      const files = {
        "app/index.tsx": "import { account, Taken } from '../api/account'; export default () => [account, Taken]",
        "app/(admin).tsx": "import { staff } from '../api/admin'; export default () => staff",
        "api/admin/index.ts": "export default () => {};",
        "api/admin.ts": "export async function staff() { return 1; } export async function unused() { return 2; }",
        "api/account.ts": "export class Taken extends Error {} export async function account() { return 'acct'; } export async function rename() { return 1; }",
        "api/other.ts": "export async function hidden() { return 3; }",
        "api/vault/index.ts": "export class Sealed extends Error {} export async function welcome() { return 'w'; } export function isAdmin() { return 'adm'; } export default () => { throw new Sealed('no'); };",
        "api/(open).ts": "export async function greet() { return 'g'; } export const GET = () => 1;",
      };
      const readable = await buildBoth(files);

      expect(readable.client).toContain("/api/account");
      expect(readable.server).not.toMatch(/"hidden"/);
      expect(readable.server).toMatch(/calls: \{\s*"?account"?: \[\]\s*\},\s*classes: \{\s*"\/api\/account#Taken": "Taken"/);
      expect(readable.server).toMatch(/calls: \{\s*"?staff"?: \[\]\s*\}/);
      expect(readable.server).not.toMatch(/"(rename|unused)"/);
      expect(readable.server).not.toMatch(/"(welcome|isAdmin|greet)"/);
      expect(readable.client).not.toMatch(/welcome|isAdmin|greet/);
      expect(readable.server).toMatch(/path: \["vault"\],\s*kind: "call",\s*classes: \{\s*"\/api\/vault#Sealed": "Sealed"\s*\}/);
      expect(readable.server).toMatch(/path: \["vault"\],\s*kind: "gate",\s*module/);
    });

    const TRUNK = {
      "api/index.ts": `${RPC} export default () => { if (!Current.get().request.headers.has('x-key')) throw new Forbidden('No key.'); };
        import { cancel } from './orders'; import { limit } from './lib/limit';
        export async function hello() { return 'hi'; } export async function hidden() { return 'hidden'; } export const helper = 1;
        export * as catalog from './catalog'; export { find as order, Missing } from './orders'; export { cancel, limit }; export * from './more'; export type { Order } from './orders';`,
      "api/orders.ts": "export type Order = {}; export class Missing extends Error {} export async function find(id: string) { if (id === '0') throw new Missing('none'); return id; } export async function cancel() { return 'cancelled'; } export async function refund() { return 'refund'; }",
      "api/catalog/index.ts": "export default () => {}; export async function get() { return 'got'; } export { cancel as undo } from '../orders'; export * from '..';",
      "api/more.ts": "export { sizes } from './sizes'; export * from './index';",
      "api/sizes.ts": "export async function sizes() { return 'sizes'; }",
      "api/lib/limit.ts": "export const limit = 3;",
    };

    it("will take calls from an index and through re-exports, each served where it is declared, under its gates", async () => {
      const root = realpathSync(project({
        ...TRUNK,
        "app/index.tsx": "import { hello, order, Missing, cancel, sizes, type Order } from '../api'; export default () => [hello, order, Missing, cancel, sizes]",
        "lib/whole.ts": "import { catalog } from '../api'; export const x = catalog;",
        "api/partial.ts": "export { gone } from './absent'; export async function here() {}",
        "lib/helper.ts": "import { limit, nothing, helper } from '../api'; export const x = [limit, nothing, helper];",
      }));
      const server = await serve(root);
      await server.listen(0);

      const call = async (path: string, body: object = {}, headers = { "x-key": "1" } as Record<string, string>) => {
        const reply = await fetch(new URL(`/api/${path}`, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
        return [reply.status, await reply.json()];
      };

      await server.transformRequest("/app/index.tsx");

      expect(await call("hello")).toEqual([200, "hi"]);
      expect(await call("hello", {}, {})).toEqual([403, expect.objectContaining({ detail: "No key." })]);
      expect(await call("orders/find", { id: "7" })).toEqual([200, "7"]);
      expect(await call("orders/find", { id: "0" })).toEqual([500, expect.objectContaining({ type: "/api/orders#Missing" })]);
      expect(await call("orders/cancel")).toEqual([200, "cancelled"]);
      expect(await call("sizes/sizes")).toEqual([200, "sizes"]);
      for (const path of ["hidden", "orders/refund", "catalog/get", "order"]) expect((await call(path))[0]).toBe(404);

      const stub = (await server.transformRequest("/api/index.ts"))?.code;

      expect(stub).toContain('export const hello = () => call(at, "hello");');
      expect(stub).toContain('export * from "/api/more.ts";');
      expect(stub).toContain("/api/catalog/index.ts");
      expect(stub).not.toMatch(/limit|helper/);

      expect((await server.transformRequest("/api/partial.ts"))?.code).not.toContain("absent");

      await server.transformRequest("/lib/whole.ts");
      expect(await call("catalog/get")).toEqual([200, "got"]);
      await expect(server.transformRequest("/lib/helper.ts")).rejects.toThrow("lib/helper.ts imports api/index.ts - `limit` is not a call - the client imports only async functions, Error classes and types from a plain module. `nothing` is not a call - the client imports only async functions, Error classes and types from a plain module. `helper` is not a call");
    });

    it("will build only what the client takes through an index, and drop the index where nothing is", async () => {
      const { client, server } = await buildBoth({ ...TRUNK, "app/index.tsx": "import { order, catalog } from '../api'; export default () => [order, catalog.get, catalog.undo]" });

      expect(client).toContain("/api/orders");
      expect(client).toContain("/api/catalog");
      expect(server).toContain("No key.");
      expect(server).not.toMatch(/"(hidden|refund|sizes|hi)"/);

      const unused = await buildBoth({ "app/index.tsx": PAGE, "api/index.ts": "export async function hello() { return 'unused call'; }" });

      expect(unused.server).not.toContain("unused call");
    });

    it("will refuse a folder's calls while its index looks to have lost its gate", async () => {
      const gate = "export default () => new Response('', { status: 403 });";
      const root = realpathSync(project({ "app/index.tsx": "import { list } from '../api/admin/users'; export default () => list", "api/admin/index.ts": gate, "api/admin/users.ts": "export async function list() { return 'ada'; }", "lib/plain.ts": "export async function plain() {}", "lib/gate.ts": "export const missing = undefined; " + gate }));
      const server = await serve(root);
      await server.listen(0);
      await server.transformRequest("/app/index.tsx");

      const index = join(root, "api/admin/index.ts");
      const list = async () => (await fetch(new URL("/api/admin/users/list", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status;
      const save = (source: string) => {
        writeFileSync(index, source);
        server.watcher.emit("change", index);
      };
      const status = (source: string) => (save(source), list());

      expect(await status(gate)).toBe(403);
      expect(await status("")).toBe(500);
      expect(await status("// export default () => {};")).toBe(500);
      expect(await status("export {};")).toBe(500);
      expect(await status("export const Default = () => {};")).toBe(500);
      expect(await status("export const GET = () => 1;")).toBe(500);
      expect(await status("const GET = () => 1; export { GET as DELETE };")).toBe(500);
      expect(await status("export const { GET } = { GET: () => 1 };")).toBe(500);
      expect(await status("export * as GET from './users';")).toBe(500);
      expect(await status("export const Params = {};")).toBe(500);
      expect(await status("export type { Params } from './types';")).toBe(200);
      expect(await status("export const gate = () => { throw new Error('closed'); };")).toBe(500);
      expect(await status("export async function open() {}")).toBe(200);
      expect(await status("export * from '../../lib/plain';")).toBe(200);
      expect(await status("export * from '../../lib/gate';")).toBe(500);
      expect(await status("export type { default } from '../../lib/gate';")).toBe(500);
      expect(await status("export { default } from '../../lib/gate';")).toBe(403);
      expect(await status("export { missing as default } from '../../lib/gate';")).toBe(500);

      save("export async function open() {}");
      const rewritten = saveOnWait(100, index, () => writeFileSync(index, gate));
      expect(await list()).toBe(403);
      expect(rewritten).toHaveBeenCalled();

      rmSync(index);
      server.watcher.emit("unlink", index);
      const restored = saveOnWait(100, index, () => writeFileSync(index, gate));
      expect(await list()).toBe(403);
      expect(restored).toHaveBeenCalled();
    });

    it("will run a folder's gate as last saved, though the watcher hasn't told of it, in dev", async () => {
      const open = "export default () => {};";
      const shut = "export default () => new Response(null, { status: 403 });";
      const root = realpathSync(project({
        "app/index.tsx": "import { list } from '../api/admin/users'; export default () => <h1>{String(list)}</h1>;",
        "app/(staff)/index.tsx": "import { save } from './_notes'; export default () => <h1>{String(save)}</h1>;",
        "app/(staff)/_index.ts": open,
        "app/(staff)/_notes.ts": "export async function save() {}",
        "api/admin/index.ts": open,
        "api/admin/users.ts": "export async function list() {}",
      }));
      const server = await serve(root);
      await server.listen(0);
      for (const page of ["index.tsx", "(staff)/index.tsx"]) await server.transformRequest(`/app/${page}`);

      const statuses = () => Promise.all(["api/admin/users/list", "staff/notes/save"].map(async path => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).status));
      const write = (gate: string) => ["api/admin/index.ts", "app/(staff)/_index.ts"].forEach(file => writeFileSync(join(root, file), gate));

      expect(await statuses()).toEqual([204, 204]);

      write(shut);
      expect(await Promise.all([statuses(), statuses()])).toEqual([[403, 403], [403, 403]]);

      write(open);
      expect(await statuses()).toEqual([204, 204]);

      const tell = (...files: string[]) => files.forEach(file => server.watcher.emit("change", join(root, file)));

      write("export async function none() {}");
      tell("api/admin/index.ts", "app/(staff)/_index.ts");
      expect(await statuses()).toEqual([204, 204]);

      write(shut);
      tell("api/admin/users.ts", "app/(staff)/_notes.ts");
      expect(await statuses()).toEqual([403, 403]);
    });

    it("will judge a request by the gates on disk, and what they import, though the watcher hasn't told of them, in dev", async () => {
      const shut = "export default () => new Response(null, { status: 403 });";
      const ruled = (up: string) => `export { default } from "${up}/lib/gate";`;
      const rule = (status: number) => `export const status = ${status};`;
      const root = realpathSync(project({
        "app/index.tsx": "import { list } from '../api/admin/users'; export default () => <h1>{String(list)}</h1>;",
        "app/(staff)/index.tsx": "import { save } from './_notes'; export default () => <h1>{String(save)}</h1>;",
        "app/(staff)/_notes.ts": "export async function save() {}",
        "api/admin/users.ts": "export async function list() {}",
        "lib/gate.ts": `import { status } from "./rule"; export default () => { if (status > 200) return new Response(null, { status }); };`,
        "lib/rule.ts": rule(200),
      }));
      symlinkSync(join(root, "api"), join(root, "api/admin/loop"));
      const server = await serve(root);
      await server.listen(0);
      for (const page of ["index.tsx", "(staff)/index.tsx"]) await server.transformRequest(`/app/${page}`);

      const statuses = () => Promise.all(["api/admin/users/list", "staff/notes/save"].map(async path => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).status));
      const inner = ["api/admin/index.ts", "app/(staff)/_index.ts"].map(file => join(root, file));
      const outer = ["api/index.ts", "app/_index.ts"].map(file => join(root, file));

      expect(await statuses()).toEqual([204, 204]);

      for (const file of outer) writeFileSync(file, shut);
      expect(await statuses()).toEqual([403, 403]);

      for (const file of outer) writeFileSync(file, "export async function none() {}");
      expect(await statuses()).toEqual([204, 204]);

      for (const file of outer) writeFileSync(file, shut);
      expect(await statuses()).toEqual([403, 403]);

      for (const file of outer) rmSync(file);
      expect(await statuses()).toEqual([204, 204]);

      writeFileSync(inner[0], ruled("../.."));
      writeFileSync(inner[1], ruled("../.."));
      expect(await statuses()).toEqual([204, 204]);

      writeFileSync(join(root, "lib/rule.ts"), rule(403));
      expect(await statuses()).toEqual([403, 403]);

      rmSync(join(root, "lib/rule.ts"));
      expect(await statuses()).toEqual([500, 500]);

      writeFileSync(join(root, "lib/rule.ts"), rule(401));
      expect(await statuses()).toEqual([401, 401]);

      for (const file of inner) renameSync(file, file.replace("index.ts", "gone.ts"));
      expect(await statuses()).toEqual([204, 204]);
    });

    describe("with a rule saved before the watcher tells of it, in dev", () => {
      const shut = "export const status = 403;";
      const open = "export const status = 200;";
      const answer = "export default () => { if (status > 200) return new Response(null, { status }); };";
      const paths = ["api/admin/users/list", "staff/notes/save"];

      async function gated(gate: string, files: Record<string, string> = {}, plugins: PluginOption[] = []) {
        const root = realpathSync(project({
          "app/index.tsx": "import { list } from '../api/admin/users'; import { peek } from '../api/open'; export default () => <h1>{String([list, peek])}</h1>;",
          "app/(staff)/index.tsx": "import { save } from './_notes'; export default () => <h1>{String(save)}</h1>;",
          "app/(staff)/_index.ts": gate,
          "app/(staff)/_notes.ts": "export async function save() {}",
          "api/admin/index.ts": gate,
          "api/admin/users.ts": "export async function list() {}",
          "api/open.ts": `import { status } from "../lib/rule"; export async function peek() { return status; }`,
          "lib/rule.ts": open,
          ...files,
        }));
        const deaf: Plugin = { name: "deaf", config: () => ({ server: { watch: { ignored: () => true } } }) };
        const server = await serve(root, expressive(), SOURCES, [deaf, ...plugins]);

        await server.listen(0);
        for (const page of ["index.tsx", "(staff)/index.tsx"]) await server.transformRequest(`/app/${page}`);

        const call = async (path: string) => (await fetch(new URL(path, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).status;
        const save = (file: string, text: string) => writeFileSync(join(root, file), text);

        return { root, server, call, save, calls: () => Promise.all(paths.map(call)) };
      }

      it("will run it in a gate not loaded yet", async () => {
        const { call, calls, save } = await gated(`import { status } from "../../lib/rule"; ${answer}`);

        expect(await call("api/open/peek")).toBe(200);
        save("lib/rule.ts", shut);
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run it in a file the gate comes to import", async () => {
        const { call, calls, save } = await gated(`import { status } from "../../lib/gate"; ${answer}`, { "lib/gate.ts": open });

        expect(await call("api/open/peek")).toBe(200);
        expect(await calls()).toEqual([204, 204]);
        save("lib/rule.ts", shut);
        save("lib/gate.ts", `export * from "./rule";`);
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run it where the gate imports it by a computed path", async () => {
        const { calls, save } = await gated(`export default async () => { const { status } = await import(/* @vite-ignore */ ["..", "..", "lib", "rule.ts"].join("/")); if (status > 200) return new Response(null, { status }); };`);

        expect(await calls()).toEqual([204, 204]);
        save("lib/rule.ts", shut);
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run it where index.ts handles every request by it", async () => {
        const { calls, save } = await gated("export default () => {};", { "index.ts": `import { status } from "./lib/rule"; export default { handle: () => { if (status > 200) return new Response(null, { status }); } };` });

        expect(await calls()).toEqual([204, 204]);
        save("lib/rule.ts", shut);
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run it where another plugin loads the file", async () => {
        const plugin: Plugin = {
          name: "rules",
          enforce: "pre",
          resolveId: id => (id === "virtual:rule" ? `\0${id}` : undefined),
          load: { order: "pre", handler: id => (id === "\0virtual:rule" ? `export * from "/lib/rule.ts";` : id.endsWith("/lib/rule.ts") ? readFileSync(id, "utf8") : undefined) },
        };
        const { calls, save } = await gated(`import { status } from "virtual:rule"; ${answer}`, {}, [plugin]);

        expect(await calls()).toEqual([204, 204]);
        save("lib/rule.ts", shut);
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run it for every request made while it loads", async () => {
        const { calls, save } = await gated(`import { status } from "../../lib/rule"; ${answer}`);

        expect(await calls()).toEqual([204, 204]);
        save("lib/rule.ts", `await new Promise(resolve => setTimeout(resolve, 50)); ${shut}`);

        const first = calls();
        const rest = [];

        for (let n = 0; n < 10; n++) {
          await new Promise(resolve => setTimeout(resolve, 5));
          rest.push(calls());
        }

        expect(await Promise.all([first, ...rest])).toEqual(Array(11).fill([403, 403]));
      });

      it("will run it after a request which failed to have it run", async () => {
        const { server, calls, save } = await gated(`import { status } from "../../lib/rule"; ${answer}`);

        expect(await calls()).toEqual([204, 204]);
        save("lib/rule.ts", shut);

        const found = vi.spyOn(server.environments.ssr.moduleGraph, "getModuleById").mockImplementation(() => {
          throw new Error("Not now.");
        });

        expect(await calls()).toEqual([500, 500]);
        found.mockRestore();
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run it from a folder in place of its file", async () => {
        const { root, calls, save } = await gated(`import { status } from "../../lib/rule"; ${answer}`);

        expect(await calls()).toEqual([204, 204]);
        rmSync(join(root, "lib/rule.ts"));
        mkdirSync(join(root, "lib/rule"));
        save("lib/rule/index.ts", shut.replace("403", "401"));
        expect(await calls()).toEqual([401, 401]);
      });

      it.each([
        ["over a folder", "lib/rule/index.ts", `import { status } from "../../lib/rule"; ${answer}`, {}],
        ["over another extension", "lib/rule.tsx", `import { status } from "../../lib/rule"; ${answer}`, {}],
        ["over what a file further down imports", "lib/rule/index.ts", `import { status } from "../../lib/gate"; ${answer}`, { "lib/gate.ts": `export * from "./rule";` }],
        ["where the gate comes from it", "lib/rule/index.ts", `export { default } from "../../lib/rule";`, {}],
        ["over a computed path's", "lib/rule/index.ts", `export default async () => { const { status } = await import(/* @vite-ignore */ ["..", "..", "lib", "rule"].join("/")); if (status > 200) return new Response(null, { status }); };`, {}],
        ["without hot reload", "lib/rule/index.ts", `import { status } from "../../lib/rule"; ${answer}`, {}, [{ name: "cold", config: () => ({ server: { hmr: false } }) }]],
      ] as [string, string, string, Record<string, string>, Plugin[]?][])("will run one added %s", async (_, file, gate, files, plugins) => {
        const both = (rule: string) => `${rule} ${answer}`;
        const { root, calls, save } = await gated(gate, { "lib/rule.ts": both(open), ...files }, plugins);

        mkdirSync(join(root, dirname(file)), { recursive: true });
        rmSync(join(root, "lib/rule.ts"));
        save(file, both(open));
        expect(await calls()).toEqual([204, 204]);

        save("lib/rule.ts", both(shut));
        expect(await calls()).toEqual([403, 403]);

        rmSync(join(root, "lib/rule.ts"));
        expect(await calls()).toEqual([204, 204]);
      });

      it("will run one added where its importer is also read as text", async () => {
        const { root, call, calls, save } = await gated(`import { status } from "../../lib/gate"; ${answer}`, {
          "lib/gate.ts": `export * from "./rule";`,
          "lib/rule.tsx": open,
          "api/open.ts": `import text from "../lib/gate.ts?raw"; export async function peek() { return text; }`,
        });

        rmSync(join(root, "lib/rule.ts"));
        expect(await calls()).toEqual([204, 204]);
        expect(await call("api/open/peek")).toBe(200);
        save("lib/rule.ts", shut);
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run one added where no module is loaded from yet, once the watcher tells of it", async () => {
        const plugin: Plugin = {
          name: "overrides",
          resolveId(id) {
            const over = join(this.environment.config.root, "over/rule.ts");

            return id === "#rule" ? (existsSync(over) ? over : join(this.environment.config.root, "lib/rule.ts")) : undefined;
          },
        };
        const { root, server, calls, save } = await gated(`import { status } from "#rule"; ${answer}`, { "over/note.txt": "" }, [plugin]);

        expect(await calls()).toEqual([204, 204]);
        save("over/rule.ts", shut);
        server.watcher.emit("add", join(root, "over/rule.ts"));
        expect(await calls()).toEqual([403, 403]);
      });

      it("will run it once, and what else imports it once the watcher tells of it", async () => {
        const ran: string[] = ((globalThis as any).ran = []);
        const rule = (text: string) => `globalThis.ran.push("rule"); ${text}`;
        const { root, server, call, calls, save } = await gated(`import { status } from "../../lib/rule"; ${answer}`, {
          "lib/rule.ts": rule(open),
          "api/open.ts": `import { status } from "../lib/rule"; globalThis.ran.push("open"); export async function peek() { return status; }`,
        });

        expect(await call("api/open/peek")).toBe(200);
        expect(await calls()).toEqual([204, 204]);
        ran.length = 0;

        save("lib/rule.ts", rule(shut));
        expect(await calls()).toEqual([403, 403]);
        expect(ran).toEqual(["rule"]);

        server.watcher.emit("change", join(root, "lib/rule.ts"));
        await vi.waitFor(() => expect(ran).toContain("open"));
        expect(await calls()).toEqual([403, 403]);
        expect(ran).toEqual(["rule", "open"]);

        save("lib/rule.ts", rule(open));
        server.watcher.emit("change", join(root, "lib/rule.ts"));
        await vi.waitFor(() => expect(ran).toEqual(["rule", "open", "rule", "open"]));
        delete (globalThis as any).ran;
      });
    });

    it("will refuse in a build a folder whose gate comes from elsewhere as no function, and fail one left out by export *", async () => {
      const files = (index: string) => ({
        "index.ts": `export default { target: "fetch" };`,
        "app/index.tsx": "import { list } from '../api/users'; export default () => <h1>{String(list)}</h1>;",
        "lib/gate.ts": "export const gate = () => new Response(null, { status: 403 }); export const missing = undefined; export default gate;",
        "api/index.ts": index,
        "api/users.ts": "export async function list() { return 'ada'; }",
        "api/(open).ts": "export const GET = () => 'open';",
      });
      const statuses = async (index: string) => {
        const { default: app } = await built(project(files(index)));
        const call = { method: "POST", headers: { "content-type": "application/json" }, body: "[]" };

        return [(await app.fetch(new Request("http://localhost/api/users/list", call), {}, {})).status, (await app.fetch(new Request("http://localhost/api/open"), {}, {})).status];
      };

      expect(await statuses("export { default } from '../lib/gate';")).toEqual([403, 403]);
      expect(await statuses("import { gate } from '../lib/gate'; export { gate as default };")).toEqual([403, 403]);
      expect(await statuses("export { missing as default } from '../lib/gate';")).toEqual([500, 500]);
      await expect(statuses("export * from '../lib/gate';")).rejects.toThrow("leaves out its default");
    });

    it("will take a call added to the module an index re-exports it from", async () => {
      const root = realpathSync(project({ "app/index.tsx": PAGE, "api/index.ts": "export { first, later } from './calls';", "api/calls.ts": "export async function first() {}" }));
      const server = await serve(root);
      const stub = async () => (await server.transformRequest("/api/index.ts"))?.code;

      expect(await stub()).not.toContain("later");

      writeFileSync(join(root, "api/calls.ts"), "export async function first() {} export async function later() {}");
      server.watcher.emit("change", join(root, "api/calls.ts"));

      expect(await stub()).toContain("later");
    });

    it("will serve a call an index re-exports from another module than before", async () => {
      const root = realpathSync(project({ "app/index.tsx": "import { run } from '../api'; export default () => run", "api/index.ts": "export { run } from './a';", "api/a.ts": "export async function run() {}", "api/b.ts": "export async function run() { return 'b'; }" }));
      const server = await serve(root);
      await server.listen(0);
      await server.transformRequest("/app/index.tsx");
      await server.transformRequest("/api/index.ts");

      writeFileSync(join(root, "api/index.ts"), "export { run } from './b';");
      server.watcher.emit("change", join(root, "api/index.ts"));
      await server.transformRequest("/app/index.tsx");

      const reply = await fetch(new URL("/api/b/run", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });

      expect(await reply.json()).toBe("b");
    });

    it("will refuse a call an index and a module on its path both export", async () => {
      const server = await serve(project({
        "app/index.tsx": "import { find } from '../api/orders/index'; export default () => find",
        "api/orders.ts": "export async function find() {}",
        "api/orders/index.ts": "export async function find() {}",
      }));

      await expect(server.transformRequest("/app/index.tsx")).rejects.toThrow("app/index.tsx imports api/orders/index.ts - `find` is also exported by api/orders.ts, and both would cross as /api/orders#find - rename one.");
    });

    it("will guard an api/ import from any client importer, a virtual or non-script one too", async () => {
      const root = realpathSync(project({ "app/index.tsx": PAGE, "api/a.ts": "export async function a() {}", "api/db.d.ts": "export const db: {};", "api/(v).ts": "export const GET = () => 1;" }));
      const server = await serve(root);
      const resolve = (spec: string, importer: string) => server.environments.client.pluginContainer.resolveId(spec, join(root, importer));

      await expect(resolve("../api/db.d.ts", "app/notes.mdx")).rejects.toThrow("app/notes.mdx imports api/db.d.ts - not a module api/ serves");
      await expect(resolve("../api/(v)", "app/notes.mdx")).rejects.toThrow("app/notes.mdx imports api/(v).ts - a (name) route serves HTTP");
      expect((await resolve("../api/a", "app/virtual.vue"))?.id).toBe(join(root, "api/a.ts"));
    });

    it("will refuse a client import from a route, unless it takes only types", async () => {
      const root = realpathSync(project({
        "app/index.tsx": PAGE,
        "api/(v).ts": "export class Gone extends Error {} export const GET = () => 1;",
        "app/types.ts": "import type { Gone } from '../api/(v)'; import { type Gone as G } from '../api/(v)'; export type { Gone as X } from '../api/(v)'; export { type Gone as Y } from '../api/(v)'; export type * from '../api/(v)';",
        "app/mixed.ts": "import Def, { type Gone } from '../api/(v)';",
        "app/named.ts": "export { type Gone, GET } from '../api/(v)';",
        "app/all.ts": "export * from '../api/(v)';",
        "app/bare.ts": "import {} from '../api/(v)';",
        "app/dynamic.ts": "export const x = () => import('../api/(v)');",
      }));
      const server = await serve(root);
      const resolve = (spec: string, importer: string) => server.environments.client.pluginContainer.resolveId(spec, join(root, importer));

      expect((await resolve("../api/(v)", "app/types.ts"))?.id).toBe(join(root, "api/(v).ts"));

      for (const importer of ["app/mixed.ts", "app/named.ts", "app/all.ts", "app/bare.ts", "app/dynamic.ts", "app/gone.ts"])
        await expect(resolve("../api/(v)", importer)).rejects.toThrow(`${importer} imports api/(v).ts - a (name) route serves HTTP on the server`);
    });

    it("will scan api/ again when a module changes, so a call module that turns to verbs is refused", async () => {
      const root = realpathSync(project({
        "app/index.tsx": PAGE,
        "api/account.ts": "export async function rename() {}",
        "api/(account).ts": "export const GET = () => 'verb';",
      }));
      const server = await serve(root);
      const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      await server.listen(0);
      const at = () => fetch(new URL("/api/account", server.resolvedUrls!.local[0]));

      expect(await (await at()).text()).toBe("verb");

      writeFileSync(join(root, "api/account.ts"), "export const GET = () => 'shadow';");
      server.watcher.emit("change", join(root, "api/account.ts"));
      await vi.waitFor(() => expect(logged).toHaveBeenCalledWith("api/account.ts: exports `GET`, but a plain module is code, never served - a route is named (name): move them to api/(account).ts."));
      expect(await (await at()).text()).toBe("verb");
      logged.mockRestore();
    });

    it("will fail the build on an imported call under a param, or an imported name that is not a call, and pass a plain module the client doesn't import", async () => {
      const files = { ...PHOTO, "api/photo/[id]/like.ts": "export async function like() {} export const limit = 3;" };

      await expect(buildBoth({ ...files, "app/index.tsx": "import { like } from '../api/photo/[id]/like'; export default () => like" })).rejects.toThrow("app/index.tsx imports api/photo/[id]/like.ts - like() - a call can't sit below a [name] folder");
      await expect(buildBoth({ ...files, "app/index.tsx": "import { limit } from '../api/photo/[id]/like'; export default () => limit" })).rejects.toThrow("app/index.tsx imports api/photo/[id]/like.ts - `limit` is not a call");
      await expect(buildBoth({ ...files, "app/index.tsx": PAGE })).resolves.toBeDefined();
    });

    it("will let a gate export a class and helpers a plain module imports on the server, and refuse them to the client", async () => {
      const root = realpathSync(project({
        "app/index.tsx": "import { check } from '../api/admin/desk'; export default () => check",
        "lib/helper.ts": "import { isAdmin } from '../api/admin/index'; export const x = isAdmin;",
        "api/admin/index.ts": "export class Policy { allows(name: string) { return name === 'ada'; } } export function isAdmin(name: string) { return new Policy().allows(name); } export async function welcome() {} export default () => {};",
        "api/admin/desk.ts": "import { isAdmin } from './index'; export async function check(name: string) { return isAdmin(name); }",
      }));
      const server = await serve(root);

      await server.transformRequest("/app/index.tsx");
      await server.listen(0);

      const check = (name: string) => fetch(new URL("/api/admin/desk/check", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify([name]) });

      expect(await (await check("ada")).json()).toBe(true);
      expect(await (await check("bob")).json()).toBe(false);
      expect((await fetch(new URL("/api/admin/welcome", server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).status).toBe(404);
      await expect(server.transformRequest("/lib/helper.ts")).rejects.toThrow("lib/helper.ts imports api/admin/index.ts - `isAdmin` is not a call");
    });

    it("will refuse in dev a route whose exports break the rules as it loads, and log a save's errors", async () => {
      const root = realpathSync(project({ "app/index.tsx": PAGE, "api/(hello).ts": "export const helper = () => {};", "api/(ok).ts": "import { Base } from './base'; export class Taken extends Base {} export const GET = () => 1;", "api/base.ts": "export class Base extends Error {}" }));
      const server = await serve(root);
      const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      const console_ = vi.spyOn(console, "error").mockImplementation(() => {});
      await server.listen(0);

      const reply = await fetch(new URL("/api/hello", server.resolvedUrls!.local[0]));
      const message = "api/(hello).ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS or a default.";

      expect([reply.status, (await reply.json()).message]).toEqual([500, message]);

      server.watcher.emit("change", join(root, "elsewhere.ts"));
      server.watcher.emit("change", join(root, "api/(hello).ts"));
      await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(message));

      writeFileSync(join(root, "api/(ok).ts"), "export const GET = (");
      server.watcher.emit("change", join(root, "api/(ok).ts"));
      await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(2));

      console_.mockRestore();
    });

    it("builds the node service with the api/ table, and fails the build on a module that breaks the rules", async () => {
      const { client, server } = await buildBoth({ ...API, "app/index.tsx": PAGE });

      expect(server).toMatch(/\{\s*prefix: "\/api",\s*routes: \[/);
      expect(server).toMatch(/name: "api\/photo\/\[id\]\.ts",\s*path: \["photo", ":id"\],\s*kind: "route",\s*module: /);
      expect(server).toContain("Admins only.");
      expect(client).not.toContain("Admins only.");
      await expect(buildBoth({ "app/index.tsx": PAGE, "api/(hello).ts": "export const helper = 1;" })).rejects.toThrow("api/(hello).ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS or a default.");
    });

    it("builds the node service without an api/ table when there is no api/ folder", async () => {
      const { server } = await buildBoth({ "app/index.tsx": PAGE });

      expect(server).not.toContain("prefix:");
      expect(server).toMatch(/compose\(\{\}, \{\s*api: null,/);
    });
  });

  it("will salt ids when index.ts has no default", async () => {
    const config = clientBuild(project({ "app/index.tsx": PAGE, "index.ts": "export const port = 1;" }), { write: false });
    config.configFile = false;
    config.logLevel = "silent";
    config.resolve = SOURCES;

    await expect(build(config)).resolves.toBeDefined();
  });
});
