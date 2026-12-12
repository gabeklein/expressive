import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createServerModuleRunner, normalizePath, runnerImport, type Plugin, type Rollup, type UserConfig, type ViteDevServer } from "vite";
import type { ModuleRunner } from "vite/module-runner";

import type { Settings } from "../settings";
import { owns, type Api, type ApiRoute } from "../server/api";
import { check } from "../server/check";
import { compose, routed, type Pages } from "../server/compose";
import { layered, staticFile } from "../server/local";
import { env as envFiles } from "@expressive/env";
import { GENERATED, SHELL, bootstrap, ensureBootstrap, importRel, prerenderEntry, PRERENDER_CALL, PRERENDER_ENTRY, resolveProject, appModule, fetchModule, localModule, nodeModule, serverEntry, type Project } from "./project";
import { Exposure } from "./remote";
import { CALL, generateRoutes, pagePatterns, staticPaths, type ExportScanner, type Scan } from "./routes";
import { apiParams, declared, PARAMS, paramsModule, rebound } from "./params";
import { send, toRequest } from "@expressive/rpc/protocol";
import { guardScript, isClass, moduleOf, type Module, type Sources } from "@expressive/rpc/vite";
import { install } from "../server/install";
import { routeScanner, scanExports } from "./scan";
import { apiErrors, servedBy, reservedApi, scanApi, scanCalls, verifyApi, type ApiFile, type RouteScan } from "./api";

const MAIN = "main.tsx";
const ROUTES = "routes.tsx";
const SERVER = "server.ts";
const APP = "app.ts";
const FETCH_MODULE = "fetch.ts";
const NODE = "node.ts";
const LOCAL = "local.ts";
const BUILT = ["@expressive/dev/fetch", "@expressive/dev/node"];
const UNBUILT = " is the built server app";

export const RUNTIME = ["./server/local.js", "../server/local.js", "../server/local.ts"];

export function runtime(from = import.meta.url): string {
  const found = RUNTIME.map(path => fileURLToPath(new URL(path, from))).find(file => existsSync(file));

  if (!found) throw new Error(`@expressive/dev is missing its node runtime, server/local.js, beside ${fileURLToPath(from)} - reinstall the package.`);

  return found;
}
const PRERENDER = "prerender.tsx";
const SETTINGS = "settings.ts";
const INDEX = "settings-index.ts";

/** The plugin's API - `config()` loads the app's settings: `index.dev.ts`'s when it exists, else `index.ts`'s. */
export interface Host {
  config(): Promise<Settings>;
}

const DEPS = [
  "@expressive/mvc",
  "@expressive/mvc/hot",
  "@expressive/dev",
  "@expressive/dev/jsx-runtime",
  "@expressive/dev/jsx-dev-runtime",
  ...[
    "@expressive/jsx",
    "@expressive/jsx/jsx-runtime",
    "@expressive/jsx/jsx-dev-runtime",
    "@expressive/dom",
    "@expressive/dom/jsx-runtime",
    "@expressive/dom/jsx-dev-runtime",
    "@expressive/router",
    "@expressive/rpc",
  ].map(dep => `@expressive/dev > ${dep}`),
];

const HOSTED = ["@expressive/inspect/vite/client", "@expressive/inspect/install", "@expressive/inspect"];

const builds = new Map<string, Exposure>();

const BOOT = "index.js";

const boot = (app: string, dotenv: boolean) =>
  [`process.env.NODE_ENV ||= "production";`, dotenv && `(await import("@expressive/dev/server")).registerEnv();`, `export default (await import(${JSON.stringify(`./${app}`)})).default;`]
    .filter(Boolean)
    .join("\n") + "\n";

const SHARED = ["@expressive/mvc", "@expressive/jsx", "@expressive/dom", "@expressive/router", "@expressive/inspect", "@expressive/rpc", "@expressive/env", "@expressive/dev"];

