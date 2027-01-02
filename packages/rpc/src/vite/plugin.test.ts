import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build as bundle, createBuilder, createServer, optimizeDeps, resolveConfig, type InlineConfig, type Plugin, type RunnableDevEnvironment, type ViteDevServer } from "vite";

import { saveOnWait } from "../../test.setup";
import { rpc, type Options } from "./plugin";

const PACKAGES = fileURLToPath(new URL("../../../", import.meta.url));

const SOURCES: InlineConfig["resolve"] = {
  alias: [
    { find: /^@expressive\/([^/]+)$/, replacement: `${PACKAGES}$1/src` },
    { find: /^@expressive\/([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
  ],
};

const GATE = (check: string, error: string) => `
  import { Model } from "@expressive/mvc";
  import { Current, ${error} } from "@expressive/rpc";
  export default class Gate extends Model {
    protected new() {
      const token = Current.get().request.headers.get("authorization");
      if (${check}) throw new ${error}("Refused.");
    }
  }
`;

const APP = {
  "package.json": `{ "type": "module" }`,
  "index.html": `<!doctype html><html><body><script type="module" src="/src/main.ts"></script></body></html>`,
  "src/main.ts": `import { list, Over } from "../api/todos"; import { stats } from "../api/admin/stats"; console.log(list, Over, stats);`,
  "api/index.ts": GATE("!token", "Unauthorized"),
  "api/errors.ts": `import { HttpError } from "@expressive/rpc"; export class Billing extends HttpError { status = 402 }`,
  "api/todos.ts": `
    import { HttpError, NotFound } from "@expressive/rpc";
    import { Billing } from "./errors";
    export class Over extends HttpError { status = 409 }
    export class Late extends Billing {}
    export async function list() { return ["one"]; }
    export async function add(title: string) { if (title.length > 3) throw new Over("Too long"); return title; }
    export async function done(id: string) { throw new NotFound(\`No todo \${id}\`); }
  `,
  "lib/admin.ts": GATE(`token !== "Bearer admin"`, "Forbidden").replace("export default class Gate", "export class Gate"),
  "api/admin/index.ts": `import { Gate } from "../../lib/admin"; export default class Admin extends Gate {}`,
  "api/admin/stats.ts": `export async function stats() { return { total: 1 }; }`,
};

const FUNCTION_GATE = {
  "lib/session.ts": `
    import { Model } from "@expressive/mvc";
    import { Current, Unauthorized } from "@expressive/rpc";
    export class Session extends Model {
      user = "";
      protected async new() {
        const token = Current.get().request.headers.get("authorization");
        if (!token) throw new Unauthorized("Sign in.");
        this.user = token.slice(7);
      }
    }
  `,
  "api/index.ts": `import { Session } from "../lib/session"; export default () => void Session.new();`,
  "api/whoami.ts": `import { Session } from "../lib/session"; export async function whoami() { return Session.get().user; }`,
};

const dirs: string[] = [];
const servers: ViteDevServer[] = [];

afterEach(async () => {
  while (servers.length) await servers.pop()!.close();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function project(files: Record<string, string> = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "rpc-vite-")));
  dirs.push(root);

  for (const [path, src] of Object.entries({ ...APP, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), src);
  }

  return root;
}

async function install(root: string) {
  const lib = async (name: string, entry: Record<string, string>, exports: Record<string, unknown>) => {
    const outDir = join(root, "node_modules/@expressive", name);

    await bundle({
      root: join(PACKAGES, name),
      configFile: false,
      logLevel: "silent",
      publicDir: false,
      build: {
        outDir,
        minify: false,
        lib: { entry, formats: ["es"], fileName: (_, name) => `${name}.js` },
        rollupOptions: { external: [/^node:/, /^@expressive\//] },
      },
    });

    writeFileSync(join(outDir, "package.json"), JSON.stringify({ name: `@expressive/${name}`, type: "module", exports }));
  };

  await lib("mvc", { index: "src/index.ts", host: "src/host.ts" }, { ".": "./index.js", "./host": "./host.js" });
  await lib(
    "rpc",
    { index: "src/server.ts", client: "src/client.ts", http: "src/http.ts", protocol: "src/protocol.ts", calls: "src/calls.ts" },
    { ".": { browser: "./client.js", default: "./index.js" }, "./http": "./http.js", "./protocol": "./protocol.js", "./calls": "./calls.js" },
  );
}

async function serve(root: string, config: InlineConfig = {}) {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [rpc()],
    resolve: SOURCES,
    optimizeDeps: { noDiscovery: true, include: [] },
    // one address family: on a dual-stack host, "localhost" can reach another process holding the same port on the other
    server: { host: "127.0.0.1" },
    ...config,
  });

  servers.push(server);

  return server;
}

async function listen(root: string, config: InlineConfig = {}, watch = false) {
  const server = await serve(root, watch ? config : { ...config, server: { host: "127.0.0.1", watch: null, ...config.server } });

  await server.listen(0);

  const post = async (path: string, name: string, args: unknown = [], token?: string) => {
    const response = await fetch(new URL(`${path.replace(/\/$/, "")}/${name}`, server.resolvedUrls!.local[0]), {
      method: "POST",
      headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(args),
    });

    return { status: response.status, body: response.headers.get("content-type")?.includes("json") ? await response.json() : undefined };
  };

  return { server, post };
}

describe("client", () => {
  it("will serve a server module to the client as a stub of the shared client", async () => {
    const server = await serve(project());
    const stub = (await server.transformRequest("/api/todos.ts"))!.code;

    expect(stub).toContain('const at = "/todos";');
    expect(stub).toContain('export const list = () => call(at, "list");');
    expect(stub).toContain('define("Over", "Over", "http:HttpError")');
    expect(stub).toContain('import "/api/errors.ts";');
    expect(stub).toContain('define("Late", "Late", "Billing")');
    expect(stub).toMatch(/import \{ call, define \} from ".*rpc\/src\/index\.ts"/);
    expect(stub).not.toContain("Too long");
    expect((await server.transformRequest("/api/admin/stats.ts"))!.code).toContain('const at = "/admin/stats";');
    expect((await server.transformRequest("/api/index.ts"))!.code).toContain('const at = "/";');
  });

  it("will send to the folder's path under a base", async () => {
    const server = await serve(project(), { plugins: [rpc({ base: "api/" })] });

    expect((await server.transformRequest("/api/todos.ts"))!.code).toContain('const at = "/api/todos";');
    expect((await server.transformRequest("/api/admin/stats.ts"))!.code).toContain('const at = "/api/admin/stats";');
  });

  it("will throw if a server module exports what the client cannot use", async () => {
    const server = await serve(project({ "api/bad.ts": `export function sync() {}`, "src/bad.ts": `import { sync } from "../api/bad"; sync();` }));

    await expect(server.transformRequest("/src/bad.ts").then(() => server.transformRequest("/api/bad.ts"))).rejects.toThrow(
      "api/bad.ts: sync() is not async - every call to it crosses the wire.",
    );
  });

  it("will throw if client code imports a server-only name, the host adapter or the plumbing, but not server code", async () => {
    const server = await serve(project({
      "src/server.ts": `import { Current } from "@expressive/rpc"; export const a = Current;`,
      "src/host.ts": `import { handler } from "@expressive/rpc/http"; export const a = handler;`,
      "src/plumbing.ts": `import { within } from "@expressive/rpc/protocol"; export const a = within;`,
      "src/calls.ts": `import { handle } from "@expressive/rpc/calls"; export const a = handle;`,
      "src/ok.ts": `import { NotFound, type Current } from "@expressive/rpc"; export const a: Current | string = NotFound.name;`,
    }));

    await expect(server.transformRequest("/src/server.ts")).rejects.toThrow("src/server.ts imports Current from @expressive/rpc, which only its server build exports.");
    await expect(server.transformRequest("/src/host.ts")).rejects.toThrow("src/host.ts imports @expressive/rpc/http, the host adapter - only a server entry uses it.");
    await expect(server.transformRequest("/src/plumbing.ts")).rejects.toThrow("src/plumbing.ts imports @expressive/rpc/protocol, server plumbing - only a server or host module uses it.");
    await expect(server.transformRequest("/src/calls.ts")).rejects.toThrow("src/calls.ts imports @expressive/rpc/calls, the server's calls - only its entry uses them.");
    expect((await server.transformRequest("/src/ok.ts"))!.code).toContain("NotFound");
    expect((await server.environments.rpc.transformRequest("/src/server.ts"))!.code).toContain("Current");
    expect((await server.environments.rpc.transformRequest("/src/host.ts"))!.code).toContain("handler");
    expect((await server.environments.rpc.transformRequest("/src/plumbing.ts"))!.code).toContain("within");
  });

  it("will keep the dependency scan out of the folder", async () => {
    const root = project();
    const server = await serve(root);
    const { pluginContainer } = server.environments.client;
    const main = join(root, "src/main.ts");
    const scan = (id: string, importer?: string) => pluginContainer.resolveId(id, importer, { scan: true } as {});

    expect(await scan("../api/todos", main)).toMatchObject({ id: `\0${join(root, "api/todos.ts")}`, external: true });
    expect(await scan("./main", main)).toMatchObject({ id: main });
    expect((await scan("./missing", main))?.external).toBeFalsy();
    expect(await scan("/api/todos.ts")).toMatchObject({ external: true });
    expect((await scan("vite", main))?.external).toBeFalsy();
  });

  it("will not crawl server modules during dependency discovery", async () => {
    const root = project({
      "src/main.ts": `import "client-dep"; import { list } from "../api/todos"; console.log(list);`,
      "api/todos.ts": `import { db } from "server-only-dep"; export async function list() { return db; }`,
      "node_modules/client-dep/package.json": `{ "name": "client-dep", "type": "module", "main": "index.js" }`,
      "node_modules/client-dep/index.js": `export default 1;`,
    });
    const config = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [rpc()], resolve: SOURCES, optimizeDeps: { entries: ["src/main.ts"] } }, "serve");

    expect((await optimizeDeps(config, true)).optimized).toHaveProperty("client-dep");
  });

  it("will build the client into dist/client unless told otherwise", async () => {
    const root = project();

    expect((await serve(root)).config.build.outDir).toBe("dist/client");
    expect((await serve(root, { build: { outDir: "public" } })).config.build.outDir).toBe("public");
  });
});

