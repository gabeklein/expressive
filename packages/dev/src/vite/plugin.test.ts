import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, createServer, createServerModuleRunner, optimizeDeps, resolveConfig, type InlineConfig, type Plugin, type UserConfig, type ViteDevServer } from "vite";
import { Current } from "@expressive/rpc";

import { clientBuild, serverBuild } from "./build";
import { expressive, runtime } from "./plugin";

const PAGE = "export function Page(){ return <h1>hi</h1> }";
const PACKAGES = fileURLToPath(new URL("../../../", import.meta.url));

const SOURCES: InlineConfig["resolve"] = {
  alias: [
    { find: /^@expressive\/([^/]+)$/, replacement: `${PACKAGES}$1/src` },
    { find: /^@expressive\/(?!dev\/(?:fetch|node)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
  ],
};

const ALIASED: InlineConfig["resolve"] = { alias: [{ find: /^@expressive\/([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` }, ...(SOURCES.alias as object[])] } as InlineConfig["resolve"];

beforeAll(async () => {
  (globalThis as any).hostMvc = await import("@expressive/mvc");
});

describe("vite host", () => {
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

  async function serve(root: string, host = expressive(), resolve = SOURCES, plugins: Plugin[] = []) {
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

  it("serves the shell with the mount point and the virtual entry", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE }));
    const html = await server.transformIndexHtml("/", "<html><body></body></html>");

    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('<script type="module" src="/.expressive/main.tsx"></script>');
  });

  it("routed project: entry mounts the generated router module on @expressive/dom", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE, "app/(blog).tsx": `${PAGE}; export const Params = { slug: "" };` }));

    const main = await server.transformRequest("/.expressive/main.tsx");
    expect(main?.code).toContain("dom/src/index");
    expect(main?.code).toContain("/.expressive/routes.tsx");

    const routes = await server.transformRequest("/.expressive/routes.tsx");
    expect(routes?.code).toContain("/app/index.tsx");
    expect(routes?.code).toContain('to: "blog/:slug"');
    expect(routes?.code).toMatch(/dev\/src\/jsx-dev-runtime/);
  });

  it("will not scan specs, tests or declarations beside routes for dependencies", async () => {
    const server = await serve(project({ "app/index.tsx": PAGE, "app/index.spec.ts": "import '@playwright/test';" }));
    expect(server.config.optimizeDeps.entries).toEqual(["app/**/*.{ts,tsx,js,jsx}", "!app/**/*.{spec,test}.*", "!app/**/*.d.ts"]);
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

    expect(await host.api!.config()).toEqual({ port: 0 });
  });

  it("will resolve index.ts's imports through the app's aliases when building", async () => {
    const root = project({ "index.ts": 'import { target } from "~/target"; export default { target };', "lib/target.ts": 'export const target = "fetch";', "app/index.tsx": PAGE });
    const config = (await (expressive().config as Function)({ root, resolve: { alias: { "~": join(root, "lib") } } }, { command: "build", mode: "production", isSsrBuild: true })) as UserConfig;

    expect(config.build?.rollupOptions?.preserveEntrySignatures).toBe("strict");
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
      "app/index.tsx": 'import { Current } from "@expressive/rpc"; export const Page = () => Current',
      "app/(host).tsx": 'import { toNode } from "@expressive/rpc/http"; export const Page = () => toNode',
      "app/(plumbing).tsx": 'import { within } from "@expressive/rpc/protocol"; export const Page = () => within',
      "app/(ok).tsx": 'import { NotFound } from "@expressive/rpc"; export const Page = () => NotFound',
      "app/(doc).tsx": '/** Server code reads `import { Current } from "@expressive/rpc"`. */\nexport const Page = () => <p>doc</p>',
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

  it("will bind a route's Params to its generated module, and point imports of it there", async () => {
    const server = await serve(project({
      "app/index.tsx": PAGE,
      "app/(room)/index.tsx": `export const Params = { id: "new" }; ${PAGE}`,
      "app/(room)/(notes).tsx": `import { Params as Room } from "."; export const Params = { tab: "all" }; export const Page = () => Room.id + Params.tab;`,
      "app/room/notes.md": "Params",
      "api/photo.ts": `export const Params = { id: "" }; export const GET = () => Params.id;`,
      "api/docs/index.ts": `export const Params = { path: [] as string[] }; export const GET = () => Params.path;`,
    }));
    const id = join(server.config.root, ".expressive/params/app/(room)/index.tsx");

    expect((await server.transformRequest("/app/(room)/index.tsx"))?.code).toContain('import { Params } from "/.expressive/params/app/(room)/index.tsx"');
    const notes = (await server.transformRequest("/app/(room)/(notes).tsx"))?.code;

    expect(notes).toContain('import { Params as Room } from "/.expressive/params/app/(room)/index.tsx"');
    expect(notes).toContain('import { Params } from "/.expressive/params/app/(room)/(notes).tsx"');
    expect(await server.pluginContainer.load(id)).toContain('"id": { enumerable: true, configurable: true, get: () => read(level, "id") },');
    expect(await server.pluginContainer.resolveId("/.expressive/params/app/(room)/index.tsx")).toMatchObject({ id });
    expect(await server.pluginContainer.load(join(server.config.root, ".expressive/params/app/index.tsx"))).toContain("Object.defineProperties(Params, {\n});");
    expect((await server.environments.ssr.transformRequest("/api/photo.ts"))?.code).toContain('.Current.get().params["id"]');
    expect((await server.environments.ssr.transformRequest("/api/docs/index.ts"))?.code).toContain("const Params = { path: [] };");
    expect((await server.transformRequest("/app/room/notes.md?raw"))?.code).toContain("Params");

    const plugin = server.config.plugins.find(plugin => plugin.name === "expressive")!;
    const hot = (file: string) => (plugin.hotUpdate as Function).call({ environment: server.environments.client }, { file: join(server.config.root, file), modules: [] });

    await server.transformRequest("/.expressive/params/app/(room)/index.tsx");
    expect(hot("app/(room)/index.tsx")).toEqual([server.environments.client.moduleGraph.getModuleById(id)]);
    expect(hot("app/index.tsx")).toBeUndefined();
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
      config.build!.rollupOptions = { ...config.build!.rollupOptions, external: ["@expressive/dev", "@expressive/dev/server"] };
      return config;
    };
    const code = (out: any) => (Array.isArray(out) ? out[0] : out).output.map((o: any) => o.code ?? "").join("\n");

    const client = code(await build(quiet(clientBuild(root, { write: false, ...options }))));
    const out: any = await build(quiet(serverBuild(root, { write: false, ...options })));
    const server = code(out);
    const boot = (Array.isArray(out) ? out[0] : out).output.find((o: any) => o.fileName === "index.js")?.code;

    return { client, server, boot };
  }

  it("will boot the node service in production mode with .env registered", async () => {
    const { boot } = await buildBoth({ "app/index.tsx": PAGE });

    expect(boot).toBe(`process.env.NODE_ENV ||= "production";\n(await import("@expressive/dev/server")).registerEnv();\nexport default (await import("./app.js")).default;\n`);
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
      config.build!.rollupOptions = { ...config.build!.rollupOptions, external: ["@expressive/dev", "@expressive/dev/server"], output: { entryFileNames: "index.js" } };
      return config;
    };

    await build(config(clientBuild));
    const out: any = await build(config(serverBuild));

    expect((Array.isArray(out) ? out[0] : out).output.map((o: any) => o.fileName)).toEqual(["index.js"]);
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

    expect(server).toMatch(/import \{ compose \} from "@expressive\/dev\/server"/);
    expect(server).toMatch(/createServer\(\w+\)\.listen\(port/);
    expect(server).toMatch(/toNode\(\(request\) => \w+\(request, \w+\(\)\)\)/);
    expect(server).not.toContain("@expressive/rpc");
    expect(server).toMatch(/import \{ env \} from "@expressive\/dev"/);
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

  it("will serve the prerender entry, listing paths only from modules below a dynamic segment", async () => {
    const server = await serve(project({
      "app/index.tsx": PAGE + "; export const paths = () => [];",
      "app/(blog).tsx": PAGE + "; export const Params = { slug: \"\" }; export const paths = () => [];",
    }));

    const entry = await server.pluginContainer.load(join(server.config.root, ".expressive/prerender.tsx"));
    const code = typeof entry == "string" ? entry : entry!.code;

    expect(code).toContain(`import * as routes from "./routes.tsx";`);
    expect(code).toContain(`import { paths as p0 } from "../app/(blog).tsx";`);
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

  it("will resolve the generated entries' dom and rpc imports from this package, for an app that installs neither", async () => {
    const root = project({ "app.tsx": "export default () => null" });
    const host = expressive();
    await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [host] }, "build");
    const resolve = vi.fn(async (id: string) => ({ id: `own:${id}` }));
    const hook = host.resolveId as (this: unknown, id: string, importer: string, options: object) => Promise<unknown>;
    const at = (file: string) => join(realpathSync(root), ".expressive", file);

    expect(await hook.call({ resolve }, "@expressive/dom/server", at("prerender.tsx"), {})).toEqual({ id: "own:@expressive/dom/server" });
    expect(await hook.call({ resolve }, "@expressive/dom", at("main.tsx"), {})).toEqual({ id: "own:@expressive/dom" });
    expect(await hook.call({ resolve }, "@expressive/rpc", at("call.ts"), {})).toEqual({ id: "own:@expressive/rpc" });
    expect(resolve.mock.calls.map(([id, from, options]: any[]) => [id, /plugin\.ts$/.test(from), options])).toEqual([
      ["@expressive/dom/server", true, { skipSelf: true }],
      ["@expressive/dom", true, { skipSelf: true }],
      ["@expressive/rpc", true, { skipSelf: true }],
    ]);
  });

  it("will include dom, rpc and the rest of dev's own dependencies for pre-bundling through dev", async () => {
    const root = project({ "app.tsx": "export default () => null" });
    const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [expressive()] }, "serve");

    expect(config.optimizeDeps.include).toEqual(expect.arrayContaining(["@expressive/dev", "@expressive/dev > @expressive/dom", "@expressive/dev > @expressive/rpc"]));
    expect(config.optimizeDeps.include).not.toContain("@expressive/dom");
  });

  it("will keep the prerender entry as a build's input, and the shell otherwise", async () => {
    const root = project({ "app.tsx": "export default () => <h1>hi</h1>" });
    const input = async (input: string) => (await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [expressive()], build: { rollupOptions: { input } } }, "build")).build.rollupOptions.input;

    expect(await input("/.expressive/prerender.tsx")).toBe("/.expressive/prerender.tsx");
    expect(await input("/x.ts")).toBe(join(realpathSync(root), "index.html"));
  });

  it("will serve the prerender build a call module that stops at the server", async () => {
    const root = project({ "app/index.tsx": PAGE });
    const host = expressive();
    await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [host], build: { rollupOptions: { input: "/.expressive/prerender.tsx" } } }, "build");
    const load = host.load as (this: unknown, id: string, options?: object) => Promise<unknown>;

    expect(await load.call({}, join(realpathSync(root), ".expressive/call.ts"))).toContain("Remote calls do not run at build.");
  });

  it("will throw if config is read before the dev server runs", async () => {
    await expect(expressive().api!.config()).rejects.toThrow("The dev server is not running.");
  });

  it("will read no config without index.ts, or one without a default", async () => {
    const host = expressive();
    await serve(project({ "app/index.tsx": PAGE }), host);
    expect(await host.api!.config()).toEqual({});

    const other = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export const port = 1;" }), other);
    expect(await other.api!.config()).toEqual({});
  });

  const DEV = `import settings from "./index";\n(settings as any).env = () => ({});\nexport default settings;\n`;

  it("will read index.dev.ts in place of index.ts, with or without one", async () => {
    const host = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default { port: 0 };", "index.dev.ts": DEV }), host);

    expect(await host.api!.config()).toEqual({ port: 0, env: expect.any(Function) });
    expect(await host.api!.config()).toEqual({ port: 0, env: expect.any(Function) });

    const alone = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.dev.ts": "export default { port: 2, env: () => ({}) };" }), alone);
    expect(await alone.api!.config()).toEqual({ port: 2, env: expect.any(Function) });

    const bare = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default { port: 0 };", "index.dev.ts": "export const port = 1;" }), bare);
    await expect(bare.api!.config()).rejects.toThrow("index.dev.ts: no default export");

    const wrong = expressive();
    await serve(project({ "app/index.tsx": PAGE, "index.dev.ts": "export default { env: { DB: 1 } };" }), wrong);
    await expect(wrong.api!.config()).rejects.toThrow("index.dev.ts: `env` is a function returning the bindings");
  });

  it("will refuse env set in index.ts, and a bindings export in index.dev.ts, pointing at index.dev.ts", async () => {
    const misplaced = expressive();
    const bindings = expressive();
    const number = expressive();

    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default { env: () => ({}) };", "index.dev.ts": `export { default } from "./index.ts";` }), misplaced);
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default {};", "index.dev.ts": `export const bindings = 1; export default {};` }), bindings);
    await serve(project({ "app/index.tsx": PAGE, "index.ts": "export default 1;", "index.dev.ts": `export default {};` }), number);

    await expect(misplaced.api!.config()).rejects.toThrow("index.ts: `env` is set in index.dev.ts, never index.ts.");
    await expect(bindings.api!.config()).rejects.toThrow("index.dev.ts: `bindings` became `settings.env`, set in index.dev.ts.");
    await expect(number.api!.config()).rejects.toThrow("index.ts: the default export is not config({ ... }).");
  });

  it("will switch to index.dev.ts when it is added, and back when it is removed", async () => {
    const host = expressive();
    const root = project({ "app/index.tsx": PAGE, "index.ts": "export default { port: 0 };" });
    await serve(root, host);

    expect(await host.api!.config()).toEqual({ port: 0 });

    writeFileSync(join(root, "index.dev.ts"), DEV);
    expect(await host.api!.config()).toEqual({ port: 0, env: expect.any(Function) });

    rmSync(join(root, "index.dev.ts"));
    expect(await host.api!.config()).toEqual({ port: 0 });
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
    const host = expressive() as any;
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

    expect([page.status, page.headers.get("vary")]).toEqual([200, "Accept"]);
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

    server.watcher.emit("add", join(root, "app/(about).tsx"));
    await server.transformRequest("/.expressive/routes.tsx");
    server.watcher.emit("unlink", join(root, "app/(about).tsx"));
    server.watcher.emit("add", join(root, "elsewhere.ts"));

    expect(sent).toEqual([{ type: "full-reload" }, { type: "full-reload" }]);
  });

  it("will reload the page when a file under api/ moves while old names fail the route tree", async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE, "app/(about).tsx": PAGE, "api/(x).ts": "export const GET = () => 1;" }));
    const server = await serve(root);
    const sent: unknown[] = [];
    server.ws.send = ((payload: unknown) => void sent.push(payload)) as any;

    server.watcher.emit("add", join(root, "api/y.ts"));
    expect(sent).toEqual([]);

    await expect(server.transformRequest("/.expressive/routes.tsx")).rejects.toThrow("api/(x).ts: a plain name is a route now - rename it x.ts");
    renameSync(join(root, "api/(x).ts"), join(root, "api/x.ts"));
    server.watcher.emit("unlink", join(root, "api/(x).ts"));
    server.watcher.emit("add", join(root, "api/x.ts"));

    expect(sent).toEqual([{ type: "full-reload" }, { type: "full-reload" }]);
    expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).toContain("app/(about).tsx");

    server.watcher.emit("add", join(root, "api/z.ts"));
    expect(sent).toHaveLength(2);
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

  it("will reload the page when an edit changes the route tree", async () => {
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
    await edit(index, "export function Page( {");
    await edit(join(root, "app/helper.ts"), "export const x = 2;");
    server.watcher.emit("change", join(root, "elsewhere.ts"));
    expect(sent).toEqual([]);

    writeFileSync(index, `${PAGE}\nexport function Layout({ children }) { return children }`);
    server.watcher.emit("change", index);

    await vi.waitFor(() => expect(sent).toEqual([{ type: "full-reload" }]));
    expect((await server.transformRequest("/.expressive/routes.tsx"))?.code).toContain("Layout as RootLayout");
  });

  it("will warn on save when an index default stops placing its children", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = realpathSync(project({ "app/index.tsx": `export default ({ children }) => <main>{children}</main>;\n${PAGE}` }));
    const index = join(root, "app/index.tsx");
    const server = await serve(root);

    await server.transformRequest("/.expressive/routes.tsx");
    expect(warn).not.toHaveBeenCalled();

    writeFileSync(index, `export default () => <main />;\n${PAGE}`);
    server.watcher.emit("change", index);

    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(`${index}: the default never places its children - its Layout, Page and the routes below never show.`));
    warn.mockRestore();
  });

  it("will warn of an index default dropping its children at build, bundling no check for it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = project({ "app/index.tsx": `export default () => <main />;\n${PAGE}` });
    const out: any = await build({ ...clientBuild(root, { write: false }), configFile: false, logLevel: "silent", resolve: SOURCES });
    const client = out.output.map((o: any) => o.code ?? "").join("\n");

    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/app\/index\.tsx: the default never places its children/));
    expect(client).not.toMatch(/places its children|did not render children|Placement|Placed/);
    warn.mockRestore();
  });

  it("builds the node service for a single-file project, with no page patterns", async () => {
    const { server } = await buildBoth({ "app.tsx": "export default () => <h1>hi</h1>" }, { assetsDir: "static/" });

    expect(server).toContain('from "@expressive/dev/server"');
    expect(server).toContain(`compose({}, null, { "assetsDir": "static" })`);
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
      export class Closed extends Error {}
    `,
    "api/shop.ts": "export async function price() { return 3; }",
    "app/(shop)/index.tsx": "import { price } from '../../api/shop'; export const Page = () => price",
    "app/(tally)/index.tsx": "import { add, bound } from '../../api/tally'; export const Page = () => [add, bound]",
    "api/tally.ts": `
      import { Current } from "@expressive/rpc";
      export class Over extends Error { status = 409 }
      export async function add(a: number, b: number) { if (a > 9) throw new Over("Too big"); return a + b }
      export async function bound() { return ((globalThis.hostCurrent ?? Current).get().env as any).NAME; }
    `,
    "public/robots.txt": "robots",
    "public/map/index.html": "map",
    "api/item.ts": `import { Current } from "@expressive/rpc"; export const Params = { id: "" }; export const GET = () => (((globalThis as any).hostCurrent ?? Current).get().params);`,
    "api/page.ts": "export const Params = { n: 1 }; export const GET = () => ({ n: Params.n });",
    "api/desk.ts": "export class Taken extends Error { status = 409; } export async function desk(n: number) { if (n > 1) throw new Taken('big'); return n; }",
    "app/(desk).tsx": "import { desk, Taken } from '../api/desk'; export const Page = () => [desk, Taken]",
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
    expect(await (await handler.fetch(new Request("http://localhost/api/page"), env, ctx)).json()).toEqual({ n: 1 });
    expect(await (await handler.fetch(new Request("http://localhost/api/page/3"), env, ctx)).json()).toEqual({ n: 3 });
    expect((await handler.fetch(new Request("http://localhost/api/page/x"), env, ctx)).status).toBe(404);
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

  const built = async (root: string, options: { env?: boolean } = {}) => {
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: SOURCES, environments: { ssr: { resolve: { noExternal: true as const } } } });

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

    expect(warnings).toContainEqual(expect.stringContaining("server.ts never imports @expressive/dev/fetch or @expressive/dev/node, so the server serves none of the app"));
  });

  it("builds a root server.ts on node, its default the app over dist/client and process.env, and a listener beside it", async () => {
    vi.stubEnv("NAME", "node");
    const root = project({
      "index.ts": `export default { handle: async ({ request, env, next }: any) => new URL(request.url).pathname === "/name" ? Response.json(env.NAME) : next() };`,
      "server.ts": `import app from "@expressive/dev/fetch"; import handler from "@expressive/dev/node"; export { handler }; export default app;`,
      "app/index.tsx": PAGE,
      "public/robots.txt": "robots",
      "api/tally.ts": "export async function add(a: number, b: number) { return a + b }",
      "app/(tally).tsx": "import { add } from '../api/tally'; export const Page = () => add",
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

  it("will find the node runtime beside the plugin, else name what is missing", () => {
    expect(runtime()).toBe(join(PACKAGES, "dev/src/server/local.ts"));
    expect(() => runtime("file:///nowhere/chunk.js")).toThrow("@expressive/dev is missing its node runtime, server/local.js, beside /nowhere/chunk.js - reinstall the package.");
  });

  it("will fail a client import of /fetch or /node at build, and any import of either in dev", async () => {
    const root = realpathSync(project({ "app/index.tsx": `import app from "@expressive/dev/fetch"; export const Page = () => String(app);` }));
    const listener = realpathSync(project({ "app/index.tsx": `import handler from "@expressive/dev/node"; export const Page = () => String(handler);` }));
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

  it("will build @expressive/dev/fetch through an alias to its source", async () => {
    const root = project({ "server.ts": `import app from "@expressive/dev/fetch"; export default app;`, "index.ts": `export default { target: "fetch" };`, "app/index.tsx": PAGE });
    const quiet = (config: InlineConfig) => ({ ...config, configFile: false as const, logLevel: "silent" as const, resolve: ALIASED });

    await build(quiet(clientBuild(root)));
    await build(quiet(serverBuild(root)));

    const { default: app } = await import(join(root, "dist/server/index.js"));

    expect((await app.fetch(new Request("http://localhost/x"))).status).toBe(404);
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
    await expect(host.api!.config()).rejects.toThrow("`bindings` became `settings.env`, set in index.dev.ts.");

    const hosted = expressive();
    await serve(project({ "index.ts": "export default { target: 'fetch', host: () => ({}) };", "app/index.tsx": PAGE }), hosted);
    await expect(hosted.api!.config()).rejects.toThrow("`host` became server.ts beside index.ts");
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

    await server.transformRequest("/api/tally.ts");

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
    }));
    await server.listen(0);
    const call = async (at: string, name: string, body: string) => {
      const res = await fetch(new URL(`${at}/${name}`, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body });
      return [res.status, await res.json()];
    };

    await server.transformRequest("/api/shop.ts");
    await server.transformRequest("/api/tally.ts");

    expect(await call("/api/tally", "add", "[2, 3]")).toEqual([200, 5]);
    expect(await call("/api/shop", "price", "[]")).toEqual([500, expect.objectContaining({ detail: "Sign in" })]);
  });

  it("will answer a call the browser has not loaded as one it has", async () => {
    (globalThis as any).hostRpc = await import("@expressive/rpc");

    const root = realpathSync(project({
      "app/index.tsx": PAGE,
      "api/vault/index.ts": "const { Current, Redirect } = (globalThis as any).hostRpc; export default () => { if (!Current.get().request.headers.has('x-pass')) throw new Redirect('/login'); };",
      "api/vault.ts": "export async function open(code: string) { return code; }",
      "api/broken.ts": "export async function open( {",
      "api/billing.ts": "if (!process.env.BILLING_KEY_UNSET) throw new Error('BILLING_KEY is not set.'); export async function pay() {}",
    }));
    const server = await serve(root);
    const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
    await server.listen(0);

    const call = async (headers: Record<string, string> = {}, name = "open") => {
      const res = await fetch(new URL(`/api/vault/${name}`, server.resolvedUrls!.local[0]), { method: "POST", redirect: "manual", headers: { "content-type": "application/json", ...headers }, body: '{"code":"a"}' });
      return [res.status, res.headers.get("content-type"), await res.json()];
    };

    const cold = [await call(), await call({ "x-pass": "1" })];

    await server.transformRequest("/api/vault.ts");

    expect(cold).toEqual([await call(), await call({ "x-pass": "1" })]);
    expect(cold).toEqual([
      [400, "application/problem+json", { type: "http:Redirect", status: 302, location: "/login", detail: "/login" }],
      [200, "application/json", "a"],
    ]);
    expect(logged).toHaveBeenCalledWith(expect.stringMatching(/^api\/broken\.ts: /));

    writeFileSync(join(root, "api/vault.ts"), "export async function shut(code: string) { return code; }");
    server.watcher.emit("change", join(root, "api/vault.ts"));

    expect([(await call({ "x-pass": "1" }, "shut"))[0], (await call({ "x-pass": "1" }))[0]]).toEqual([200, 404]);
  });

  it("will answer an edited call before Vite has handled the change", async () => {
    const root = realpathSync(project({ "app/index.tsx": PAGE, "api/vault.ts": "export async function open() { return 1; }" }));
    const server = await serve(root, expressive(), SOURCES, [{ name: "held", watchChange: () => new Promise(() => {}) }]);
    await server.listen(0);

    const call = async (name: string) => (await fetch(new URL(`/api/vault/${name}`, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json" }, body: "[]" })).status;

    expect(await call("open")).toBe(200);

    writeFileSync(join(root, "api/vault.ts"), "export async function shut() { return 2; }");
    server.watcher.emit("change", join(root, "api/vault.ts"));

    expect([await call("shut"), await call("open")]).toEqual([200, 404]);
  });

  describe("api/", () => {
    const RPC = "const { Current, Forbidden } = (globalThis as any).hostRpc;";

    const PHOTO = { "api/photo/index.ts": 'export const Params = { id: "" }; export const GET = () => 1;' };

    const API = {
      "app/index.tsx": PAGE,
      "api/hello.ts": "export const GET = () => ({ hello: 'world' }); export type Hello = { hello: string };",
      "api/echo.ts": `${RPC} export async function POST() { return { echo: await Current.get().json() }; }`,
      "api/photo.ts": `${RPC} export const Params = { id: "" }; export const GET = () => Current.get().params;`,
      "api/legacy.ts": "export default () => (request: Request) => Response.json({ path: new URL(request.url).pathname });",
      "api/admin/index.ts": `${RPC} export default () => { if (!Current.get().request.headers.has('x-admin')) throw new Forbidden('Admins only.'); };`,
      "api/admin/me.ts": "import name from './_store'; export const GET = () => name;",
      "api/admin/_store.ts": "export const helper = () => {}; export default 'root';",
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
      expect(await (await at("/api/photo/a%20b")).json()).toEqual({ id: "a b" });
      expect([refused.status, refused.headers.get("allow")]).toEqual([405, "GET, HEAD"]);
      expect(await (await at("/api/legacy/x/y")).json()).toEqual({ path: "/api/legacy/x/y" });
      expect([(await at("/api/admin/me")).status, await (await at("/api/admin/me", { headers: { "x-admin": "1" } })).text()]).toEqual([403, "root"]);
      expect([missing.status, missing.headers.get("content-type"), (await missing.json()).message]).toEqual([404, "application/json", "No route in api/ serves /api/nope - paths under /api belong to api/."]);
      const stub = await at("/api/hello.ts");

      expect([stub.status, await stub.text()]).toEqual([500, expect.stringContaining("a module exporting verbs serves HTTP on the server")]);

      for (const method of ["POST", "PUT"]) {
        const raw = await at("/api/hello.ts", { method });
        expect([method, raw.status, await raw.text()]).toEqual([method, 404, expect.not.stringContaining("world")]);
      }

      expect((await at("/api/admin/_store.ts", { headers: { "x-admin": "1" } })).status).toBe(404);
      expect((await at("/api/%E0%A4%A")).status).toBe(400);
      const helper = await at("/api/admin/_store", { headers: { "x-admin": "1" } });

      expect([helper.status, (await helper.json()).message]).toEqual([404, "No route in api/ serves /api/admin/_store - paths under /api belong to api/."]);

      writeFileSync(join(root, "api/late.ts"), "export const GET = () => 'late';");
      writeFileSync(join(root, "api/broken.ts"), "export const GET = (");
      server.watcher.emit("add", join(root, "api/late.ts"));
      server.watcher.emit("add", join(root, "api/broken.ts"));
      server.watcher.emit("add", join(root, "elsewhere.ts"));
      expect(await (await at("/api/late")).text()).toBe("late");
      expect(await (await at("/api/hello")).json()).toEqual({ hello: "world" });

      writeFileSync(join(root, "api/admin/_store.ts"), "export default 'admin';");
      server.watcher.emit("change", join(root, "api/admin/_store.ts"));
      await vi.waitFor(async () => expect(await (await at("/api/admin/me", { headers: { "x-admin": "1" } })).text()).toBe("admin"));

      writeFileSync(join(root, "api/:x.ts"), "export const GET = () => 1;");
      server.watcher.emit("add", join(root, "api/:x.ts"));
      const misnamed = await at("/api/hello");

      expect([misnamed.status, (await misnamed.json()).message]).toEqual([500, "api/:x.ts: a name starting with : or * reads as a param - declare a Params export instead."]);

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
      const files = { "app/index.tsx": PAGE, "api/hello.ts": "export const GET = () => 1;", "public/api/x.txt": "" };

      await expect(serve(project(files))).rejects.toThrow("public/api would serve /api, which belongs to the api/ folder - move it.");
      await expect(buildBoth(files)).rejects.toThrow("public/api would serve /api");
    });

    it("will throw if client code imports from api/, but not crawl it for dependencies", async () => {
      const root = project({
        "app/index.tsx": "import 'client-dep'; import { db } from '../api/_db'; import { api } from '../lib/api'; export const Page = () => [db, api]",
        "lib/api.ts": "export const api = '/api';",
        "api/_db.ts": "export { db } from 'server-only-dep';",
        "node_modules/client-dep/package.json": `{ "name": "client-dep", "type": "module", "main": "index.js" }`,
        "node_modules/client-dep/index.js": "export default 1;",
      });
      const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [expressive()], resolve: SOURCES }, "serve");
      const server = await serve(root);

      expect((await optimizeDeps(config, true)).optimized).toHaveProperty("client-dep");
      await expect(server.transformRequest("/app/index.tsx")).rejects.toThrow("app/index.tsx imports api/_db.ts - a _ file in api/ is server-only; import a route's calls, or move what both need outside api/.");
      expect((await server.environments.ssr.transformRequest("/app/index.tsx"))?.code).toContain("/api/_db.ts");
    });

    it("will serve a call module to the browser as stubs of its calls and error classes, refusing anything from a verb module and helpers, through an alias too", async () => {
      const root = project({
        "app/index.tsx": "import { account, Taken } from '@routes/account'; import type { User } from '@routes/account'; import type { Row } from '@routes/account/index'; export const Page = () => [account, Taken]",
        "lib/verb.ts": "import { GET } from '@routes/account/index'; export const x = GET;",
        "lib/error.ts": "import { Gone } from '@routes/account/index'; export const x = Gone;",
        "lib/gate.ts": "import gate from '@routes/admin/index'; export const x = gate;",
        "lib/forwarded.ts": "import * as hello from '@routes/hello'; export const x = hello;",
        "lib/helper.ts": "import { db } from '@routes/_db'; export const x = db;",
        "api/account.ts": "export type User = { name: string }; export class Taken extends Error {} export async function account() { return 1; } export async function rename(name: string, loud = false) { return loud ? name.toUpperCase() : name; }",
        "api/account/index.ts": "export type Row = {}; export class Gone extends Error {} export const GET = () => 1;",
        "api/admin/index.ts": "export default () => {};",
        "api/hello.ts": "export { greet as GET } from './_greet';",
        "api/_greet.ts": "export const greet = () => 1;",
        "api/_db.ts": "export const db = {};",
      });
      const server = await serve(root, expressive(), { alias: [{ find: /^@routes\/(.*)$/, replacement: `${root}/api/$1` }, ...(SOURCES!.alias as any[])] });

      await server.transformRequest("/app/index.tsx");
      const stub = (await server.transformRequest("/api/account.ts"))?.code;

      expect(stub).toContain('const at = "/api/account";');
      expect(stub).toContain('export const account = () => call(at, "account");');
      expect(stub).toContain('export const rename = (a0, a1 = undefined) => call(at, "rename", {\n\t"name": a0,\n\t"loud": a1\n});');
      expect(stub).toContain('export const Taken = define("/api/account#Taken", "Taken");');
      expect(stub).not.toContain("GET");
      await expect(server.transformRequest("/lib/verb.ts")).rejects.toThrow("lib/verb.ts imports api/account/index.ts - a module exporting verbs serves HTTP on the server, so the client imports nothing from it; fetch its route, or import calls from a call module.");
      await expect(server.transformRequest("/lib/error.ts")).rejects.toThrow("lib/error.ts imports api/account/index.ts - a module exporting verbs");
      await expect(server.transformRequest("/lib/gate.ts")).rejects.toThrow("lib/gate.ts imports api/admin/index.ts - a module exporting verbs");
      await expect(server.transformRequest("/lib/forwarded.ts")).rejects.toThrow("lib/forwarded.ts imports api/hello.ts - a module exporting verbs");
      await expect(server.transformRequest("/lib/helper.ts")).rejects.toThrow("lib/helper.ts imports api/_db.ts - a _ file in api/ is server-only");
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

    it("will refuse a route's stub that breaks the rules, and a call under a param", async () => {
      const root = project({ "app/index.tsx": PAGE, "api/bad.ts": "export const limit = 3;", ...PHOTO, "api/photo/like.ts": "export async function like() {} export async function save() {}" });
      const server = await serve(root);

      await expect(server.transformRequest("/api/bad.ts")).rejects.toThrow("api/bad.ts: `limit` is not a route export");
      await expect(server.transformRequest("/api/photo/like.ts")).rejects.toThrow("api/photo/like.ts: like(), save() - a call can't sit below a folder with Params, which it has no page URL to fill from; move it to a static path and take the value as an argument.");
    });

    it("will answer a call the browser loaded at its path, and the verbs of the folder beside it at the folder's, under the folder's gates", async () => {
      const root = realpathSync(project({
        "app/index.tsx": PAGE,
        "api/admin/index.ts": `${RPC} import { Admin } from './_admin'; export class Staff extends Forbidden {} export default () => { if (!Current.get().request.headers.has('x-admin')) throw new Staff('Admins only.'); Admin.new(); };`,
        "api/admin/_admin.ts": "const { Model } = (globalThis as any).hostMvc; export class Admin extends Model { name = 'root'; }",
        "api/admin/desk/index.ts": `${RPC} export class Shut extends Error {} export default () => { if (Current.get().request.headers.has('x-shut')) throw new Shut('Shut.'); }; export const GET = () => 'verb';`,
        "api/admin/desk.ts": "import { Admin } from './_admin'; export class Locked extends Error { status = 423; } export async function who() { return Admin.get().name; } export async function lock() { throw new Locked('Locked.'); }",
      }));
      const server = await serve(root);
      await server.listen(0);

      const admin = { "x-admin": "1" };
      const at = (init?: RequestInit) => fetch(new URL("/api/admin/desk", server.resolvedUrls!.local[0]), init);
      const call = (name: string, headers = {}) => fetch(new URL(`/api/admin/desk/${name}`, server.resolvedUrls!.local[0]), { method: "POST", headers: { "content-type": "application/json", ...headers } });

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

    it("builds the node service with the calls the client imports, by name with their signatures", async () => {
      const files = {
        "app/index.tsx": "import { account, Taken } from '../api/account'; export const Page = () => [account, Taken]",
        "app/(admin).tsx": "import { staff } from '../api/admin'; export const Page = () => staff",
        "api/admin/index.ts": "export default () => {};",
        "api/admin.ts": "export async function staff() { return 1; } export async function unused() { return 2; }",
        "api/account.ts": "export class Taken extends Error {} export async function account() { return 'acct'; } export async function rename() { return 1; }",
        "api/other.ts": "export async function hidden() { return 3; }",
        "api/vault/index.ts": "export class Sealed extends Error {} export default () => { throw new Sealed('no'); };",
      };
      const readable = await buildBoth(files);

      expect(readable.client).toContain("/api/account");
      expect(readable.server).not.toMatch(/"hidden"/);
      expect(readable.server).toMatch(/calls: \{\s*"?account"?: \[\]\s*\},\s*classes: \{\s*"\/api\/account#Taken": "Taken"/);
      expect(readable.server).toMatch(/calls: \{\s*"?staff"?: \[\]\s*\}/);
      expect(readable.server).not.toMatch(/"(rename|unused)"/);
      expect(readable.server).toMatch(/path: \["vault"\],\s*index: true,\s*calls: \{\},\s*classes: \{\s*"\/api\/vault#Sealed": "Sealed"\s*\}/);
    });

    it("will guard an api/ import from any client importer, a virtual or non-script one too", async () => {
      const root = realpathSync(project({ "app/index.tsx": PAGE, "api/a.ts": "export async function a() {}", "api/_db.ts": "export const db = {};" }));
      const server = await serve(root);
      const resolve = (spec: string, importer: string) => server.environments.client.pluginContainer.resolveId(spec, join(root, importer));

      await expect(resolve("../api/_db", "app/notes.mdx")).rejects.toThrow("app/notes.mdx imports api/_db.ts - a _ file in api/ is server-only");
      expect((await resolve("../api/a", "app/virtual.vue"))?.id).toBe(join(root, "api/a.ts"));
    });

    it("will refuse a client import from a module exporting verbs, mixed or through export *, unless it takes only types", async () => {
      const root = realpathSync(project({
        "app/index.tsx": PAGE,
        "api/v/index.ts": "export class Gone extends Error {} export const GET = () => 1;",
        "api/mixed.ts": "export const GET = () => 1; export async function a() {}",
        "api/star.ts": "export * from './_h';",
        "api/_h.ts": "export const x = 1;",
        "app/types.ts": "import type { Gone } from '../api/v/index'; import { type Gone as G } from '../api/v/index'; export type { Gone as X } from '../api/v/index'; export { type Gone as Y } from '../api/v/index'; export type * from '../api/v/index';",
        "app/mixed.ts": "import Def, { type Gone } from '../api/v/index';",
        "app/named.ts": "export { type Gone, GET } from '../api/v/index';",
        "app/all.ts": "export * from '../api/v/index';",
        "app/bare.ts": "import {} from '../api/v/index';",
        "app/dynamic.ts": "export const x = () => import('../api/v/index');",
        "app/calls.ts": "import { a } from '../api/mixed'; import '../api/star';",
      }));
      const server = await serve(root);
      const resolve = (spec: string, importer: string) => server.environments.client.pluginContainer.resolveId(spec, join(root, importer));

      expect((await resolve("../api/v/index", "app/types.ts"))?.id).toBe(join(root, "api/v/index.ts"));

      for (const importer of ["app/mixed.ts", "app/named.ts", "app/all.ts", "app/bare.ts", "app/dynamic.ts", "app/gone.ts"])
        await expect(resolve("../api/v/index", importer)).rejects.toThrow(`${importer} imports api/v/index.ts - a module exporting verbs serves HTTP on the server`);

      await expect(resolve("../api/mixed", "app/calls.ts")).rejects.toThrow("app/calls.ts imports api/mixed.ts - a module exporting verbs");
      await expect(resolve("../api/star", "app/calls.ts")).rejects.toThrow("app/calls.ts imports api/star.ts - a module exporting verbs");
    });

    it("will scan api/ again when a module changes, so a call file beside its folder that turns to verbs is refused", async () => {
      const root = realpathSync(project({
        "app/index.tsx": PAGE,
        "api/account.ts": "export async function rename() {}",
        "api/account/index.ts": "export const GET = () => 'verb';",
      }));
      const server = await serve(root);
      const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      await server.listen(0);
      const at = () => fetch(new URL("/api/account", server.resolvedUrls!.local[0]));

      expect(await (await at()).text()).toBe("verb");

      writeFileSync(join(root, "api/account.ts"), "export const GET = () => 'shadow';");
      server.watcher.emit("change", join(root, "api/account.ts"));
      const refused = await at();

      expect([refused.status, (await refused.json()).message]).toEqual([500, "api/account.ts exports `GET` beside api/account/index.ts - a file beside its folder serves calls only. Move them to api/account/index.ts."]);
      logged.mockRestore();
    });

    it("will fail the build on a call under a param, imported by the client or not", async () => {
      await expect(buildBoth({ "app/index.tsx": PAGE, ...PHOTO, "api/photo/like.ts": "export async function like() {}" })).rejects.toThrow("api/photo/like.ts: like() - a call can't sit below a folder with Params");
    });

    it("will refuse in dev a route whose exports break the rules as it loads, and log a save's errors", async () => {
      const root = realpathSync(project({ "app/index.tsx": PAGE, "api/hello.ts": "export const helper = () => {};", "api/ok.ts": "import { Base } from './_base'; export class Taken extends Base {} export const GET = () => 1;", "api/_base.ts": "export class Base extends Error {}" }));
      const server = await serve(root);
      const logged = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});
      const console_ = vi.spyOn(console, "error").mockImplementation(() => {});
      await server.listen(0);

      const reply = await fetch(new URL("/api/hello", server.resolvedUrls!.local[0]));
      const message = "api/hello.ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default or an async function. helper() is not async - every call to it crosses the wire. Move helpers to a _ file beside the route.";

      expect([reply.status, (await reply.json()).message]).toEqual([500, message]);

      server.watcher.emit("change", join(root, "elsewhere.ts"));
      server.watcher.emit("change", join(root, "api/hello.ts"));
      await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(message));

      writeFileSync(join(root, "api/ok.ts"), "export const GET = (");
      server.watcher.emit("change", join(root, "api/ok.ts"));
      await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(2));

      console_.mockRestore();
    });

    it("builds the node service with the api/ table, and fails the build on a module that breaks the rules", async () => {
      const { client, server } = await buildBoth({ ...API, "app/index.tsx": PAGE });

      expect(server).toMatch(/\{\s*prefix: "\/api",\s*routes: \[/);
      expect(server).toMatch(/name: "api\/photo\.ts",\s*path: \["photo", ":id"\],\s*index: false,\s*module: /);
      expect(server).toContain("Admins only.");
      expect(client).not.toContain("Admins only.");
      await expect(buildBoth({ "app/index.tsx": PAGE, "api/hello.ts": "export const helper = 1;" })).rejects.toThrow("api/hello.ts: `helper` is not a route export");
      await expect(buildBoth({ "app/index.tsx": PAGE, "api/hello.ts": "export const GET = () => 1; export async function hi() {}" })).rejects.toThrow("api/hello.ts: exports both verbs (`GET`) and calls (`hi`). Move the verbs to api/hello/index.ts and keep the calls here.");
    });

    it("builds the node service without an api/ table when there is no api/ folder", async () => {
      const { server } = await buildBoth({ "app/index.tsx": PAGE });

      expect(server).not.toContain("prefix:");
      expect(server).toMatch(/compose\({}, null, /);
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