/**
 * The app host as a Vite plugin, for a hand-written Vite config.
 *
 * Serves the virtual shell, entry and route tree under `/.expressive/`, and the `api/` folder beside them.
 * Add `inspect()` from `@expressive/inspect/vite` beside it for the dev relay.
 * The built server's `index.js` copies `.env` files into `process.env` before the app loads.
 */
export function expressive(): Plugin<Host> {
  return host(true);
}

export function host(dotenv: boolean): Plugin<Host> {
  let root = process.cwd();
  let project: Project;
  let generatedDir: string;
  let mainId: string;
  let routesId: string;
  let serverId: string;
  let appId: string;
  let fetchId: string;
  let nodeId: string;
  let localId: string;
  let prerenderId: string;
  let callId: string;
  let settingsId: string;
  let indexId: string;
  let paramsDir: string;
  let htmlId: string;
  let apiDir: string;
  let apiPrefix: string;
  let vite: ViteDevServer | undefined;
  let layout: string | undefined;
  let runner: ModuleRunner | undefined;
  let exposure = new Exposure();
  let build: "client" | "server" | undefined;
  let prerendering = false;
  let settings: Settings | undefined;
  const scans = new Map<string, { source: string; scan: Scan }>();
  let routing: ExportScanner = scanExports;
  const scanRoute: ExportScanner = async (source, path) => {
    const hit = scans.get(path);
    if (hit?.source === source) return hit.scan;

    const scan = await routing(source, path);
    scans.set(path, { source, scan });
    return scan;
  };
  let routes: string | undefined;
  let failing = false;
  const generate = () => generateRoutes(project.appDir!, generatedDir, scanRoute);
  let assetsDir: string;
  let scanned: Promise<string[]> | undefined;
  const patterns = () => (project.appDir ? (scanned ??= pagePatterns(project.appDir, scanRoute).catch(error => ((scanned = undefined), Promise.reject(error)))) : undefined);
  const pages = async (): Promise<Pages> => ({ patterns: await patterns(), assetsDir });
  const pageStatus = async (pathname: string) => {
    const known = await patterns();
    return !known || routed(known, pathname) ? 200 : 404;
  };

  const own = (id: string, importer?: string) =>
    (id === "@expressive/dom" && importer === mainId) ||
    (id === "@expressive/dom/server" && importer === prerenderId) ||
    (id === "@expressive/rpc" && importer === callId);

  const generatedPath = (id: string, importer?: string) => {
    if (id.startsWith(`/${GENERATED}/`)) return join(root, id);
    if (importer?.startsWith(generatedDir) && id.startsWith(".")) return resolve(dirname(importer), id);

    return id;
  };

  const apiFiles = () => {
    if (!existsSync(apiDir)) return;

    const { problems, ...files } = apiScanned();

    if (problems.length) throw new Error(problems.join("\n"));
    return files;
  };

  let apiScan: ReturnType<typeof scanApi> | undefined;

  const apiScanned = () => {
    if (apiScan) return apiScan;

    const scan = scanApi(root, apiDir);

    if (!scan.problems.length) apiScan = scan;
    return scan;
  };

  const apiRoute = (file: string) => (file.startsWith(apiDir + sep) ? apiScanned().routes.find(route => route.file === file) : undefined);

  const served = new Map<string, { at: number; verbs: string[] }>();

  const verbsOf = (file: string) => {
    const at = statSync(file).mtimeMs;
    let known = served.get(file);

    if (known?.at !== at) served.set(file, (known = { at, verbs: servedBy(file, readFileSync(file, "utf8")) }));

    return known.verbs;
  };

  const apiAt = (file: string) => ({ file, pattern: ["api", ...apiRoute(file)!.path], module: "" });

  const entries = () => [join(root, "index.ts"), join(root, "index.dev.ts")].map(file => existsSync(file) && file);

  const api: Host = {
    async config() {
      if (!runner) throw new Error("The dev server is not running.");

      const files = `${entries()}`;

      if (layout !== files) {
        const graph = vite!.environments.ssr.moduleGraph;

        for (const id of [settingsId, indexId]) {
          const mod = graph.getModuleById(id);
          if (mod) graph.invalidateModule(mod);
        }

        if (layout !== undefined) runner.evaluatedModules.clear();
        layout = files;
      }

      const { index, dev } = await runner.import(settingsId);

      if (index) check(index.before ?? {}, index.exports);
      if (dev) return check(dev.default, Object.keys(dev), "index.dev.ts");

      return index?.settings ?? {};
    },
  };

  let imported = false;

  const built = (context: Pick<Rollup.PluginContext, "error">, name: string, importer?: string) => {
    const node = name === BUILT[1];

    if (build === "server") {
      if (node && settings!.target === "fetch") return context.error(`${name} is a Node listener - on the fetch target, import ${BUILT[0]}.`);

      imported = true;
      return node ? nodeId : fetchId;
    }

    if (build) return context.error(`${importer ? relative(root, importer) : "Client code"} imports ${name} - the built server app, for server.ts only.`);

    return context.error(`${name} exists only in \`expressive dev build\`'s server bundle - dev serves the app itself and never runs server.ts.`);
  };

  const readShell = () =>
    project.htmlPath ? ensureBootstrap(readFileSync(project.htmlPath, "utf8")) : SHELL;

  return {
    name: "expressive",
    enforce: "pre",

    api,

    async config(user, env) {
      root = realpathSync(resolve(user.root ?? process.cwd()));
      project = resolveProject(root);
      build = env.command !== "build" ? undefined : env.isSsrBuild ? "server" : "client";
      prerendering = user.build?.rollupOptions?.input === PRERENDER_ENTRY;
      settings = build && (await buildConfig(project, user.resolve));

      const reserved = reservedApi(root);

      if (reserved.length) throw new Error(reserved.join("\n"));

      const entries = project.appDir
        ? ["app/**/*.{ts,tsx,js,jsx}", "!app/**/*.{spec,test}.*", "!app/**/*.d.ts"]
        : [importRel(root, project.appPath!)];

      return {
        root,
        appType: "custom",
        oxc: { jsx: { runtime: "automatic", importSource: "@expressive/dev" } },
        optimizeDeps: { entries, include: DEPS },
        resolve: { alias: hosted() },
        environments: { ssr: { resolve: { external: SHARED } } },
        build: env.isSsrBuild || prerendering ? undefined : { rollupOptions: { input: project.htmlPath ?? join(root, "index.html") } },
        ...(build === "server" && settings?.target === "fetch" && FETCH),
      };
    },

    configResolved(config) {
      root = config.root;
      generatedDir = join(root, GENERATED);
      mainId = join(generatedDir, MAIN);
      routesId = join(generatedDir, ROUTES);
      serverId = join(generatedDir, SERVER);
      appId = join(generatedDir, APP);
      fetchId = join(generatedDir, FETCH_MODULE);
      nodeId = join(generatedDir, NODE);
      localId = join(generatedDir, LOCAL);
      prerenderId = join(generatedDir, PRERENDER);
      callId = join(generatedDir, CALL);
      settingsId = join(generatedDir, SETTINGS);
      routing = routeScanner(config.plugins);
      scanRoute.extensions = routing.extensions;
      indexId = join(generatedDir, INDEX);
      paramsDir = join(root, PARAMS);
      htmlId = join(root, "index.html");
      apiDir = join(root, "api");
      apiPrefix = `${config.base}api`;
      assetsDir = config.build.assetsDir.replace(/\/+$/, "");
    },

    async buildStart() {
      if (build === "client") {
        builds.set(root, (exposure = new Exposure()));

        const declared = (route: ApiFile, { errors }: RouteScan) => errors.length && exposure.api.set(route.file, { ...apiAt(route.file), calls: [], signatures: {}, errors });
        const errors = existsSync(apiDir) ? await apiErrors(root, resolving(this), declared) : [];

        if (errors.length) this.error(errors.join("\n"));
      }

      if (build === "server") {
        const client = builds.get(root);
        if (!client) this.error("The server build needs the client build's remote calls - run the client build first.");
        exposure = client;
        imported = false;

        const named = existsSync(join(root, SERVER)) && settings!.target === "fetch" ? await namedExports(project) : [];

        if (named.length) this.error(`index.ts exports ${named.join(", ")}, which server.ts replaces as the entry - export them from server.ts.`);
      }
    },

    buildEnd(error) {
      if (build === "server" && !error && !imported && existsSync(join(root, SERVER))) this.warn(`server.ts never imports ${BUILT.join(" or ")}, so the server serves none of the app - \`import app from "${BUILT[0]}"\`.`);
    },

    async resolveId(id, importer, options) {
      const generated = generatedPath(id, importer);

      if (BUILT.includes(id)) return built(this, id, importer);

      switch (generated) {
        case mainId:
        case routesId:
        case serverId:
        case appId:
        case fetchId:
        case nodeId:
        case localId:
        case prerenderId:
        case callId:
        case settingsId:
        case indexId:
          return generated;
      }

      if (id === htmlId && !existsSync(htmlId)) return htmlId;
      if (generated.startsWith(paramsDir)) return generated;
      if (own(id, importer)) return this.resolve(id, fileURLToPath(import.meta.url), { skipSelf: true });

      if (options.ssr || !importer || !existsSync(apiDir)) return;

      const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });

      if (resolved?.id.startsWith(apiDir + sep)) {
        const file = resolved.id.split("?")[0];

        if ("scan" in options && options.scan) return { id: `\0${resolved.id}`, external: true };
        if (!apiRoute(file)) this.error(`${relative(root, importer)} imports ${relative(root, file)} - a _ file in api/ is server-only; import a route's calls, or move what both need outside api/.`);
        if (importer.startsWith(apiDir + sep)) return resolved;

        if (verbsOf(file).length &&!typeOnly(importer.split("?")[0], id)) this.error(`${relative(root, importer)} imports ${relative(root, file)} - a module exporting verbs serves HTTP on the server, so the client imports nothing from it; fetch its route, or import calls from a call module.`);

        return resolved;
      }

      return resolved;
    },

    async load(id, options) {
      if (id.startsWith(paramsDir)) {
        const tag = id.slice(paramsDir.length).split(sep).join("/");
        const file = join(root, tag);

        return paramsModule(tag, declared(tag, file, readFileSync(file, "utf8"))?.keys ?? []);
      }

      const file = id.split("?")[0];
      const route = !options?.ssr && apiRoute(file);

      if (route) {
        const { problems, calls, signatures, errors } = await scanCalls(route, readFileSync(file, "utf8"), resolving(this), file => !!apiRoute(file));

        if (problems.length) this.error(`${route.name}: ${problems.join(" ")}`);

        const exposed = { ...apiAt(file), calls, signatures, errors };
        exposure.api.set(file, exposed);

        return exposure.stub(exposed, apiAt, { from: `/${GENERATED}/${CALL}`, at: [apiPrefix, ...route.path].join("/") });
      }

      switch (id) {
        case callId:
          if (prerendering) return PRERENDER_CALL;

          return `export { call, define } from "@expressive/rpc";\n`;
        case mainId:
          return project.appDir ? bootstrap(`./${ROUTES}`, true) : bootstrap(importRel(generatedDir, project.appPath!));
        case routesId:
          failing = true;
          routes = await generate();
          failing = false;
          return routes;
        case serverId:
          return serverEntry(project, generatedDir, settings?.target === "fetch" ? await namedExports(project) : [], settings?.target);
        case appId: {
          const api = { prefix: apiPrefix, routes: apiFiles()?.routes.map(route => ({ ...route, ...exposure.idsOf(route.file) })) };

          return appModule(project, generatedDir, api, await pages());
        }
        case fetchId:
          return fetchModule(settings?.target);
        case nodeId:
          return nodeModule(runtime());
        case localId:
          return localModule(runtime(), await pages());
        case prerenderId: {
          if (!project.appDir) return prerenderEntry(importRel(generatedDir, project.appPath!), []);

          const { paths, sources } = await staticPaths(project.appDir, scanRoute);
          return prerenderEntry(`./${ROUTES}`, sources.map(file => importRel(generatedDir, file)), true, paths);
        }
        case settingsId: {
          const [index, dev] = entries();

          return [index && `export * as index from "./${INDEX}";`, dev && `export * as dev from ${JSON.stringify(importRel(generatedDir, dev))};`].filter(Boolean).join("\n") + "\n";
        }
        case indexId:
          return [
            `import * as module from ${JSON.stringify(importRel(generatedDir, join(root, "index.ts")))};`,
            "export const exports = Object.keys(module);",
            "export const settings = module.default;",
            `export const before = settings && typeof settings == "object" ? { ...settings } : settings;`,
            "",
          ].join("\n");
        case htmlId:
          return project.htmlPath ? undefined : SHELL;
      }
    },

    async transform(code, id, options) {
      const stub = BUILT.find(name => code.includes(name + UNBUILT));

      if (stub) return { code: `export { default } from ${JSON.stringify(built(this, stub))};\n`, map: null };

      const path = id.split("?")[0];
      const problem = !options?.ssr && (await guardScript(code, path));

      if (problem) this.error(`${relative(root, path)} ${problem}`);

      const app = project.appDir && path.startsWith(project.appDir + sep) && SCRIPT.test(path) && project.appDir;
      const verbs = options?.ssr && apiRoute(path);

      if (!app && !verbs) return;

      const name = relative(root, path).split(sep).join("/");
      const own = declared(name, path, code);
      const edits = app ? rebound(path, code, root, app) : [];
      const names = verbs ? verbs.params?.names : [];

      if (own && names) edits.push([own.start, own.end, verbs ? apiParams(own.keys, names) : `import { Params } from ${JSON.stringify(PARAMS + name)}; export { Params };`]);
      if (!edits.length) return;

      return { code: edits.sort((a, b) => b[0] - a[0]).reduce((out, [start, end, text]) => out.slice(0, start) + text + out.slice(end), code), map: null };
    },

    generateBundle(_options, bundle) {
      if (build === "client" && !prerendering) {
        const rendered = new Map<string, string[]>();

        for (const chunk of Object.values(bundle))
          for (const [id, module] of Object.entries((chunk as Rollup.OutputChunk).modules ?? {})) {
            const file = id.split("?")[0];
            rendered.set(file, [...(rendered.get(file) ?? []), ...module.renderedExports]);
          }

        for (const [file, exposed] of exposure.api) exposed.calls = exposed.calls.filter(name => rendered.get(file)?.includes(name));
      }

      const entry = build === "server" && Object.values(bundle).find(chunk => (chunk as Rollup.OutputChunk).isEntry);

      if (!entry || entry.fileName === BOOT) return;

      this.emitFile({ type: "prebuilt-chunk", fileName: BOOT, code: boot(entry.fileName, dotenv) });
    },

    hotUpdate({ file, modules }) {
      const bound = this.environment.moduleGraph.getModuleById(join(paramsDir, relative(root, file)));

      if (bound) return [...modules, bound];
    },

    transformIndexHtml: {
      order: "pre",
      handler: html => ensureBootstrap(html),
    },

    configureServer(server) {
      vite = server;
      const host = (runner = createServerModuleRunner(server.environments.ssr));
      install();
      watchRoutes(server, project, routesId, async () => routes !== undefined && routes !== await generate(), () => (scanned = undefined), () => failing);

      let table: Promise<ApiRoute[]> | undefined;

      const sources = sourcesOf(async (spec, importer) => (await server.environments.ssr.pluginContainer.resolveId(spec, importer))?.id.split("?")[0]);

      const scan = async (route: ApiFile, into: Exposure) => {
        try {
          const { problems, calls, signatures, errors } = await scanCalls(route, readFileSync(route.file, "utf8"), sources, file => !!apiRoute(file));

          if (!problems.length) into.api.set(route.file, { ...apiAt(route.file), calls, signatures, errors });
        } catch (error) {
          server.config.logger.error(`${route.name}: ${error}`);
        }
      };

      const tableOf = async (routes: ApiFile[]): Promise<ApiRoute[]> => {
        const scanned = new Exposure();

        await Promise.all(routes.map(route => scan(route, scanned)));

        return routes.map(({ file, ...route }) => ({
          ...route,
          calls: scanned.idsOf(file).calls,
          get classes() {
            const { exports } = moduleOf(file, readFileSync(file, "utf8"));
            const names = [...exports].filter(([name, value]) => name !== "default" && isClass(value)).map(([name]) => name);

            return Object.fromEntries(names.map(name => [exposure.classId(apiAt(file), name), name]));
          },
          async load() {
            const exports = await host.import(file);
            verifyApi(route, exports);
            return exports;
          },
        }));
      };

      const routing: Api = {
        prefix: apiPrefix,
        routes: () => (table ??= tableOf(apiFiles()!.routes)),
      };

      const moved = (file: string) => file.startsWith(apiDir + sep) && (table = apiScan = undefined);

      const stale = (file: string) => server.environments.ssr.moduleGraph.onFileChange(normalizePath(file));

      const saved = async (file: string) => {
        if (!file.startsWith(apiDir + sep)) return;

        try {
          for (const error of await apiErrors(root, sources)) server.config.logger.error(error);
        } catch (error) {
          server.config.logger.error(`${error}`);
        }
      };

      server.watcher.on("add", moved);
      server.watcher.on("unlink", moved);
      server.watcher.on("addDir", moved);
      server.watcher.on("unlinkDir", moved);
      server.watcher.on("change", moved);
      server.watcher.on("change", stale);
      server.watcher.on("add", saved);
      server.watcher.on("change", saved);
      const ctx = { waitUntil: (promise: Promise<unknown>) => void promise.catch(error => server.config.logger.error(`waitUntil: ${error}`)) };
      const shell = (url: string) => server.transformIndexHtml("/index.html", readShell(), url);
      const replayed = new WeakSet<object>();
      const skipped = skipList(server);

      const stubbed = (request: Request) => {
        if (request.method !== "GET" && request.method !== "HEAD") return false;

        const path = new URL(request.url).pathname.slice(server.config.base.length - 1);

        try {
          return !!apiRoute(join(root, decodeURIComponent(path)));
        } catch {
          return false;
        }
      };

      const unbound = layered(envFiles);
      let bound: ReturnType<typeof bindings> | undefined;

      const bindings = async (settings: Settings) => layered(envFiles, (await settings.env!()) ?? {});

      const view = (settings: Settings) => {
        if (!settings.env) return unbound;

        if (!bound) {
          const pending = (bound = bindings(settings));
          pending.catch(() => (bound = undefined));
        }

        return bound;
      };

      server.middlewares.use(async (req, res, next) => {
        if (replayed.has(req)) return next();

        let pulled = false;
        const body = req[Symbol.asyncIterator].bind(req);
        const request = toRequest({ method: req.method, url: req.url, headers: req.headers, [Symbol.asyncIterator]: () => ((pulled = true), body()) }, res);

        try {
          const owned = existsSync(apiDir) && owns(routing, new URL(request.url).pathname);

          if (owned ? stubbed(request) : skipped(request)) return next();

          const settings = await api.config();

          if (!owned && !settings.handle) return next();

          let fell: { request: Request; error?: unknown } | undefined;

          const assets = {
            async fetch(forward: Request) {
              const { pathname, search } = new URL(forward.url);
              const file = server.config.publicDir && staticFile(server.config.publicDir, pathname);
              const navigation = (forward.method === "GET" || forward.method === "HEAD") && !!forward.headers.get("accept")?.includes("text/html");

              if (file) return file;

              if (navigation)
                try {
                  return new Response(await shell(pathname + search), { status: await pageStatus(pathname), headers: { "content-type": "text/html", vary: "accept" } });
                } catch (error) {
                  fell = { request: forward, error };
                }

              fell ??= { request: forward };

              return new Response(null, { status: 404, headers: { [FELL]: "1" } });
            },
          };

          const app = compose(settings, { api: existsSync(apiDir) ? routing : undefined, dev: true });
          const reply = await app(request, { env: await view(settings), ctx, assets });

          if (!fell || reply.status !== 404 || !reply.headers.has(FELL)) {
            if (fell?.error) server.config.logger.error(`${fell.error}`);
            return await send(res, unmarked(reply));
          }
          if (fell.error) return next(fell.error);

          reply.headers.forEach((value, name) => KEPT.has(name) || res.setHeader(name, value));
          if (reply.headers.has("set-cookie")) res.setHeader("set-cookie", reply.headers.getSetCookie());

          if (fell.request === request && !pulled) return next();

          const replay = await replica(req, fell.request);

          replayed.add(replay);
          server.middlewares(replay, res, () => {
            res.statusCode = 404;
            res.end();
          });
        } catch (error) {
          next(error);
        }
      });

      return () => {
        server.middlewares.use(async (req, res, next) => {
          const read = req.method === "GET" || req.method === "HEAD";
          const file = read && server.config.publicDir && staticFile(server.config.publicDir, new URL(req.url!, "http://x").pathname);

          if (!file && (req.method !== "GET" || !req.headers.accept?.includes("text/html"))) return next();

          try {
            if (file) return await send(res, file);

            const html = await shell(req.originalUrl!);
            res.statusCode = await pageStatus(new URL(req.originalUrl!, "http://x").pathname);
            res.setHeader("Content-Type", "text/html");
            res.setHeader("Vary", "Accept");
            res.end(html);
          } catch (error) {
            next(error);
          }
        });
      };
    },
  };
}