describe("dev server", () => {
  it("will answer a call through its folder's gates", async () => {
    const { server, post } = await listen(project());

    await server.transformRequest("/src/main.ts");
    await server.transformRequest("/api/todos.ts");
    await server.transformRequest("/api/admin/stats.ts");

    expect(await post("/todos", "list")).toEqual({ status: 401, body: { type: "http:Unauthorized", detail: "Refused.", status: 401 } });
    expect(await post("/todos", "list", [], "alice")).toEqual({ status: 200, body: ["one"] });
    expect(await post("/admin/stats", "stats", [], "alice")).toEqual({ status: 403, body: { type: "http:Forbidden", detail: "Refused.", status: 403 } });
    expect(await post("/admin/stats", "stats", [], "admin")).toEqual({ status: 200, body: { total: 1 } });
  });

  it("will read a gate's base resolved with a query, as an optimized dependency is", async () => {
    const versioned: Plugin = {
      name: "versioned",
      enforce: "pre",
      async resolveId(id, importer, options) {
        if (!id.endsWith("/mvc/src")) return;
        const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });
        return resolved && { ...resolved, id: `${resolved.id}?v=1` };
      },
    };
    const { server, post } = await listen(project(), { plugins: [versioned, rpc()] });

    await server.transformRequest("/src/main.ts");
    await server.transformRequest("/api/todos.ts");

    expect(await post("/todos", "list", [], "alice")).toEqual({ status: 200, body: ["one"] });
  });

  it("will give a call the dev bindings through Current", async () => {
    const root = project({
      "src/main.ts": `import { bound } from "../api/bound"; console.log(bound);`,
      "api/bound.ts": `import { Current } from "@expressive/rpc"; export async function bound() { return (Current.get().env as any).NAME ?? null; }`,
    });
    const { server, post } = await listen(root, { plugins: [rpc({ env: () => ({ NAME: "dev" }) })] });
    const bare = await listen(root);

    await server.transformRequest("/api/bound.ts");
    await bare.server.transformRequest("/api/bound.ts");

    expect(await post("/bound", "bound", [], "a")).toEqual({ status: 200, body: "dev" });
    expect(await bare.post("/bound", "bound", [], "a")).toEqual({ status: 200, body: null });
  });

  it("will rebuild a thrown error as its id", async () => {
    const { server, post } = await listen(project());

    await server.transformRequest("/api/todos.ts");

    expect(await post("/todos", "add", ["long"], "a")).toEqual({ status: 409, body: { type: "Over", detail: "Too long", status: 409 } });
    expect(await post("/todos", "done", ["x"], "a")).toEqual({ status: 404, body: { type: "http:NotFound", detail: "No todo x", status: 404 } });
    expect(await post("/todos", "add", { title: "ok" }, "a")).toEqual({ status: 200, body: "ok" });
  });

  it("will answer only what the client imported", async () => {
    const { server, post } = await listen(project());

    expect(await post("/todos", "list", [], "a")).toEqual({ status: 404, body: undefined });

    await server.transformRequest("/api/todos.ts");

    expect(await post("/todos", "list", [], "a")).toMatchObject({ status: 200 });
    expect(await post("/admin/stats", "stats", [], "admin")).toEqual({ status: 404, body: undefined });
  });

  it("will answer calls under a base, leaving the rest to Vite", async () => {
    const { server, post } = await listen(project(), { plugins: [rpc({ base: "/api" })] });

    await server.transformRequest("/api/todos.ts");
    await server.transformRequest("/api/admin/stats.ts");

    expect(await post("/api/todos", "list", [], "a")).toEqual({ status: 200, body: ["one"] });
    expect(await post("/api/admin/stats", "stats", [], "admin")).toEqual({ status: 200, body: { total: 1 } });
    expect(await post("/todos", "list", [], "a")).not.toMatchObject({ status: 200 });
  });

  it("will leave other requests to Vite", async () => {
    const { server } = await listen(project());
    const response = await fetch(new URL("/src/main.ts", server.resolvedUrls!.local[0]));

    expect(response.status).toBe(200);
  });

  it("will take an edit to a server module on the next call", async () => {
    const root = project();
    const { server, post } = await listen(root, {}, true);

    await server.transformRequest("/api/todos.ts");
    expect(await post("/todos", "list", [], "a")).toMatchObject({ body: ["one"] });

    await new Promise(ready => setTimeout(ready, 300));
    writeFileSync(join(root, "api/todos.ts"), readFileSync(join(root, "api/todos.ts"), "utf8").replace(`["one"]`, `["two"]`));

    await vi.waitFor(async () => expect(await post("/todos", "list", [], "a")).toMatchObject({ body: ["two"] }), { timeout: 5000 });
  }, 15_000);

  it("will keep one copy of installed @expressive packages across a reload", async () => {
    const root = project();

    await install(root);

    const { server, post } = await listen(root, { resolve: {} }, true);
    const edit = (file: string, from: string, to: string) => writeFileSync(join(root, file), readFileSync(join(root, file), "utf8").replace(from, to));

    await server.transformRequest("/api/todos.ts");
    expect(await post("/todos", "list", [], "a")).toEqual({ status: 200, body: ["one"] });

    await new Promise(ready => setTimeout(ready, 300));
    edit("api/todos.ts", `["one"]`, `["two"]`);
    await vi.waitFor(async () => expect(await post("/todos", "list", [], "a")).toEqual({ status: 200, body: ["two"] }), { timeout: 5000 });

    edit("api/index.ts", `"Refused."`, `"Sign in."`);
    await vi.waitFor(async () => {
      expect(await post("/todos", "list")).toMatchObject({ status: 401, body: { detail: "Sign in." } });
      expect(await post("/todos", "list", [], "a")).toEqual({ status: 200, body: ["two"] });
    }, { timeout: 5000 });
  }, 30_000);

  it("will run a folder's function gate, its Models in reach of the call", async () => {
    const { server, post } = await listen(project(FUNCTION_GATE));

    await server.transformRequest("/api/whoami.ts");

    expect(await post("/whoami", "whoami")).toEqual({ status: 401, body: { type: "http:Unauthorized", detail: "Sign in.", status: 401 } });
    expect(await post("/whoami", "whoami", [], "ada")).toEqual({ status: 200, body: "ada" });
  });

  it("will refuse a call through a folder whose gate is not a Model", async () => {
    const { server, post } = await listen(project({ "api/odd/index.ts": `export default class Odd extends Error {}`, "api/odd/ping.ts": `export async function ping() {}` }));

    await server.transformRequest("/api/odd/ping.ts");

    expect(await post("/odd/ping", "ping", [], "a")).toMatchObject({ status: 500, body: { detail: expect.stringContaining("api/odd/index.ts: An index's default is its folder's gate") } });
  });

  it("will fail a call to a folder exporting a class that is not an Error", async () => {
    const { server, post } = await listen(project({ "api/odd.ts": `import { EventEmitter } from "node:events"; export class Odd extends EventEmitter {} export async function ping() {}` }));

    await server.transformRequest("/api/odd.ts");

    expect((await post("/odd", "ping", [], "a")).status).toBe(500);
  });
});

const ENTRY = {
  "src/main.ts": `import { tick } from "../api/tally"; console.log(tick);`,
  "lib/count.ts": `export let count = 0; export const bump = () => ++count;`,
  "lib/prefs.ts": `import { Cookies } from "@expressive/rpc"; export class Prefs extends Cookies { theme?: string = undefined; }`,
  "api/tally.ts": `
    import { bump } from "../lib/count";
    import { Prefs } from "../lib/prefs";
    export async function tick() { return bump(); }
    export async function dark() { Prefs.set({ theme: "dark" }); }
  `,
  "server.ts": `
    import { Current } from "@expressive/rpc";
    import { handle } from "@expressive/rpc/calls";
    import { count } from "./lib/count";
    import { Prefs } from "./lib/prefs";

    export class Room {}

    export default {
      async fetch(request: Request, env: any, ctx: any) {
        const { pathname } = new URL(request.url);

        if (pathname === "/count") return Response.json({ count, name: env?.NAME ?? null });
        if (pathname === "/env") return Response.json((Current.get().env as any).NAME ?? null);
        if (pathname === "/theme") {
          const was = Prefs.get().theme ?? null;
          Prefs.set({ theme: "light" });
          return Response.json({ was, at: Current.get().url.pathname });
        }
        if (pathname === "/cf") return new Response(String(await import("cloudflare:workers")));
        if (pathname === "/later") {
          ctx.passThroughOnException();
          ctx.waitUntil(Promise.reject(new Error("late")));
          return new Response("ok");
        }
        if (pathname === "/stream") {
          const text = new TextEncoder();
          let more: () => void = () => {};
          const second = new Promise<void>(go => (more = go));
          (globalThis as any).more = more;

          return new Response(new ReadableStream({
            async start(controller) {
              controller.enqueue(text.encode("a\\n"));
              await second;
              controller.enqueue(text.encode("b\\n"));
              controller.close();
            },
          }), { headers: { "content-type": "application/x-ndjson" } });
        }

        return (await handle(request)) ?? env?.ASSETS?.fetch(request) ?? new Response("Not here.", { status: 404 });
      },
      async scheduled() {
        return "ran";
      },
    };
  `,
};

