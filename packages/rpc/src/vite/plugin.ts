import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve as resolvePath, sep } from "node:path";
import type { Plugin, RunnableDevEnvironment, ViteDevServer } from "vite";

import { toNode } from "../http/node";
import { kebab } from "../kebab";
import { guardScript } from "./guard";
import { Calls, SCRIPT, addressOf, groupLines, localsOf, locate, notGate, type Located } from "./manifest";
import { scanModule, type Sources } from "./scan";
import { leaves, scanSurface } from "./surface";

export interface Options {
  dir?: string;
  /**
   * Which modules under `dir` are server modules, by their path from it. Defaults to every script.
   *
   * Say, `/(^|\/)index\.ts$/` for indexes only. The rest stay plain modules: the client stubs one only where a server module's groups or re-exports reach it, and
   * serves only those calls. A folder's gate is the default of its index only when the index is a server module.
   */
  test?: RegExp | ((path: string) => boolean);
  /**
   * The app's own server module, Worker-shaped: `export default { fetch(request, env, ctx) }`.
   * It gets the calls from `@expressive/rpc/calls`, runs on the dev server and is bundled as
   * `dist/server/index.js`. Without one, the server answers calls and hands the rest to `env.ASSETS`.
   */
  entry?: string;
  /**
   * Path the calls are served under, such as `/api`. Stubs send to it and the server answers
   * calls only beneath it - an entry passes the full request to `handle` without stripping it.
   */
  base?: string;
  /** Bindings the entry's `fetch` gets as `env` in dev - say, wrangler's `getPlatformProxy().env`. */
  env?: () => object | Promise<object>;
}

interface Entry {
  fetch?: (request: Request, env: object, ctx: object) => Response | undefined | Promise<Response | undefined>;
}

type Resolve = (spec: string, importer: string) => Promise<string | undefined>;

interface Runtime {
  bind: typeof import("../context").bind;
  handler: (tree: import("../route").Tree, options: import("../http/call").HandlerOptions & { dev: boolean; signatures: Record<string, import("../call").Signature> }) => (request: Request) => Promise<Response | undefined>;
  route: typeof import("../route").route;
  scoped: typeof import("../http/call").scoped;
  serverFor: typeof import("../remote").serverFor;
  verify: typeof import("../call").verify;
}

const ENV = "rpc";
const ENTRY = "\0@expressive/rpc/server";
const RUNTIME = "\0@expressive/rpc/runtime";
// `@expressive/rpc/calls` holds this key: its dev server's handler, or - built - the module the calls replace.
const CALLS = "@expressive/rpc/calls#dev";
const SHARED = ["@expressive/mvc", "@expressive/rpc"];
const NEXT = "x-expressive-next";
const INDEX = /^index\.[cm]?[jt]sx?$/i;
const REACHED = "rpc";

/** Take the `Model` a reload replaced off the list of mvc copies, where it would refuse a gate. Returns rpc's own as now loaded. */
function renewed(last: unknown): unknown {
  const { [Symbol.for("@expressive/rpc.model")]: own, [Symbol.for("@expressive/mvc")]: copies = [] } = globalThis as { [key: symbol]: unknown };
  const at = (copies as unknown[]).indexOf(last);

  if (at >= 0 && last !== own) (copies as unknown[]).splice(at, 1);

  return own;
}