function watchRoutes(server: ViteDevServer, project: Project, routesId: string, stale: () => Promise<boolean>, changed: () => void, failing: () => boolean) {
  const { appDir, root } = project;
  if (!appDir) return;

  const apiDir = join(root, "api") + sep;

  server.watcher.add(appDir);

  const reload = () => {
    const mod = server.moduleGraph.getModuleById(routesId);
    if (mod) server.moduleGraph.invalidateModule(mod);
    server.ws.send({ type: "full-reload" });
  };

  const moved = (file: string) => {
    if (!file.startsWith(appDir) && !(failing() && file.startsWith(apiDir))) return;

    changed();
    reload();
  };

  const edited = async (file: string) => {
    if (!file.startsWith(appDir)) return;

    changed();

    try {
      if (await stale()) reload();
    } catch {}
  };

  for (const event of ["add", "unlink", "addDir", "unlinkDir"]) server.watcher.on(event, moved);
  server.watcher.on("change", edited);
}

function hosted() {
  const alias: { find: string; replacement: string }[] = [];

  for (const find of HOSTED)
    try {
      alias.push({ find, replacement: fileURLToPath(import.meta.resolve(find)) });
    } catch {}

  return alias;
}

const FETCH: UserConfig = {
  environments: { ssr: { resolve: { noExternal: true } } },
  build: { rollupOptions: { preserveEntrySignatures: "strict", output: { entryFileNames: BOOT } } },
};