describe("build", () => {
  async function build(root: string, options?: Options, config: InlineConfig = {}) {
    const builder = await createBuilder({ root, configFile: false, logLevel: "silent", plugins: [rpc(options)], resolve: SOURCES, ...config }, null);

    await builder.buildApp();

    const server = (await import(pathToFileURL(join(root, "dist/server/index.js")).href)).default;
    const assets = join(root, "dist/client/assets");
    const client = readdirSync(assets).map(file => readFileSync(join(assets, file), "utf8")).join("\n");
    const post = async (path: string, name: string, token?: string, env?: unknown) => {
      const request = new Request(new URL(`${path.replace(/\/$/, "")}/${name}`, "http://localhost"), {
        method: "POST",
        headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
        body: "[]",
      });
      const response: Response = await server.fetch(request, env);

      return { status: response.status, body: await response.json() };
    };

    return { server, client, post };
  }

  it("will emit the client and a server bundle answering the calls the client imports", async () => {
    const root = project();
    const { server, client, post } = await build(root);

    expect(existsSync(join(root, "dist/client/index.html"))).toBe(true);
    expect(client).toContain("/todos");
    expect(client).not.toContain("Too long");
    expect(await post("/todos", "list")).toMatchObject({ status: 401 });
    expect((await server.fetch(new Request("http://localhost/todos/nope", { method: "POST" }))).status).toBe(404);
    expect((await server.fetch(new Request("http://localhost/"))).status).toBe(404);
  });

  it.each([false, true, "esbuild", "terser"] as const)("will keep a class's name on the server where the bundle holds another of it (minify %s)", async minify => {
    const root = project({
      "src/main.ts": `import { names } from "../api/admin/names"; console.log(names);`,
      "lib/event.ts": "export class Event {}",
      "lib/fired.ts": "export const fired = () => new Event('x').type; export const held = { Alone: class {} };",
      "api/admin/names.ts": "import { Event } from '../../lib/event'; import { held, fired } from '../../lib/fired'; export async function names() { return [Event.name, held.Alone.name, fired()]; }",
    });
    const { post } = await build(root, undefined, { build: { minify }, environments: { client: { build: { minify: true } } } });

    expect((await post("/admin/names", "names", "admin")).body).toEqual(["Event", "Alone", "x"]);
    expect(readFileSync(join(root, "dist/server/index.js"), "utf8").split("\n").length < 20).toBe(!!minify);
  });

  it("will hand a request that is not a call to the Worker's assets", async () => {
    const { server, post } = await build(project(), {});
    const ASSETS = { fetch: async () => new Response("asset") };

    expect(await post("/todos", "list", "a")).toEqual({ status: 200, body: ["one"] });
    expect(await post("/admin/stats", "stats", "a")).toMatchObject({ status: 403 });
    expect(await post("/admin/stats", "stats", "admin")).toEqual({ status: 200, body: { total: 1 } });
    expect(await (await server.fetch(new Request("http://localhost/"), { ASSETS })).text()).toBe("asset");

    const keyed = new Request("http://localhost/todos/add", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer a" }, body: '{"title":"ok"}' });

    expect(await (await server.fetch(keyed)).json()).toBe("ok");
  });

  it("will give a call the Worker's env through Current", async () => {
    const { post } = await build(project({
      "src/main.ts": `import { bound } from "../api/bound"; console.log(bound);`,
      "api/bound.ts": `import { Current } from "@expressive/rpc"; export async function bound() { return (Current.get().env as any).NAME; }`,
    }), {});

    expect(await post("/bound", "bound", "a", { NAME: "prod" })).toEqual({ status: 200, body: "prod" });
  });

  it("will answer calls under a base, handing the rest to the Worker's assets", async () => {
    const { server, client, post } = await build(project(), { base: "/api" });
    const ASSETS = { fetch: async () => new Response("asset") };

    expect(client).toContain("/api/admin/stats");
    expect(await post("/api/todos", "list", "a")).toEqual({ status: 200, body: ["one"] });
    expect(await post("/api/admin/stats", "stats", "admin")).toEqual({ status: 200, body: { total: 1 } });
    expect(await (await server.fetch(new Request("http://localhost/", { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }), { ASSETS })).text()).toBe("asset");
  });

  it("will keep the client's rollup options out of the server bundle", async () => {
    const root = project({ "other.html": APP["index.html"] });
    const rollupOptions = { input: { main: join(root, "index.html"), other: join(root, "other.html") }, output: { entryFileNames: "assets/[name]-entry.js" } };
    const { post } = await build(root, {}, { build: { rollupOptions } });

    expect(readdirSync(join(root, "dist/client")).sort()).toEqual(["assets", "index.html", "other.html"]);
    expect(readdirSync(join(root, "dist/server"))).toEqual(["index.js"]);
    expect(await post("/todos", "list", "a")).toEqual({ status: 200, body: ["one"] });
  });

  it("will guard only scripts that mention @expressive/rpc", async () => {
    const root = project({
      "src/notes.json": `{ "server": "import { Current } from \\"@expressive/rpc\\";" }`,
      "src/main.ts": `import notes from "./notes.json"; import { list } from "../api/todos"; console.log(notes.server, list);`,
    });
    const { client } = await build(root);

    expect(client).toContain("import { Current } from");
  });

  describe("dependencies", () => {
    const LOUD = {
      "node_modules/shout/package.json": `{ "name": "shout", "type": "module", "exports": "./index.js" }`,
      "node_modules/shout/index.js": `export const shout = text => text.toUpperCase();`,
      "api/loud.ts": `import { shout } from "shout"; export async function loud() { return shout("hi"); }`,
      "src/main.ts": `import { loud } from "../api/loud"; console.log(loud);`,
    };

    it("will bundle every dependency into the server by default", async () => {
      const root = project(LOUD);
      const { post } = await build(root, {});
      const code = readFileSync(join(root, "dist/server/index.js"), "utf8");

      expect(await post("/loud", "loud", "a")).toEqual({ status: 200, body: "HI" });
      expect(code).not.toMatch(/from\s*"shout"/);
    });

    it("will leave dependencies installed when the app sets the server's externals, bundling only the calls", async () => {
      const root = project(LOUD);

      await install(root);

      const { post } = await build(root, {}, { resolve: {}, environments: { rpc: { resolve: { noExternal: [] } } } });
      const code = readFileSync(join(root, "dist/server/index.js"), "utf8");

      expect(await post("/loud", "loud", "a")).toEqual({ status: 200, body: "HI" });
      expect(await post("/loud", "loud")).toMatchObject({ status: 401 });
      expect(code).toMatch(/from\s*"shout"/);
      expect(code).toMatch(/from\s*"@expressive\/rpc\/http"/);
      expect(code).not.toMatch(/from\s*"@expressive\/rpc\/calls"/);
    }, 30_000);

    it("will bundle what the app's noExternal names, leaving the rest installed", async () => {
      const root = project(LOUD);

      await install(root);

      const { post } = await build(root, {}, { resolve: {}, environments: { rpc: { resolve: { noExternal: ["@expressive/rpc"] } } } });
      const code = readFileSync(join(root, "dist/server/index.js"), "utf8");

      expect(await post("/loud", "loud", "a")).toEqual({ status: 200, body: "HI" });
      expect(code).toMatch(/from\s*"shout"/);
      expect(code).not.toMatch(/from\s*"@expressive\/rpc[/"]/);
    }, 30_000);
  });

  it("will build a function gate, its Models in reach of the call", async () => {
    const root = project({ ...FUNCTION_GATE, "src/main.ts": `import { whoami } from "../api/whoami"; whoami();` });
    const { post } = await build(root, {});

    expect(await post("/whoami", "whoami")).toEqual({ status: 401, body: { type: "http:Unauthorized", detail: "Sign in.", status: 401 } });
    expect(await post("/whoami", "whoami", "ada")).toEqual({ status: 200, body: "ada" });
  });

  it("will build calls with no gate in their folders", async () => {
    const root = project({ "api/index.ts": `export async function ping() { return "pong"; }`, "src/main.ts": `import { ping } from "../api"; ping();` });
    const { post } = await build(root, {});

    expect(await post("/", "ping")).toEqual({ status: 200, body: "pong" });
  });

  it("will log an error a call throws unexpectedly, its reply generic", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const root = project({ "api/x.ts": `export async function boom() { throw new Error("no database"); }`, "api/index.ts": "export {};", "src/main.ts": `import { boom } from "../api/x"; boom();` });
      const { post } = await build(root, { base: "/api" });

      expect(await post("/api/x", "boom")).toEqual({ status: 500, body: { status: 500, detail: "Internal error." } });
      expect(error.mock.calls).toEqual([[new Error("no database")]]);
    } finally {
      error.mockRestore();
    }
  });

  it("will build the server as one file, a lazily imported module included", async () => {
    const root = project({
      "api/index.ts": `export async function ping() { return (await import("../late")).pong; }`,
      "late.ts": `export const pong = "pong";`,
      "src/main.ts": `import { ping } from "../api"; ping();`,
    });
    const { post } = await build(root, {});

    expect(readdirSync(join(root, "dist/server"))).toEqual(["index.js"]);
    expect(await post("/", "ping")).toEqual({ status: 200, body: "pong" });
  });

  it("will bundle the entry as the server, sharing its modules with the calls", async () => {
    const root = project(ENTRY);
    const { server, post } = await build(root, { entry: "server.ts" });
    const bundled = await import(pathToFileURL(join(root, "dist/server/index.js")).href);
    const code = readFileSync(join(root, "dist/server/index.js"), "utf8");

    expect(await post("/tally", "tick", "a")).toEqual({ status: 200, body: 1 });
    expect(await (await server.fetch(new Request("http://localhost/count"))).json()).toEqual({ count: 1, name: null });
    expect((await server.fetch(new Request("http://localhost/"))).status).toBe(404);
    expect(await server.scheduled()).toBe("ran");
    expect(await (await server.fetch(new Request("http://localhost/env"), { NAME: "prod" })).json()).toBe("prod");

    const theme: Response = await server.fetch(new Request("http://localhost/theme", { headers: { cookie: "theme=dark" } }));

    expect(await theme.json()).toEqual({ was: "dark", at: "/theme" });
    expect(theme.headers.getSetCookie()).toEqual(["theme=light; Path=/; HttpOnly; SameSite=Lax"]);
    expect(bundled.Room).toBeTypeOf("function");
    expect(code).toContain(`import("cloudflare:workers")`);
    expect(code).not.toMatch(/(?:from|import)\s*"@expressive\/rpc\/calls"/);
  });
});