/** Waits until `files` have gone unwritten for 100ms - one still being saved may be gone, or not have its gate yet. */
async function unwritten(files: string[]) {
  let last;

  while (true) {
    const found = files.map(file => statSync(file, { throwIfNoEntry: false }));
    const now = found.map(stat => `${stat?.mtimeMs} ${stat?.size}`).join();

    if (now === last || !found.some(stat => !stat || Math.abs(Date.now() - stat.mtimeMs) < 100)) return;

    last = now;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

export function rpc({ dir = "api", test, entry, env, base: path = "" }: Options = {}): Plugin {
  const base = path.split("/").filter(Boolean).map(part => "/" + part).join("");
  let root = "";
  let folder = "";
  let main: string | undefined;
  let manifest = new Calls();
  const reach = new Map<string, Map<string, Set<string>>>();
  const surveyed = new Map<string, number>();
  const watched = new Map<string, Set<string>>();
  let dev: ViteDevServer | undefined;

  const located = (file: string) => locate(folder, file);
  const owned = (file: string) => !!located(file);
  const sources = (resolve: Resolve, watch?: (file: string) => void): Sources => ({
    resolve: async (spec, importer) => (await resolve(spec, importer))?.replace(/\?.*/s, ""),
    read: file => readFileSync(file, "utf8"),
    watch,
  });
  const indexesAt = (pattern: string[]) => readdirSync(join(folder, ...pattern)).filter(name => INDEX.test(name));

  function selected(file: string): boolean {
    if (!located(file)) return false;

    const path = relative(folder, file).split(sep).join("/");

    return typeof test == "function" ? test(path) : test ? path.search(test) >= 0 : true;
  }

  const reached = (id: string) => new URLSearchParams(id.split("?")[1]).has(REACHED);

  function allowed(file: string): Set<string> {
    return new Set([...reach.values()].flatMap(leaves => [...(leaves.get(file) ?? [])]));
  }

  function fail(file: string, problems: string[]) {
    if (problems.length) throw new Error(`${relative(root, file)}: ${problems.join(" ")}`);
  }

  async function scanned(at: Located, resolve: Resolve, only: ReadonlySet<string>, watch?: (file: string) => void) {
    const { calls, signatures, errors, remotes: found, gate, problems } = await scanModule(at.file, readFileSync(at.file, "utf8"), sources(resolve, watch), owned, only);

    fail(at.file, problems);

    return { calls, signatures, errors, gate, remotes: found.map(remote => ({ ...remote, address: `${base}/${[...addressOf(at), kebab(remote.name)].join("/")}` })) };
  }

  async function surfaced(at: Located, resolve: Resolve, watch: (file: string) => void) {
    const { tree, own, problems } = await scanSurface(at.file, readFileSync(at.file, "utf8"), sources(resolve), owned);

    fail(at.file, problems);

    return { tree, exposed: { ...at, ...(await scanned(at, resolve, new Set([...own, "default"]), watch)) } };
  }

  async function gateAt(pattern: string[], resolve: Resolve): Promise<Located | undefined> {
    const names = indexesAt(pattern);
    const name = names.find(name => selected(join(folder, ...pattern, name)));

    if (!name) return;
    if (names.length > 1) throw new Error(`${names.map(name => [...pattern, name].join("/")).join(" and ")} are each the folder's index - keep one.`);
    if (!/^index\.(m?[jt]s|[jt]sx)$/.test(name)) throw new Error(`${[...pattern, name].join("/")} reads as the folder's index, but isn't one - name it index.ts or index.js, an ES module.`);

    const at = located(join(folder, ...pattern, name))!;

    if ((await scanned(at, resolve, new Set(["default"]))).gate) return at;
  }

  async function survey(resolve: Resolve) {
    const files = (readdirSync(folder, { recursive: true }) as string[])
      .filter(path => SCRIPT.test(path) && !path.split(sep).includes("node_modules"))
      .map(path => join(folder, path))
      .filter(selected);

    for (const file of reach.keys()) if (!files.includes(file)) reach.delete(file);

    for (const file of files) {
      const { mtimeMs } = statSync(file);

      if (surveyed.get(file) === mtimeMs) continue;

      reach.set(file, leaves((await scanSurface(file, readFileSync(file, "utf8"), sources(resolve), owned)).tree));
      surveyed.set(file, mtimeMs);
    }
  }

  function refresh(files: Iterable<string>) {
    const graph = dev?.environments.client.moduleGraph;

    for (const file of files) {
      const stub = graph?.getModuleById(`${file}?${REACHED}`);

      if (stub) graph!.invalidateModule(stub, new Set(), Date.now(), true);
    }
  }

  async function gates(resolve: Resolve): Promise<Located[]> {
    const patterns = new Map<string, string[]>();

    for (const { pattern } of manifest.modules.values())
      for (let i = 0; i <= pattern.length; i++) patterns.set(pattern.slice(0, i).join("/"), pattern.slice(0, i));

    const found = await Promise.all([...patterns.values()].map(pattern => gateAt(pattern, resolve)));

    return found.filter(gate => gate !== undefined);
  }

  return {
    name: "expressive-rpc",
    enforce: "pre",
    sharedDuringBuild: true,

    config(user, { command }) {
      // Built, the server bundles every dependency - what a Worker needs - unless the app set the environment's own
      // externals, as a Node server does to keep node_modules (pg, firebase-admin) installed beside it.
      const { noExternal, external } = user.environments?.[ENV]?.resolve ?? {};
      const chosen = (noExternal ?? external) !== undefined;

      return {
        builder: command === "build" ? {} : undefined,
        build: user.build?.outDir ? undefined : { outDir: "dist/client" },
        optimizeDeps: { include: ["@expressive/rpc"] },
        environments: {
          [ENV]: {
            consumer: "server",
            resolve: command !== "build" ? { external: SHARED } : chosen ? {} : { noExternal: true },
            build: { outDir: "dist/server" },
          },
        },
      };
    },

    configEnvironment(name, config) {
      if (name !== ENV) return;

      config.build!.rolldownOptions = { input: { index: ENTRY }, external: [/^cloudflare:/], output: { codeSplitting: false, keepNames: true } };
    },

    configResolved(config) {
      const { build } = config.environments[ENV];

      if (config.build.rolldownOptions === build.rolldownOptions) config.build.minify = build.minify &&= "oxc";
      // Under a shared config, Vite runs the client's terser over every environment it minifies.
      else build.minify = config.build.minify !== "terser" && build.minify && "oxc";

      root = config.root;
      folder = join(realpathSync(root), dir);
      main = entry && resolvePath(root, entry);
    },

    buildStart() {
      if (this.environment.name !== "client" || this.environment.mode !== "build") return;

      manifest = new Calls();
      reach.clear();
      surveyed.clear();
      watched.clear();
    },

    async buildApp(builder) {
      await builder.build(builder.environments.client);
      await builder.build(builder.environments[ENV]);
    },

    async resolveId(id, importer, options) {
      if (id === ENTRY || id === RUNTIME) return id;

      // The built calls replace this module, so it is bundled even when the rest of the package stays installed.
      if (id === "@expressive/rpc/calls" && this.environment.name === ENV && this.environment.mode === "build") {
        const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });

        if (!resolved?.external) return resolved;

        return { id: createRequire(join(root, "package.json")).resolve(id), external: false };
      }

      if (!/^[./]/.test(id)) return;

      const scan = "scan" in options && options.scan;
      const stub = !scan && importer && this.environment.config.consumer === "client" && (selected(importer.split("?")[0]) || reached(importer));

      if (!scan && !stub) return;

      const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });

      if (!resolved) return resolved;
      if (scan) return selected(resolved.id) ? { id: `\0${resolved.id}`, external: true } : resolved;

      return located(resolved.id) && !selected(resolved.id) ? { ...resolved, id: `${resolved.id}?${REACHED}` } : resolved;
    },

    async load(id) {
      const resolve: Resolve = async (spec, importer) => (await this.resolve(spec, importer, { skipSelf: true }))?.id;
      const deciding = new Set<string>();
      const watch = (file: string) => void watched.set(id, deciding.add(file));

      watched.delete(id);

      if (id === ENTRY && main) {
        const from = JSON.stringify(main);
        return `import app from ${from};\nimport { scoped } from "@expressive/rpc/http";\nimport { bind } from "@expressive/rpc/protocol";\n\nexport * from ${from};\nconst scope = scoped(app);\nconst run = scope?.fetch;\nexport default run ? Object.assign(scope, { fetch(request, env, ...rest) { if (env) bind(request, env, rest[0]); return run.call(scope, request, env, ...rest); } }) : scope;\n`;
      }
      if (id === ENTRY) return `import { handle } from "@expressive/rpc/calls";\nimport { bind } from "@expressive/rpc/protocol";\n\nexport default { async fetch(request, env, ctx) { if (env) bind(request, env, ctx); return (await handle(request)) ?? env?.ASSETS?.fetch(request) ?? new Response("Not found.", { status: 404 }); } };\n`;
      if (id === RUNTIME) return `export { handler, route, scoped } from "@expressive/rpc/http";\nexport { bind, install, serverFor, verify } from "@expressive/rpc/protocol";\n`;
      if (this.environment.config.consumer !== "client") return;

      const file = id.split("?")[0];
      const at = located(file);

      if (!at) return;

      if (selected(file)) {
        const { tree, exposed } = await surfaced(at, resolve, watch);
        const before = reach.get(file)?.keys() ?? [];
        const after = leaves(tree);

        reach.set(file, after);
        surveyed.set(file, statSync(file).mtimeMs);
        refresh(new Set([...before, ...after.keys()]));

        for (const other of manifest.modules.values()) {
          const names = allowed(other.file);

          if (selected(other.file)) continue;

          other.calls = other.calls.filter(name => names.has(name));
          other.remotes = other.remotes?.filter(({ name }) => names.has(name));
        }

        manifest.modules.set(file, exposed);

        return manifest.stub(exposed, located, { at: base + "/" + addressOf(exposed).join("/"), lines: tree.size ? groupLines(file, tree, localsOf(exposed)) : [] });
      }

      if (!reached(id)) return;

      await survey(resolve);

      for (const [from, leaves] of reach) if (leaves.has(file)) this.addWatchFile(from);

      const exposed = { ...at, ...(await scanned(at, resolve, allowed(file), watch)) };

      manifest.modules.set(file, exposed);

      return manifest.stub(exposed, located, { at: base + "/" + addressOf(exposed).join("/") });
    },

    async transform(code, id) {
      const file = id.split("?")[0];

      if (this.environment.name === ENV && this.environment.mode === "build" && code.includes(CALLS)) {
        const resolve: Resolve = async (spec, importer) => (await this.resolve(spec, importer, { skipSelf: true }))?.id;
        return { code: manifest.source(await gates(resolve), base), map: null };
      }

      for (const decides of watched.get(id) ?? []) this.addWatchFile(decides);

      const problem = this.environment.config.consumer === "client" && (await guardScript(code, file));

      if (problem) this.error(`${relative(root, file)} ${problem}`);
    },

    configureServer(server) {
      dev = server;
      const environment = server.environments[ENV] as RunnableDevEnvironment;
      const { runner } = environment;
      const resolve: Resolve = async (spec, importer) => (await environment.pluginContainer.resolveId(spec, importer))?.id;
      let installed: unknown;
      let own: unknown;

      const runtime = async (): Promise<Runtime> => {
        const { bind, handler, install, route, scoped, serverFor, verify } = await runner.import(RUNTIME);

        if (installed !== install) {
          installed = install;
          install();
          own = renewed(own);
        }

        return { bind, handler, route, scoped, serverFor, verify };
      };

      /** Each folder's gate as last found - for a save that moves or deletes it first. */
      const gated = new Map<string, string[]>();

      const loader = async (pattern: string[]) => {
        try {
          const key = pattern.join("/");

          await unwritten([...new Set([...(gated.get(key) ?? []), ...indexesAt(pattern).map(name => join(folder, ...pattern, name))])]);

          const gate = await gateAt(pattern, resolve);

          gated.set(key, gate ? [gate.file] : []);
          return gate && (async () => {
            const { default: found } = await runner.import(gate.file);

            return typeof found == "function" ? found : () => { throw new TypeError(notGate(relative(root, gate.file))); };
          });
        } catch (error) {
          return async () => () => { throw error; };
        }
      };

      const load = async () => {
        const { bind, handler, route, serverFor, verify } = await runtime();
        const gates = new Map<string, () => Promise<unknown>>();
        const seen = new Set<string>();

        for (const { pattern } of manifest.modules.values())
          for (let i = 0; i <= pattern.length; i++) {
            const key = pattern.slice(0, i).join("/");

            if (seen.has(key)) continue;

            seen.add(key);

            const gate = await loader(pattern.slice(0, i));

            if (gate) gates.set(key, gate);
          }

        const { tree, errors, signatures } = await manifest.build(serverFor, gates, file => runner.import(file), route, (file, exports) => verify(relative(root, file), exports));

        return { bind, answer: handler(tree, { dev: true, base, errors, signatures }) };
      };

      const handle = async (request: Request, env?: object) => {
        let loaded;
        let from;

        // A reload part way would leave gates and calls on modules apart from the runtime's.
        do {
          from = await runner.import(RUNTIME);
          loaded = await load();
        } while (from !== (await runner.import(RUNTIME)));

        if (env) loaded.bind(request, env);

        return loaded.answer(request);
      };

      Object.assign(globalThis, { [Symbol.for(CALLS)]: handle });
      server.httpServer?.once("close", () => {
        if (Reflect.get(globalThis, Symbol.for(CALLS)) === handle) Reflect.deleteProperty(globalThis, Symbol.for(CALLS));
      });

      let bindings: Promise<object> | undefined;
      const bound = () => (bindings ??= Promise.resolve(env?.() ?? {}));

      if (!main)
        return void server.middlewares.use(toNode(async request => {
          return handle(request, await bound());
        }));

      const file = main;
      const ctx = {
        waitUntil: (promise: unknown) => void Promise.resolve(promise).catch((error: unknown) => server.config.logger.error(`${relative(root, file)} waitUntil: ${error}`)),
        passThroughOnException() {},
      };
      server.middlewares.use(toNode(async request => {
        const { default: app }: { default?: Entry } = await runner.import(file);

        if (typeof app?.fetch != "function") throw new Error(`${relative(root, file)} must default-export { fetch(request, env, ctx) }.`);

        // ASSETS hands the request back to Vite - marked, since the scope may rebuild the response to add cookies
        const ASSETS = { fetch: async () => new Response(null, { status: 404, headers: { [NEXT]: "1" } }) };
        const env = { ...(await bound()), ASSETS };
        const { bind: bindEnv, scoped } = await runtime();

        bindEnv(request, env, ctx);

        const response = await scoped(app).fetch!(request, env, ctx);

        return response?.headers.has(NEXT) ? undefined : response;
      }));
    },
  };
}