const sourcesOf = (resolve: Sources["resolve"]): Sources => ({ resolve, read: path => readFileSync(path, "utf8") });

/** Whether `importer` takes only types from `spec` - every import and re-export of it is `type`. */
function typeOnly(importer: string, spec: string): boolean {
  let body: Module["body"];

  try {
    body = moduleOf(importer, readFileSync(importer, "utf8")).body;
  } catch {
    return false;
  }

  type From = Extract<Module["body"][number], { type: "ImportDeclaration" | "ExportNamedDeclaration" | "ExportAllDeclaration" }>;
  const found = body.filter((node): node is From => (node.type === "ImportDeclaration" || node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") && node.source?.value === spec);

  return !!found.length && found.every(node =>
    node.type === "ImportDeclaration" ? node.importKind === "type" || (!!node.specifiers.length && node.specifiers.every(one => one.type === "ImportSpecifier" && one.importKind === "type")) :
    node.type === "ExportNamedDeclaration" ? node.exportKind === "type" || node.specifiers.every(one => one.exportKind === "type") :
    node.exportKind === "type");
}

const resolving = (context: Pick<Rollup.PluginContext, "resolve">) => sourcesOf(async (spec, importer) => (await context.resolve(spec, importer, { skipSelf: true }))?.id.split("?")[0]);

async function namedExports(project: Project): Promise<string[]> {
  const { exports } = await scanExports(readFileSync(project.configPath!, "utf8"), project.configPath!);
  return [...exports].filter(name => name !== "default");
}

/** Reads `index.ts` for a build, resolving its imports as the app does - with the app's aliases and `tsconfigPaths`. */
async function buildConfig(project: Project, resolve?: UserConfig["resolve"]): Promise<Settings> {
  if (!project.configPath) return {};

  const { module } = await runnerImport<{ default?: Settings }>(project.configPath, { root: project.root, configFile: false, logLevel: "silent", resolve });
  return check(module.default ?? {}, Object.keys(module));
}

const SCRIPT = /\.[cm]?[jt]sx?$/;
const FELL = "x-expressive-fell";
const KEPT = new Set([FELL, "content-type", "content-length", "set-cookie"]);
const VITE = ["/@vite/", "/@id/", "/@fs/", "/node_modules/", "/.expressive/", "/__inspect", "/__open-in-editor"];
const FLAGS = ["import", "url", "raw"];

function unmarked(reply: Response): Response {
  if (!reply.headers.has(FELL)) return reply;

  const copy = new Response(reply.body, reply);
  copy.headers.delete(FELL);
  return copy;
}

/** Requests that are Vite's own - its modules, a plugin's endpoints, a proxy, source files - and skip `handle`. */
function skipList(server: ViteDevServer): (request: Request) => boolean {
  const { root, base, publicDir, server: { proxy = {} } } = server.config;
  const proxied = Object.keys(proxy).map(key => {
    const pattern = key.startsWith("^") && new RegExp(key);
    return (url: string) => (pattern ? pattern.test(url) : url.startsWith(key));
  });

  const source = (path: string) => {
    try {
      const file = join(root, decodeURIComponent(path));
      return file.startsWith(root + sep) && !(publicDir && file.startsWith(publicDir + sep)) && statSync(file).isFile();
    } catch {
      return false;
    }
  };

  return request => {
    const { pathname, search, searchParams } = new URL(request.url);

    if (!pathname.startsWith(base)) return true;

    const path = pathname.slice(base.length - 1);

    return VITE.some(prefix => path.startsWith(prefix)) || proxied.some(match => match(pathname + search)) || FLAGS.some(flag => searchParams.get(flag) === "") || source(path);
  };
}

/** A copy of `req` carrying `request` - its method, path, headers and body - for Vite's stack. */
async function replica(req: IncomingMessage, request: Request): Promise<IncomingMessage> {
  const { pathname, search } = new URL(request.url);
  const body = request.body ? [Buffer.from(await request.arrayBuffer())] : [];

  return Object.assign(Readable.from(body, { objectMode: false }), {
    method: request.method,
    url: pathname + search,
    headers: { ...Object.fromEntries(request.headers), "content-length": `${body[0]?.length ?? 0}` },
    httpVersion: req.httpVersion,
    socket: req.socket,
  }) as unknown as IncomingMessage;
}