describe("a folder beside the root", () => {
  // LFCP's shape: the Vite app in app/, its calls in a sibling workspace package.
  const beside = () => {
    const files = Object.fromEntries(
      Object.entries(APP).map(([path, src]) => [["package.json", "index.html", "src/main.ts"].includes(path) ? `app/${path}` : path, src]),
    );

    files["app/src/main.ts"] = files["app/src/main.ts"].replaceAll('"../api/', '"../../api/');

    const root = project(files);

    return { root, app: join(root, "app") };
  };

  it("will answer calls from a folder outside the Vite root in dev", async () => {
    const { root, app } = beside();
    const { server, post } = await listen(app, { plugins: [rpc({ dir: "../api" })] });

    await server.transformRequest("/src/main.ts");

    const stub = (await server.transformRequest(`/@fs${root}/api/todos.ts`))!.code;

    expect(stub).toContain(`export const list = () => call(at, "list");`);
    expect(stub).not.toContain("Too long");
    expect(await post("/todos", "list")).toMatchObject({ status: 401 });
    expect(await post("/todos", "list", [], "a")).toEqual({ status: 200, body: ["one"] });
  });

  it("will build calls from a folder outside the Vite root", async () => {
    const { app } = beside();
    const builder = await createBuilder({ root: app, configFile: false, logLevel: "silent", plugins: [rpc({ dir: "../api" })], resolve: SOURCES }, null);

    await builder.buildApp();

    const server = (await import(pathToFileURL(join(app, "dist/server/index.js")).href)).default;
    const call = async (path: string, name: string, token: string) => {
      const response: Response = await server.fetch(
        new Request(new URL(`${path.replace(/\/$/, "")}/${name}`, "http://localhost"), {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: "[]",
        }),
      );

      return { status: response.status, body: await response.json() };
    };

    expect(await call("/todos", "list", "a")).toEqual({ status: 200, body: ["one"] });
    expect(await call("/admin/stats", "stats", "a")).toMatchObject({ status: 403 });
    expect(await call("/admin/stats", "stats", "admin")).toEqual({ status: 200, body: { total: 1 } });
  });

  it("will resolve the folder's own tsconfig paths with resolve.tsconfigPaths", async () => {
    const { root, app } = beside();

    writeFileSync(join(root, "api/tsconfig.json"), JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "data/*": ["./data/*"] } } }));
    mkdirSync(join(root, "api/data"));
    writeFileSync(join(root, "api/data/todos.ts"), `export const seed = ["seeded"];`);
    writeFileSync(join(root, "api/todos.ts"), `import { seed } from "data/todos"; export async function list() { return seed; }`);
    writeFileSync(join(root, "app/src/main.ts"), `import { list } from "../../api/todos"; console.log(list);`);

    const { server, post } = await listen(app, { plugins: [rpc({ dir: "../api" })], resolve: { ...SOURCES, tsconfigPaths: true } });

    await server.transformRequest("/src/main.ts");
    await server.transformRequest(`/@fs${root}/api/todos.ts`);

    expect(await post("/todos", "list", [], "a")).toEqual({ status: 200, body: ["seeded"] });
  });
});

describe("entry", () => {
  const get = (server: ViteDevServer, path: string) => fetch(new URL(path, server.resolvedUrls!.local[0]));

  it("will run the app's entry in dev, with the calls, its own routes and Vite for the rest", async () => {
    const { server, post } = await listen(project(ENTRY), { plugins: [rpc({ entry: "server.ts", env: () => ({ NAME: "dev" }) })] });

    await server.transformRequest("/api/tally.ts");

    expect(await post("/tally", "tick", [], "a")).toEqual({ status: 200, body: 1 });
    expect(await post("/tally", "tick")).toMatchObject({ status: 401 });
    expect(await (await get(server, "/count")).json()).toEqual({ count: 1, name: "dev" });
    expect(await (await get(server, "/env")).json()).toBe("dev");
    expect(await (await get(server, "/")).text()).toContain(`<script type="module"`);
  });

  it("will hand the entry calls under a base, its own routes alongside", async () => {
    const { server, post } = await listen(project(ENTRY), { plugins: [rpc({ entry: "server.ts", base: "/api" })] });

    await server.transformRequest("/api/tally.ts");

    expect(await post("/api/tally", "tick", [], "a")).toEqual({ status: 200, body: 1 });
    expect(await post("/tally", "tick", [], "a")).not.toMatchObject({ status: 200 });
    expect(await (await get(server, "/count")).json()).toEqual({ count: 1, name: null });
  });

  it("will run the entry's routes in the request's scope, with what Cookies set on the response", async () => {
    const { server } = await listen(project(ENTRY), { plugins: [rpc({ entry: "server.ts" })] });
    const theme = await fetch(new URL("/theme", server.resolvedUrls!.local[0]), { headers: { cookie: "theme=dark" } });

    expect(await theme.json()).toEqual({ was: "dark", at: "/theme" });
    expect(theme.headers.getSetCookie()).toEqual(["theme=light; Path=/; HttpOnly; SameSite=Lax"]);

    await server.transformRequest("/api/tally.ts");

    const call = await fetch(new URL("/tally/dark", server.resolvedUrls!.local[0]), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer a" },
      body: "[]",
    });

    expect(call.headers.getSetCookie()).toEqual(["theme=dark; Path=/; HttpOnly; SameSite=Lax"]);
    expect(await (await get(server, "/")).text()).toContain(`<script type="module"`);
  });

  it("will stream a route's response as it is written", async () => {
    const { server } = await listen(project(ENTRY), { plugins: [rpc({ entry: "server.ts" })] });
    const reader = (await get(server, "/stream")).body!.getReader();
    const text = new TextDecoder();

    expect(text.decode((await reader.read()).value)).toBe("a\n");
    (globalThis as any).more();
    expect(text.decode((await reader.read()).value)).toBe("b\n");
    expect((await reader.read()).done).toBe(true);
  });

  it("will log a rejected waitUntil without failing the response", async () => {
    const { server } = await listen(project(ENTRY), { plugins: [rpc({ entry: "server.ts" })] });
    const error = vi.spyOn(server.config.logger, "error");

    expect(await (await get(server, "/later")).text()).toBe("ok");
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith("server.ts waitUntil: Error: late"));
  });

  it("will take an edit to the entry on the next request", async () => {
    const root = project(ENTRY);
    const { server } = await listen(root, { plugins: [rpc({ entry: "server.ts" })] }, true);

    expect(await (await get(server, "/count")).json()).toEqual({ count: 0, name: null });

    await new Promise(ready => setTimeout(ready, 300));
    writeFileSync(join(root, "server.ts"), readFileSync(join(root, "server.ts"), "utf8").replace("name: env?.NAME ?? null", `name: "edited"`));

    await vi.waitFor(async () => expect(await (await get(server, "/count")).json()).toEqual({ count: 0, name: "edited" }), { timeout: 5000 });
  }, 15_000);

  it("will keep the newer dev server's calls when an older one closes", async () => {
    const older = await listen(project(ENTRY), { plugins: [rpc({ entry: "server.ts" })] });
    const { server, post } = await listen(project(ENTRY), { plugins: [rpc({ entry: "server.ts" })] });

    await server.transformRequest("/api/tally.ts");
    servers.splice(servers.indexOf(older.server), 1);
    await older.server.close();

    expect(await post("/tally", "tick", [], "a")).toEqual({ status: 200, body: 1 });
  });

  it("will fail a request when the entry has no default fetch", async () => {
    const { server } = await listen(project({ ...ENTRY, "server.ts": `export default {};` }), { plugins: [rpc({ entry: "server.ts" })] });

    expect((await get(server, "/count")).status).toBe(500);
  });

});

describe("groups", () => {
  const GROUPS = {
    "src/main.ts": `import * as shop from "../api/shop"; import { list } from "../api/todos"; import type { Item } from "../api/shop/cart"; const item: Item | undefined = undefined; console.log(shop, list, item);`,
    "api/shop/index.ts": `
      import { Model } from "@expressive/mvc";
      import { Current, Forbidden } from "@expressive/rpc";
      import { list, add, Over } from "./cart";
      import { statistics } from "./admin";
      export type * as types from "./cart";
      export default class Shop extends Model {
        protected new() { if (Current.get().request.headers.get("x-closed")) throw new Forbidden("Closed."); }
      }
      export async function hours() { return "9-5"; }
      export const cart = { list, add, errors: { Over } };
      export { statistics as stats };
    `,
    "api/shop/errors.ts": APP["api/errors.ts"],
    "api/shop/cart.ts": APP["api/todos.ts"] + `
      export type Item = { title: string };
      export const PAGE = 20;
      export function page() { return PAGE; }
      export async function internal() { return "secret"; }
    `,
    "api/shop/admin/index.ts": APP["api/admin/index.ts"].replace("../../lib", "../../../lib") + `\nexport { stats as statistics } from "./stats";`,
    "api/shop/admin/stats.ts": APP["api/admin/stats.ts"],
  };

  const INDEXES = (): InlineConfig => ({ plugins: [rpc({ test: /(^|\/)index\.ts$/ })] });

  it("will serve a module's groups and leaves from the stubs of the modules defining them, beside its own calls", async () => {
    const server = await serve(project(GROUPS), INDEXES());
    const shop = (await server.transformRequest("/api/shop/index.ts"))!.code;
    const cart = (await server.transformRequest("/api/shop/cart.ts?rpc"))!.code;

    expect(shop).toMatch(/import \{ list as t0, add as t1, Over as t2 \} from "\/api\/shop\/cart\.ts\?rpc";/);
    expect(shop).toMatch(/import \{ stats as t3 \} from "\/api\/shop\/admin\/stats\.ts\?rpc";/);
    expect(shop).toContain(`export const hours = () => call(at, "hours"`);
    expect(shop).not.toContain("Closed.");
    expect(shop.replace(/\s+/g, "")).toContain(`constg0={"list":t0,"add":t1,"errors":{"Over":t2}};export{g0as"cart",t3as"stats"};`);
    expect(cart).toContain(`const at = "/shop/cart";`);
    expect(cart).toContain(`export const list = () => call(at, "list"`);
    expect(cart).toContain(`export const add = (a0) => call(at, "add"`);
    expect(cart).toMatch(/import "\/api\/shop\/errors\.ts\?rpc";/);
    expect(cart).not.toContain("internal");
    expect(cart).not.toContain("PAGE");
    expect(cart).toContain('define("Late", "Late", "Billing")');
  });

  it("will name a group's imports apart from the module's own calls", async () => {
    const server = await serve(project({ ...GROUPS, "api/shop/index.ts": `import { list } from "./cart"; export const cart = { list }; export async function t0() {}` }), INDEXES());
    const shop = (await server.transformRequest("/api/shop/index.ts"))!.code;

    expect(shop).toMatch(/import \{ list as _t0 \} from "\/api\/shop\/cart\.ts\?rpc";/);
    expect(shop).toContain(`export const t0 = () => call(at, "t0"`);
  });

  it("will leave a module the test does not select plain, unless a server module reaches it", async () => {
    const server = await serve(project(GROUPS), INDEXES());

    expect((await server.transformRequest("/api/shop/cart.ts"))!.code).toContain("secret");
    expect((await server.transformRequest("/api/todos.ts"))!.code).toContain('"one"');
  });

  it("will group calls in any server module, every module a server module by default", async () => {
    const server = await serve(project({ ...GROUPS, "api/shop/cart.ts": APP["api/todos.ts"] + "export async function internal() {}" }));
    const shop = (await server.transformRequest("/api/shop/index.ts"))!.code;
    const cart = (await server.transformRequest("/api/shop/cart.ts"))!.code;

    expect(shop).toMatch(/import \{ list as t0, add as t1, Over as t2 \} from "\/api\/shop\/cart\.ts";/);
    expect(cart).toContain(`export const internal = () => call(at, "internal"`);
  });

  it("will answer only reached leaves, each through the gates of selected indexes along its folder", async () => {
    const { server, post } = await listen(project(GROUPS), INDEXES());

    await server.transformRequest("/src/main.ts");
    await server.transformRequest("/api/shop/index.ts");
    await server.transformRequest("/api/shop/cart.ts?rpc");
    await server.transformRequest("/api/shop/admin/stats.ts?rpc");

    const closed = await fetch(new URL("/shop/cart/list", server.resolvedUrls!.local[0]), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer a", "x-closed": "1" },
      body: "[]",
    });

    expect(closed.status).toBe(403);
    expect(await post("/shop/cart", "list")).toMatchObject({ status: 401 });
    expect(await post("/shop/cart", "list", [], "a")).toEqual({ status: 200, body: ["one"] });
    expect(await post("/shop", "hours", [], "a")).toEqual({ status: 200, body: "9-5" });
    expect(await post("/shop/cart", "add", ["long"], "a")).toMatchObject({ status: 409, body: { type: "Over" } });
    expect(await post("/shop/cart", "internal", [], "a")).toEqual({ status: 404, body: undefined });
    expect(await post("/shop/admin/stats", "stats", [], "a")).toMatchObject({ status: 403 });
    expect(await post("/shop/admin/stats", "stats", [], "admin")).toEqual({ status: 200, body: { total: 1 } });
    expect(await post("/todos", "list", [], "a")).toEqual({ status: 404, body: undefined });
  });

  it("will take a folder's gate only from an index the test selects", async () => {
    const { server, post } = await listen(project(GROUPS), { plugins: [rpc({ test: path => path === "shop/index.ts" })] });

    await server.transformRequest("/api/shop/index.ts");
    await server.transformRequest("/api/shop/cart.ts?rpc");

    expect(await post("/shop/cart", "list")).toEqual({ status: 200, body: ["one"] });
  });

  const REACH = {
    "api/lib/p.ts": `export async function x() { return "x"; } export async function y() { return "y"; } export async function z() { return "z"; }`,
    "api/a/index.ts": `import { x } from "../lib/p"; export const a = { x };`,
    "api/b/index.ts": `import { y } from "../lib/p"; export const b = { y };`,
    "api/node_modules/dep/index.ts": `export const dep = 1;`,
  };

  it("will stub a plain module for every server module reaching it, whichever loads first", async () => {
    const root = project({ ...REACH, "api/c/index.ts": `export const c = {};` });
    const skip = new Set<string>();
    const { server, post } = await listen(root, { plugins: [rpc({ test: path => /(^|\/)index\.ts$/.test(path) && !skip.has(path) })] }, true);
    const stub = async () => (await server.transformRequest("/api/lib/p.ts?rpc"))!.code;

    await server.transformRequest("/api/a/index.ts");
    expect(await stub()).toContain(`export const y = () => call(at, "y"`);
    expect(await stub()).not.toContain(`call(at, "z"`);

    await server.transformRequest("/api/b/index.ts");
    expect(await post("/lib/p", "y", [], "a")).toEqual({ status: 200, body: "y" });

    await new Promise(ready => setTimeout(ready, 300));
    writeFileSync(join(root, "api/c/index.ts"), `import { z } from "../lib/p"; export const c = { z };`);

    await vi.waitFor(async () => {
      await server.transformRequest("/api/c/index.ts");
      expect(await stub()).toContain(`export const z = () => call(at, "z"`);
    }, { timeout: 5000 });

    skip.add("b/index.ts");
    server.environments.client.moduleGraph.invalidateAll();
    expect(await stub()).not.toContain(`call(at, "y"`);
  }, 15_000);

  it("will build a plain module's stub with every server module's leaves, however late one is found", async () => {
    const root = project({
      ...REACH,
      "src/main.ts": `import { a } from "../api/a"; import { deep } from "./deep"; console.log(a, deep);`,
      "src/deep.ts": `export { deeper as deep } from "./deeper";`,
      "src/deeper.ts": `import { b } from "../api/b"; export const deeper = b;`,
    });
    const builder = await createBuilder({ root, configFile: false, logLevel: "silent", plugins: [rpc({ test: /(^|\/)index\.ts$/g })], resolve: SOURCES }, null);

    await builder.buildApp();

    const server = (await import(pathToFileURL(join(root, "dist/server/index.js")).href)).default;
    const post = async (name: string) => {
      const response: Response = await server.fetch(new Request(`http://localhost/lib/p/${name}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer a" },
        body: "[]",
      }));

      return response.status;
    };

    expect([await post("x"), await post("y"), await post("z")]).toEqual([200, 200, 404]);
  });

  it("will stop answering a leaf its module drops", async () => {
    const root = project(GROUPS);
    const { server, post } = await listen(root, INDEXES(), true);

    await server.transformRequest("/api/shop/index.ts");
    await server.transformRequest("/api/shop/cart.ts?rpc");
    expect(await post("/shop/cart", "add", ["a"], "a")).toEqual({ status: 200, body: "a" });

    await new Promise(ready => setTimeout(ready, 300));
    writeFileSync(join(root, "api/shop/index.ts"), GROUPS["api/shop/index.ts"].replace("list, add, Over }", "list, Over }").replace("list, add, errors", "list, errors"));

    await vi.waitFor(async () => {
      await server.transformRequest("/api/shop/index.ts");
      expect(await post("/shop/cart", "add", ["a"], "a")).toEqual({ status: 404, body: undefined });
    }, { timeout: 5000 });
    expect(await post("/shop/cart", "list", [], "a")).toMatchObject({ status: 200 });
  }, 15_000);

  it("will resolve a stub's import of a plain module in the folder to that module's stub", async () => {
    const root = project(GROUPS);
    const server = await serve(root, INDEXES());
    const main = join(root, "src/main.ts");
    const shop = join(root, "api/shop/index.ts");
    const resolve = (id: string, importer?: string, options = {}) => server.environments.client.pluginContainer.resolveId(id, importer, options);

    expect(await resolve("./cart", shop)).toMatchObject({ id: `${join(root, "api/shop/cart.ts")}?rpc` });
    expect(await resolve("./errors", `${join(root, "api/shop/cart.ts")}?rpc`)).toMatchObject({ id: `${join(root, "api/shop/errors.ts")}?rpc` });
    expect(await resolve("./admin", shop)).toMatchObject({ id: join(root, "api/shop/admin/index.ts") });
    expect(await resolve("./missing", shop)).toBeNull();
    expect(await resolve("../api/shop/cart", main)).toMatchObject({ id: join(root, "api/shop/cart.ts") });
    expect(await resolve("../api/shop", main, { scan: true })).toMatchObject({ external: true });
    expect(await resolve("../api/shop/cart", main, { scan: true })).toMatchObject({ id: join(root, "api/shop/cart.ts") });
    expect(await server.environments.rpc.pluginContainer.resolveId("./cart", shop)).toMatchObject({ id: join(root, "api/shop/cart.ts") });
  });

  it("will throw if a group is not an object of leaves from the folder", async () => {
    const server = await serve(project({ ...GROUPS, "api/shop/index.ts": `import { list } from "../../lib/list"; async function ping() {} export const api = { ping, list };`, "lib/list.ts": APP["api/admin/stats.ts"].replace("stats", "list") }));

    await expect(server.transformRequest("/api/shop/index.ts")).rejects.toThrow(
      "api/shop/index.ts: api.ping is not an imported name - a leaf is a function or Error class imported by name from the module under the folder that defines it. " +
        `api.list is defined outside the folder, in ${join(server.config.root, "lib/list.ts")}`,
    );

    const own = await serve(project({ ...GROUPS, "api/shop/index.ts": `import { list } from "./cart"; export const api = { list }; export const count = 1;` }));

    await expect(own.transformRequest("/api/shop/index.ts")).rejects.toThrow("api/shop/index.ts: count is neither an async function nor an Error subclass");
  });

  it("will build a server answering only reached leaves, behind their folders' gates", async () => {
    const root = project(GROUPS);
    const builder = await createBuilder({ root, configFile: false, logLevel: "silent", plugins: [rpc({ test: /(^|\/)index\.ts$/ })], resolve: SOURCES }, null);

    await builder.buildApp();

    const server = (await import(pathToFileURL(join(root, "dist/server/index.js")).href)).default;
    const post = async (path: string, name: string, token?: string) => {
      const response: Response = await server.fetch(new Request(new URL(`${path.replace(/\/$/, "")}/${name}`, "http://localhost"), {
        method: "POST",
        headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
        body: "[]",
      }));

      return { status: response.status, body: response.status === 404 ? undefined : await response.json() };
    };

    expect(await post("/shop/cart", "list")).toMatchObject({ status: 401 });
    expect(await post("/shop/cart", "list", "a")).toEqual({ status: 200, body: ["one"] });
    expect(await post("/shop/cart", "internal", "a")).toEqual({ status: 404, body: undefined });
    expect(await post("/shop", "hours", "a")).toEqual({ status: 200, body: "9-5" });
    expect(await post("/shop/admin/stats", "stats", "a")).toMatchObject({ status: 403 });
    expect(await post("/shop/admin/stats", "stats", "admin")).toEqual({ status: 200, body: { total: 1 } });
    expect(await post("/todos", "list", "a")).toEqual({ status: 404, body: undefined });
  });
});

describe("remote classes", () => {
  const VENDOR = join(PACKAGES, "rpc/example/vendor");
  const vendor = (file: string) => readFileSync(join(VENDOR, file), "utf8");
  const REMOTE = {
    "node_modules/tally/package.json": vendor("package.json"),
    "node_modules/tally/server.js": vendor("server.js"),
    "node_modules/tally/rpc-runtime.js": vendor("rpc-runtime.js"),
    "node_modules/faults/package.json": `{ "name": "faults", "type": "module", "exports": "./index.js" }`,
    "node_modules/faults/index.js": `export class Fault extends Error { static from = "the faults package"; }`,
    "src/main.ts": `import { Note, Invalid } from "../api/admin/notes"; console.log(Note, Invalid);`,
    "api/admin/notes.ts": `
      import { Table, TallyError } from "tally";
      import { Fault } from "faults";
      export class Note extends Table {
        text = "";
        get secret() { return "server only"; }
      }
      export class Invalid extends Fault {}
      export class Full extends TallyError {}
      export async function fail() { throw new Invalid("Bad note."); }
      export async function fill() { throw new Full("No room."); }
    `,
  };

  it("will stub a class as what the base of its package's rpc-runtime makes of it, and another package's as an error", async () => {
    const server = await serve(project(REMOTE));
    const stub = (await server.transformRequest("/api/admin/notes.ts"))!.code;

    expect(stub).toMatch(/clientFor \} from ".*rpc\/src\/index\.ts"/);
    expect(stub).toMatch(/import \{ Table as r0 \} from "\/node_modules\/tally\/rpc-runtime\.js/);
    expect(stub).toContain(`export const Note = /* @__PURE__ */ clientFor(r0, at, "Note");`);
    expect(stub).toContain(`export const Invalid = define("Invalid", "Invalid");\nexport const Full = define("Full", "Full");`);
    expect(stub.match(/tally/g)).toHaveLength(1);
    expect(stub).not.toContain("faults");
    expect(stub).not.toContain("server only");
  });

  it("will answer a stand-in through its folder's gates, and throw an error class as itself", async () => {
    const { server, post } = await listen(project(REMOTE));

    await server.transformRequest("/api/admin/notes.ts");

    expect(await post("/admin/notes", "note", [{ add: { text: "hi" } }], "user")).toMatchObject({ status: 403 });
    expect(await post("/admin/notes", "note", [{ add: { text: "hi" } }], "admin")).toEqual({ status: 200, body: { $class: [{ id: 1, text: "hi" }, "/admin/notes/note"] } });
    expect(await post("/admin/notes", "note", [{}], "admin")).toEqual({ status: 200, body: [{ $class: [{ id: 1, text: "hi" }, "/admin/notes/note"] }] });
    expect(await post("/admin/notes", "fail", [], "admin")).toMatchObject({ status: 500, body: { type: "Invalid", detail: "Bad note." } });
    expect(await post("/admin/notes", "fill", [], "admin")).toMatchObject({ status: 500, body: { type: "Full", detail: "No room." } });
    expect(await post("/admin/notes", "Invalid", [{}], "admin")).toMatchObject({ status: 404 });
    expect(await post("/admin/notes", "Full", [{}], "admin")).toMatchObject({ status: 404 });
  });

  it("will fail the build when the package's rpc-runtime is not an ES module", async () => {
    const server = await serve(project({ ...REMOTE, "node_modules/tally/rpc-runtime.js": `exports.Table = class {};` }));

    await expect(server.transformRequest("/api/admin/notes.ts")).rejects.toThrow("api/admin/notes.ts: tally's rpc-runtime must be an ES module.");
  });

  it("will not follow a base an alias resolves into the app", async () => {
    const root = project({
      "lib/errors.ts": `export * from "./more";`,
      "lib/more.ts": `export class More extends Error {}`,
      "api/bad.ts": `import { More } from "@/lib/errors"; export class Bad extends More {}`,
    });
    const server = await serve(root, { resolve: { alias: [...(SOURCES!.alias as []), { find: /^@\//, replacement: `${root}/` }] } });
    const stub = (await server.transformRequest("/api/bad.ts"))!.code;

    expect(stub).toContain(`export const Bad = define("Bad", "Bad");`);
    expect(stub).not.toContain("lib/errors");
  });

  it("will stub a class extending another of its module from that one's stand-in, each answering for itself", async () => {
    const { server, post } = await listen(project({ ...REMOTE, "api/kinds.ts": `import { Table } from "tally"; export class Kind extends Table {} export class Sub extends Kind {}` }));
    const stub = (await server.transformRequest("/api/kinds.ts"))!.code;

    expect(stub).toContain(`export const Kind = /* @__PURE__ */ clientFor(r0, at, "Kind");\nexport const Sub = /* @__PURE__ */ clientFor(Kind, at, "Sub");`);
    expect(await post("/kinds", "sub", [{ add: { text: "sub" } }], "user")).toEqual({ status: 200, body: { $class: [{ id: 1, text: "sub" }, "/kinds/sub"] } });
    expect(await post("/kinds", "kind", [{}], "user")).toEqual({ status: 200, body: [] });
    expect(await post("/kinds", "sub", [{}], "user")).toEqual({ status: 200, body: [{ $class: [{ id: 1, text: "sub" }, "/kinds/sub"] }] });
  });

  it("will stub a class again once its linked package loses its rpc-runtime or has it back", async () => {
    const root = project({
      "linked/tally/package.json": vendor("package.json"),
      "linked/tally/server.js": vendor("server.js"),
      "linked/tally/rpc-runtime.js": vendor("rpc-runtime.js"),
      "api/notes.ts": `import { Table } from "tally"; export class Note extends Table {}`,
    });

    mkdirSync(join(root, "node_modules"));
    symlinkSync(join(root, "linked/tally"), join(root, "node_modules/tally"));

    const { server } = await listen(root, {}, true);
    const stub = async () => (await server.transformRequest("/api/notes.ts"))!.code;

    const refused = "api/notes.ts: Note is a class but not an Error - only error classes reach the client.";

    expect(await stub()).toContain(`export const Note = /* @__PURE__ */ clientFor(r0, at, "Note");`);

    const settled = () => new Promise(ready => setTimeout(ready, 300));

    await settled();
    writeFileSync(join(root, "linked/tally/package.json"), `{ "name": "tally", "type": "module", "exports": "./server.js" }`);
    await vi.waitFor(() => expect(stub()).rejects.toThrow(refused), { timeout: 5000 });

    await settled();
    writeFileSync(join(root, "linked/tally/rpc-runtime.js"), `export class Other {}`);
    writeFileSync(join(root, "linked/tally/package.json"), vendor("package.json"));
    await new Promise(ready => setTimeout(ready, 600));
    expect(await stub()).toContain(`export const Note = define("Note", "Note");`);

    writeFileSync(join(root, "linked/tally/rpc-runtime.js"), vendor("rpc-runtime.js"));
    await vi.waitFor(async () => expect(await stub()).toContain(`export const Note = /* @__PURE__ */ clientFor(r0, at, "Note");`), { timeout: 5000 });
  }, 15_000);

  it("will not stub or serve a class of a plain module that no server module reaches by name", async () => {
    const root = project({
      ...REMOTE,
      "api/index.ts": `import { list, Note } from "./notes"; export const notes = { list, Note };`,
      "api/notes.ts": `
        import { Table } from "tally";
        export async function list() { return []; }
        export async function hidden() {}
        export class Note extends Table { text = ""; }
        export class Secret extends Table {}
      `,
    });
    const { server, post } = await listen(root, { plugins: [rpc({ test: /(^|\/)index\.ts$/ })], server: { preTransformRequests: false } });

    await server.transformRequest("/api/index.ts");

    const stub = (await server.transformRequest("/api/notes.ts?rpc"))!.code;

    expect(stub).toContain(`export const Note = /* @__PURE__ */ clientFor(`);
    expect(stub).not.toContain("Secret");
    expect(await post("/notes", "note", [{ add: { text: "hi" } }])).toEqual({ status: 200, body: { $class: [{ id: 1, text: "hi" }, "/notes/note"] } });
    expect(await post("/notes", "hidden")).toMatchObject({ status: 404 });
    expect(await post("/notes", "Secret", [{}])).toMatchObject({ status: 404 });

    writeFileSync(join(root, "api/index.ts"), `import { list } from "./notes"; export const notes = { list };`);
    server.environments.client.moduleGraph.invalidateAll();
    await server.transformRequest("/api/index.ts");

    expect(await post("/notes", "note", [{}])).toMatchObject({ status: 404 });
    expect(await post("/notes", "list")).toEqual({ status: 200, body: [] });
  });

  it("will build a client holding the rpc-runtime alone, less a class it never imports, and a server answering with the package's own", async () => {
    const root = project({ ...REMOTE, "api/admin/notes.ts": `${REMOTE["api/admin/notes.ts"]} export class Spare extends Table {}` });
    const builder = await createBuilder({ root, configFile: false, logLevel: "silent", plugins: [rpc({ base: "/api" })], resolve: SOURCES }, null);

    await builder.buildApp();

    const server = (await import(pathToFileURL(join(root, "dist/server/index.js")).href)).default;
    const html = readFileSync(join(root, "dist/client/index.html"), "utf8");
    const entry = readFileSync(join(root, "dist/client", html.match(/src="\/(assets\/[^"]+\.js)"/)![1]), "utf8");
    const post = async (path: string, body: unknown, token: string) => {
      const response: Response = await server.fetch(new Request(new URL(path, "http://localhost"), { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify([body]) }));

      return { status: response.status, body: await response.json() };
    };

    expect(entry).toContain("`/api/admin/notes`");
    expect(entry).toContain("static client");
    expect(entry).not.toContain("Spare");
    expect(entry).not.toContain("static server(");
    expect(entry).not.toContain("server only");
    expect(entry).not.toContain("the faults package");
    expect(readdirSync(join(root, "dist/server"))).toEqual(["index.js"]);
    expect(await post("/api/admin/notes/note", { add: { text: "built" } }, "user")).toMatchObject({ status: 403 });
    expect(await post("/api/admin/notes/note", { add: { text: "built" } }, "admin")).toMatchObject({ status: 200, body: { $class: [{ id: 1, text: "built" }, "/api/admin/notes/note"] } });
    expect(await post("/api/admin/notes/fail", undefined, "admin")).toMatchObject({ status: 500, body: { type: "Invalid" } });
    expect(await post("/api/admin/notes/fill", undefined, "admin")).toMatchObject({ status: 500, body: { type: "Full" } });
  });
});

describe("a gate from elsewhere", () => {
  const LIB = `
    import { Current, Unauthorized } from "@expressive/rpc";
    export const guard = () => { if (!Current.get().request.headers.get("authorization")) throw new Unauthorized("Sign in."); };
    export const missing = undefined;
    export default guard;
  `;

  async function answers(index: string, token?: string, files: Record<string, string> = {}) {
    const root = project({ "lib/guard.ts": LIB, "api/index.ts": index, ...files });

    if (!index) rmSync(join(root, "api/index.ts"));

    const { server, post } = await listen(root);

    await server.transformRequest("/api/todos.ts");

    const dev = await post("/todos", "list", [], token);
    const built = async () => {
      await (await createBuilder({ root, configFile: false, logLevel: "silent", plugins: [rpc()], resolve: SOURCES }, null)).buildApp();

      const { default: app } = await import(pathToFileURL(join(root, "dist/server/index.js")).href);
      const headers = { "content-type": "application/json", ...(token && { authorization: token }) };

      return (await app.fetch(new Request("http://localhost/todos/list", { method: "POST", headers, body: "[]" }))).status;
    };

    return { dev, built };
  }

  it.each([
    `export { default } from "../lib/guard";`,
    `export { guard as default } from "../lib/guard";`,
    `import { guard } from "../lib/guard"; export { guard as default };`,
    `import guard from "../lib/guard"; export default guard;`,
  ])("will gate the folder: %s", async index => {
    const open = await answers(index, "a");
    const shut = await answers(index);

    expect([open.dev.status, await open.built()]).toEqual([200, 200]);
    expect([shut.dev.status, await shut.built()]).toEqual([401, 401]);
  });

  it.each([
    ["\n", "It is empty"],
    [`export * from "../lib/guard";`, 'leaves out its default'],
    [`export default undefined;`, "An index's default is its folder's gate"],
    [`export * as default from "../lib/guard";`, "An index's default is its folder's gate"],
    [`export { missing as default } from "../lib/guard";`, "index.ts: its default is its folder's gate, and loaded as neither"],
    [`export * from "./guard";`, "leaves out its default"],
    [`export * from "./guard.js";`, "leaves out its default"],
    [`import { guard } from "../lib/guard"; export = guard;`, "reads as CommonJS exports"],
    [`module.exports = () => { throw new Error("no"); };`, "reads as CommonJS exports"],
    [`"use strict"; exports.default = () => {};`, "reads as CommonJS exports"],
    ['Object.defineProperty(exports, "default", { value: () => {} });', "reads as CommonJS exports"],
    ['Object.assign(exports, { default: () => {} });', "reads as CommonJS exports"],
    ['Object.assign(module.exports, { default: () => {} });', "reads as CommonJS exports"],
    ['module["exports"] = () => {};', "reads as CommonJS exports"],
    ['module[`exports`] = () => {};', "reads as CommonJS exports"],
    ['const gate = (module.exports = () => {});', "reads as CommonJS exports"],
    ['if (true) module.exports = () => {};', "reads as CommonJS exports"],
    ['(() => { exports.default = () => {}; })();', "reads as CommonJS exports"],
    ['__exportStar(require("./guard"), exports);', "reads as CommonJS exports"],
    ['const own = module; own.exports = () => {};', "reads as CommonJS exports"],
    ['const { exports: own } = module; own.default = () => {};', "reads as CommonJS exports"],
    ['this.default = () => {};', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; module.exports = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; module["exports"] = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; Object.assign(exports, { default: guard });', "reads as CommonJS exports"],
    ['import { guard, type guard as exports } from "../lib/guard"; exports.default = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; import type module from "../lib/guard"; module.exports = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; (module as any).exports = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; (module).exports = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; module!.exports = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; const m = module; m.exports = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; const { exports: e } = module; e.default = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; Object.assign(module, { exports: guard });', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; import m = module; m.exports = guard;', "reads as CommonJS exports"],
    ['import type { X } from "../lib/guard"; const m = module; m.exports = () => {};', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; { const exports = 1; } exports.default = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; declare const exports: any; exports.default = guard;', "reads as CommonJS exports"],
    ['import { guard } from "../lib/guard"; ((exports = module) => { exports.exports = guard; })();', "reads as CommonJS exports"],
    ['var exports; exports.default = () => {};', "reads as CommonJS exports"],
    ['const load = function(this: any) { return this; }; (() => { this.default = load; })();', "reads as CommonJS exports"],
    ['import type { X } from "../lib/guard"; var module; module.exports = () => {};', "reads as CommonJS exports"],
    ['import type { X } from "../lib/guard"; this.default = () => {};', "reads as CommonJS exports"],
    ['import { type X } from "../lib/guard"; var exports; exports.default = () => {};', "reads as CommonJS exports"],
    ['export type X = 1; function exports() {} exports.default = () => {};', "reads as CommonJS exports"],
    ['export interface X {} var module; module.exports = () => {};', "reads as CommonJS exports"],
    ['export declare const x: number; var module; module.exports = () => {};', "reads as CommonJS exports"],
    ['const x = 1; export { type x }; var module; module.exports = () => {};', "reads as CommonJS exports"],
    [`export { type default } from "../lib/guard";`, "as a type alone"],
    [`export type { default } from "../lib/guard";`, "as a type alone"],
  ])("will refuse in dev and a build: %s", async (index, problem) => {
    const { dev, built } = await answers(index, "a", { "api/guard.ts": `export { default } from "../lib/guard";` });

    expect(dev.status).toBe(500);
    expect(JSON.stringify(dev.body)).toContain(problem);
    await expect(built()).rejects.toThrow(problem);
  });

  it.each(["index.tsx", "index.jsx", "index.js", "index.mts", "index.mjs"])("will gate the folder by its %s", async name => {
    const shut = await answers("", undefined, { [`api/${name}`]: `export { default } from "../lib/guard";` });

    expect([shut.dev.status, await shut.built()]).toEqual([401, 401]);
  });

  it.each([
    [["index.cjs"], "index.cjs reads as the folder's index, but isn't one"],
    [["Index.mts"], "Index.mts reads as the folder's index, but isn't one"],
    [["index.js", "index.mts"], "index.js and index.mts are each the folder's index - keep one."],
  ])("will refuse in dev and a build a folder with %s", async (names, problem) => {
    const { dev, built } = await answers("", "a", Object.fromEntries(names.map(name => [`api/${name}`, `export { default } from "../lib/guard";`])));

    expect(dev).toMatchObject({ status: 500, body: { stack: expect.stringContaining(problem) } });
    await expect(built()).rejects.toThrow(problem);
  });

  it.each([
    `// exports nothing = no gate\nconsole.debug("module.exports", { exports: 1 }.exports);`,
    `import * as module from "../lib/guard"; import { guard as exports } from "../lib/guard"; console.debug(module.exports, exports);`,
    `import { guard } from "../lib/guard"; const load = (module: any) => module.guard ?? module["guard"]; console.debug(load({ guard }));`,
    `import { guard } from "../lib/guard"; console.debug(typeof module, (exports: string[]) => exports[0], ([, module]: any, { a: exports = 1, ...rest }: any, ...others: any[]) => [module, exports, rest, others]);`,
    `import { guard } from "../lib/guard"; try { const { exports } = { exports: 1 }; console.debug(exports); } catch (module) { console.debug(module); } for (const module of []) console.debug(module);`,
    `import { guard } from "../lib/guard"; class module { constructor(private exports = 1) { console.debug(exports); } } function exports() {} console.debug(module, exports, guard);`,
    `import { guard } from "../lib/guard"; export { guard as exports }; export * as module from "../lib/guard";`,
    `export { guard as exports } from "../lib/guard";`,
    `class A { own = this; static { console.debug(this); } get() { return this.own; } } console.debug(new A());`,
    `import { guard } from "../lib/guard"; switch (String(guard)) { case "": const module = 1; default: console.debug(module); }`,
  ])("will leave an index that exports nothing: %s", async index => {
    const { dev, built } = await answers(index);

    expect([dev.status, await built()]).toEqual([200, 200]);
  });

  it("will not wait in dev for an index dated ahead", async () => {
    const root = project({ "lib/guard.ts": LIB, "api/index.ts": `export { default } from "../lib/guard";` });
    const { server, post } = await listen(root);
    const ahead = new Date(Date.now() + 3_600_000);

    utimesSync(join(root, "api/index.ts"), ahead, ahead);
    await server.transformRequest("/api/todos.ts");
    await post("/todos", "list");

    const waits = vi.spyOn(globalThis, "setTimeout");

    await post("/todos", "list");

    const waited = waits.mock.calls.filter(([, ms]) => ms === 100);

    waits.mockRestore();
    expect(waited).toEqual([]);
  });

  it("will wait in dev for an index still being saved", async () => {
    const gate = `export { default } from "../lib/guard";`;
    const root = project({ "lib/guard.ts": LIB, "api/index.ts": gate });
    const { server, post } = await listen(root);

    await server.transformRequest("/api/todos.ts");
    expect(await post("/todos", "list")).toMatchObject({ status: 401 });

    const save = (source: string) => {
      writeFileSync(join(root, "api/index.ts"), source);
      server.watcher.emit("change", join(root, "api/index.ts"));
    };

    const index = join(root, "api/index.ts");

    save("export async function first() {}");
    const rewritten = saveOnWait(100, index, () => save(gate));
    expect(await post("/todos", "list")).toMatchObject({ status: 401 });
    expect(rewritten).toHaveBeenCalled();

    rmSync(index);
    const restored = saveOnWait(100, index, () => save(gate));
    expect(await post("/todos", "list")).toMatchObject({ status: 401 });
    expect(restored).toHaveBeenCalled();

    rmSync(join(root, "api/index.ts"));
    expect(await post("/todos", "list")).toMatchObject({ status: 200 });
  });

  it("will leave an export * of a file with no default, or of another folder's index", async () => {
    const root = project({ "lib/plain.ts": `export const plain = 1;`, "api/index.ts": `export * from "../lib/plain"; export * from "./admin"; export * from "pathe"; export * from "../lib/nowhere"; export * from "../api/admin";` });
    const { server, post } = await listen(root);

    await server.transformRequest("/api/todos.ts");
    expect(await post("/todos", "list")).toMatchObject({ status: 200 });
  });
});

it.each([false, true])("will answer a request from one set of modules, where a reload clears them part way (installed: %s)", async installed => {
  const root = project({
    ...FUNCTION_GATE,
    "src/main.ts": `import { whoami } from "../api/whoami"; console.log(whoami);`,
  });
  if (installed) await install(root);

  const { server, post } = await listen(root, installed ? { resolve: {} } : {});
  const { runner } = server.environments.rpc as RunnableDevEnvironment;
  const load = runner.import.bind(runner);
  let cleared = 0;

  await server.transformRequest("/api/whoami.ts");

  for (const part of ["runtime", "whoami", "api/index"]) {
    let armed = true;

    vi.spyOn(runner, "import").mockImplementation(async id => {
      const found = await load(id);

      if (armed && id.includes(part)) {
        armed = false;
        cleared++;
        runner.clearCache();
      }

      return found;
    });

    expect(await post("/whoami", "whoami", [], "ada")).toEqual({ status: 200, body: "ada" });
    armed = true;
    expect(await post("/whoami", "whoami")).toMatchObject({ status: 401 });
  }

  expect(cleared).toBe(6);
});

describe("two copies of mvc", () => {
  const COPIES = Symbol.for("@expressive/mvc");
  const LOOSE = ["unhandledRejection", "uncaughtException"];
  const listed = Reflect.get(globalThis, COPIES);
  let logged: MockInstance<typeof console.error>;
  let others: ((...args: any[]) => void)[][];

  const SIGNED = `
    import { Model } from "@expressive/mvc";
    import { Current, Unauthorized } from "@expressive/rpc";
    export class Session extends Model {
      protected async new() {
        const token = Current.get().request.headers.get("authorization");
        await Promise.resolve();
        if (!token) throw new Unauthorized("Sign in.");
      }
    }
  `;
  const SECRET = { "lib/session.ts": SIGNED, "api/secret.ts": `export async function secret() { return "SECRET"; }`, "src/main.ts": `import { secret } from "../api/secret"; console.log(secret);` };

  const GATES = {
    "a class": `import { Session } from "../lib/session"; export default class Api extends Session {}`,
    "a function starting one with an async new()": `import { Session } from "../lib/session"; export default () => { Session.new(); };`,
    "a function starting one after an await": `import { Session } from "../lib/session"; export default async () => { await 0; Session.new().get(() => {}); };`,
    "a function passing with next()": `import { Current } from "@expressive/rpc"; import { Session } from "../lib/session"; export default async () => { Session.new(); await Current.get().next(); };`,
  };

  beforeEach(() => {
    Reflect.set(globalThis, COPIES, []);
    logged = vi.spyOn(console, "error").mockImplementation(() => {});
    // The other copy's failure reaches nobody, and would end this run.
    others = LOOSE.map(event => process.listeners(event as "exit"));
    LOOSE.forEach(event => process.removeAllListeners(event).on(event, () => {}));
  });

  afterEach(() => {
    Reflect.set(globalThis, COPIES, listed);
    logged.mockRestore();
    LOOSE.forEach((event, i) => {
      process.removeAllListeners(event);
      others[i].forEach(listener => process.on(event, listener));
    });
  });

  async function twice(files: Record<string, string>) {
    const root = project({ ...SECRET, ...files });
    const at = join(root, "node_modules/@expressive");

    await install(root);
    cpSync(join(at, "mvc"), join(at, "rpc/node_modules/@expressive/mvc"), { recursive: true });

    return root;
  }

  it.each(Object.entries(GATES))("will refuse a call in dev where its gate is %s from the other copy", async (_, gate) => {
    const { server, post } = await listen(await twice({ "api/index.ts": gate }), { resolve: {} });

    await server.transformRequest("/api/secret.ts");

    for (const token of [undefined, "a"])
      expect(await post("/secret", "secret", [], token)).toMatchObject({ status: 500, body: { detail: expect.stringContaining("npm ls @expressive/mvc") } });
  });

  it.each(Object.entries(GATES))("will refuse a call in a build where its gate is %s from the other copy", async (_, gate) => {
    const root = await twice({ "api/index.ts": gate });

    await (await createBuilder({ root, configFile: false, logLevel: "silent", plugins: [rpc()] }, null)).buildApp();

    const { default: server } = await import(pathToFileURL(join(root, "dist/server/index.js")).href);
    const reply: Response = await server.fetch(new Request("http://localhost/secret/secret", { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }));

    expect(reply.status).toBe(500);
    expect(await reply.text()).not.toContain("SECRET");
    expect(String(logged.mock.calls[0][0])).toContain("npm ls @expressive/mvc");
  });

  it("will refuse where this copy's Model holds one of the other, which nothing starts", async () => {
    const root = await twice({
      "api/index.ts": `import { Gate } from "@expressive/gate"; import { Session } from "../lib/session"; export default class Api extends Gate { session = new Session(); }`,
    });
    const at = join(root, "node_modules/@expressive/rpc/node_modules/@expressive/gate");

    mkdirSync(at);
    writeFileSync(join(at, "package.json"), `{ "name": "@expressive/gate", "type": "module", "exports": "./index.js" }`);
    writeFileSync(join(at, "index.js"), `import { Model } from "@expressive/mvc"; export class Gate extends Model {}`);
    symlinkSync(at, join(root, "node_modules/@expressive/gate"));

    const { server, post } = await listen(root, { resolve: {} });

    await server.transformRequest("/api/secret.ts");
    expect(await post("/secret", "secret")).toMatchObject({ status: 500 });
  });

  it("will answer a call with no gate", async () => {
    const root = await twice({ "api/secret.ts": `import { Session } from "../lib/session"; export async function secret() { return !!new Session(); }` });
    rmSync(join(root, "api/index.ts"));
    const { server, post } = await listen(root, { resolve: {} });

    await server.transformRequest("/api/secret.ts");
    expect(await post("/secret", "secret")).toEqual({ status: 200, body: true });
  });

  it("will not count the copy a reload replaced", async () => {
    const { server, post } = await listen(project({ ...SECRET, "api/index.ts": GATES["a function starting one with an async new()"] }));

    Reflect.deleteProperty(globalThis, COPIES);
    await server.transformRequest("/api/secret.ts");
    expect(await post("/secret", "secret", [], "a")).toEqual({ status: 200, body: "SECRET" });

    (server.environments.rpc as RunnableDevEnvironment).runner.clearCache();

    expect(await post("/secret", "secret", [], "a")).toEqual({ status: 200, body: "SECRET" });
    expect(await post("/secret", "secret")).toMatchObject({ status: 401 });
  });
});
