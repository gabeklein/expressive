import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { createServerModuleRunner, normalizePath, parseSync, runnerImport, type DevEnvironment, type EnvironmentModuleNode, type HotUpdateOptions, type BuildOptions, type Plugin, type PluginOption, type Rollup, type UserConfig, type ViteDevServer } from "vite";
import { createNodeImportMeta, ESModulesEvaluator, ModuleRunner } from "vite/module-runner";

import type { Settings } from "../settings";
import { decoded, fits, isCall, owns, verifyGate, type Api, type ApiRoute } from "../server/api";
import { check } from "../server/check";
import { compose, routed, type Pages } from "../server/compose";
import { layered, staticFile } from "../server/local";
import { env as envFiles } from "@expressive/env";
import { GENERATED, MAIN, importRel, caller, mainEntry, prerenderEntry, PRERENDER_ENTRY, PLAIN_CALL, WORKER_CALL, PRERENDER_CALL, hasPages, resolveProject, appModule, fetchModule, localModule, nodeModule, documents, openapiModule, serverEntry, type Project } from "./project";
import type { Model } from "@expressive/mvc";
import type { Platform } from "../platform";
import { Exposure } from "./remote";
import { CALL, clientEntries, generateRoutes, pagePatterns, routeTypes, serverModules, staticPaths, type RouteTypes, type ServerModule } from "./routes";
import { canonical, reaches, scanServer } from "./private";
import { documentEntry, outline, partsOf } from "./document";
import { altered, appOwned, devModules, routeModules, ROUTES_ENV, SCRIPT, splitRpc, stubbed, stubOf, type Kept } from "./modules";
import { kebab, send, toRequest } from "@expressive/rpc/protocol";
import { guardScript, isClass, moduleOf, type Module, type Sources } from "@expressive/rpc/vite";
import { install } from "../server/install";
import hot from "@expressive/dom/vite";
import { hotRunner, resaved, SERVER_HOT, serverHot, stampOf, unwritten, type HotRunner } from "./hot";
import { scanExports } from "./scan";
import { apiErrors, descend, entriesOf, forwardsOf, importErrors, reservedApi, scanApi, scanCalls, verifyApi, type ApiFile, type RouteScan } from "./api";
import { isScript } from "./names";

const EMPTY = `/${GENERATED}/empty.ts`;
const ROUTES = "routes.tsx";
const SERVER = "server.ts";
const APP = "app.ts";
const FETCH_MODULE = "fetch.ts";
const NODE = "node.ts";
const OPENAPI = "openapi.ts";
const LOCAL = "local.ts";
const FOLDER = /\/index\.[^/]+$/;
const BUILT = /^(.+)\/(fetch|node|openapi)$/;
const UNBUILT = " is the built server app";

export const RUNTIME = ["./server/local.js", "../server/local.js", "../server/local.ts"];

export function runtime(from = import.meta.url): string {
  const found = RUNTIME.map(path => fileURLToPath(new URL(path, from))).find(file => existsSync(file));

  if (!found) throw new Error(`@expressive/dev is missing its node runtime, server/local.js, beside ${fileURLToPath(from)} - reinstall the package.`);

  return found;
}
const OPENAPIS = documents();
const PRERENDER = "prerender.tsx";
const DOCUMENT = "document.tsx";
const SETTINGS = "settings.ts";
const INDEX = "settings-index.ts";

const OWN = "@expressive/dev";
const RPC = "@expressive/rpc";
const ONE_RPC = "keep one copy: match the versions, then `npm dedupe`. `npm ls @expressive/rpc` shows each.";

/** The plugin's API - `config()` loads the app's settings: `index.dev.ts`'s when it exists, else `index.ts`'s. */
export interface Host {
  config(): Promise<Settings>;
}

const depsOf = (platform: string) => [
  "@expressive/mvc",
  "@expressive/mvc/hot",
  platform,
  `${platform}/client`,
  `${platform}/jsx-runtime`,
  `${platform}/jsx-dev-runtime`,
  ...[
    "@expressive/jsx",
    "@expressive/jsx/jsx-runtime",
    "@expressive/jsx/jsx-dev-runtime",
    "@expressive/url",
    "@expressive/rpc",
  ].map(dep => `${platform} > ${OWN} > ${dep}`),
];

/** The runtimes `scanCalls` has a page import, which Vite's own scan of the source can't see. */
function remoteRuntimes(root: string) {
  const read = (dir: string, ...path: string[]): any => {
    const file = join(dir, ...path, "package.json");

    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : dir === dirname(dir) || !path.length ? {} : read(dirname(dir), ...path);
  };
  const { dependencies, devDependencies } = read(root);

  return Object.keys({ ...devDependencies, ...dependencies }).flatMap(name =>
    Object.keys(read(root, "node_modules", name).exports ?? {})
      .filter(path => path.endsWith("/rpc-runtime"))
      .map(path => name + path.slice(1)),
  );
}

const HOSTED = ["@expressive/inspect/vite/client", "@expressive/inspect/install", "@expressive/inspect"];

const builds = new Map<string, Exposure>();

const BOOT = "index.js";

const boot = (platform: string, app: string, dotenv: boolean) =>
  [`process.env.NODE_ENV ||= "production";`, dotenv && `(await import("${platform}/server")).registerEnv();`, `export default (await import(${JSON.stringify(`./${app}`)})).default;`]
    .filter(Boolean)
    .join("\n") + "\n";

const SHARED = ["@expressive/mvc", "@expressive/jsx", "@expressive/dom", "@expressive/url", "@expressive/inspect", "@expressive/rpc", "@expressive/env", "@expressive/dev"];

/** On the host `expressive dev` makes, which one from the project's own Vite config yields to. */
const COMMAND = Symbol.for("@expressive/dev#command");

const each = (option: PluginOption, change: (plugin: Plugin) => Plugin): PluginOption =>
  Array.isArray(option) ? option.map(inner => each(inner, change)) : option instanceof Promise ? option.then(inner => each(inner, change)) : option && change(option as Plugin);

const added = (platform?: Platform) => [...(platform ? platform.plugins?.() ?? [] : [hot()]), serverHot()];

const yielding = (plugin: Plugin, yielded?: () => void): Plugin => {
  const { apply } = plugin;

  return altered(plugin, {
    apply(config, env) {
      if (config.plugins?.some(other => other && COMMAND in other)) {
        yielded?.();
        return false;
      }

      return typeof apply == "function" ? apply(config, env) : !apply || apply === env.command;
    },
  });
};

/**
 * The app host as Vite plugins, for a hand-written Vite config - the first is the host, with its `api`.
 *
 * Without `Type` it serves `api/` alone, with hot reload, and fails on a project with pages.
 * With it, the platform's own plugins follow - `Type` is created here, its options at their defaults. Unstable, as `Platform` is.
 * Serves the client's entry and route tree under `/.expressive/`, and the `api/` folder beside them.
 * Add `inspect()` from `@expressive/inspect/vite` for the dev relay.
 * The built server's `index.js` copies `.env` files into `process.env` before the app loads.
 * Under `expressive dev` it gives way to the command's own.
 */
export function expressive(Type?: Model.Type<Platform>): [Plugin<Host>, ...PluginOption[]] {
  const platform = Type?.new();
  const end = () => void platform?.set(null);

  const [plugin, read] = host(true, platform);

  return [altered(yielding(plugin, end), { closeServer: end }), yielding(read), ...added(platform).map(option => each(option, plugin => yielding(plugin)))];
}

/** The host and `platform`'s plugins, as `expressive dev` and its `build` run them. */
export function command(dotenv: boolean, kept?: Kept, platform?: Platform): [Plugin<Host>, ...PluginOption[]] {
  const [plugin, read]: [Plugin<Host>, Plugin] = host(dotenv, platform, kept, () => [plugin, ...added(platform)]);

  return [Object.assign(plugin, { [COMMAND]: true }), read, ...added(platform)];
}

function host(dotenv: boolean, platform?: Platform, kept?: Kept, given?: () => PluginOption[]): [Plugin<Host>, Plugin] {
  const owner = platform?.name ?? OWN;
  let root = process.cwd();
  let project: Project;
  let generatedDir: string;
  let mainId: string;
  let emptyId: string;
  let routesId: string;
  let serverId: string;
  let appId: string;
  let fetchId: string;
  let nodeId: string;
  let openapiId: string;
  let localId: string;
  let prerenderId: string;
  let documentId: string;
  let callId: string;
  let settingsId: string;
  let indexId: string;
  let htmlId: string;
  let apiDir: string;
  let apiPrefix: string;
  let base: string;
  let privacy: ReturnType<typeof canonical> | undefined;
  let vite: ViteDevServer | undefined;
  let layout: string | undefined;
  let runner: Pick<HotRunner, "import" | "renew"> | undefined;
  const hotters = new WeakMap<object, HotRunner>();
  let exposure = new Exposure();
  let build: "client" | "server" | undefined;
  let prerendering = false;
  let settings: Settings | undefined;
  let aliases: UserConfig["resolve"];
  let mode: string | undefined;
  let stubs: ReturnType<typeof stubbed>;
  let generating: ModuleRunner | undefined;
  const generators = new WeakMap<object, ModuleRunner>();
  let updated: (update: Pick<HotUpdateOptions, "type" | "file" | "modules">) => void;
  let types: RouteTypes;
  const modules = () => (generating ? devModules(generating, vite!.environments[ROUTES_ENV].moduleGraph, owner, types) : routeModules(root, owner, { resolve: aliases, mode }, types, kept, given));
  let routes: string | undefined;
  let failed = false;
  const generate = () => generateRoutes(project.appDir!, generatedDir, modules());
  let assetsDir: string;
  let scanned: Promise<string[]> | undefined;
  const patterns = () => {
    if (!hasPages(project)) return false;
    if (project.appDir) return (scanned ??= pagePatterns(project.appDir, modules()).catch(error => ((scanned = undefined), Promise.reject(error))));
  };
  const alone = async () => {
    const known = await patterns();

    return !known || (known.length === 1 && known[0] === "/");
  };
  const pages = async (): Promise<Pages> => ({ patterns: await patterns(), assetsDir });
  const pageStatus = async (pathname: string) => {
    const known = await patterns();
    return !known || routed(known, pathname) ? 200 : 404;
  };

  let serverListing: Promise<ServerModule[]> | undefined;
  const serverFiles = new Map<string, ServerModule>();

  /** Every `_` module generation finds, each with what is wrong with it. */
  const serverList = () =>
    (serverListing ??= serverModules(project.appDir!, modules(), { ...(existsSync(apiDir) && { api: "belongs to api/" }), [assetsDir]: `the host serves for ${assetsDir}/` }).then(
      list => {
        serverFiles.clear();
        for (const module of list) serverFiles.set(normalizePath(module.file), module);
        if (list.some(({ problems }) => problems.length)) serverListing = undefined;
        return list;
      },
      error => ((serverListing = undefined), Promise.reject(error)),
    ));

  const privateOf = (file: string) => privacy?.of(file);
  const keyOf = (file: string) => privacy!.logical(file);
  const serverAt = (key: string) => ({ file: key, pattern: serverFiles.get(key)!.path, module: "" });
  const located = (file: string) => (inApi(file) ? apiAt(file) : serverAt(keyOf(file)));
  const ownsServer = (file: string) => ownsApi(file) || serverFiles.has(keyOf(file));

  /** The `_` module at `file`, failing on one generation doesn't find and on one that breaks the rules. */
  const serverModuleAt = async (context: Pick<Rollup.PluginContext, "error">, file: string) => {
    const module = (await serverList(), serverFiles.get(keyOf(file))) ?? context.error(`${relative(root, file)} isn't among the \`_\` modules generation found - check its name and place, then save it again.`);

    if (module.problems.length) context.error(module.problems.join("\n"));

    return module;
  };
  const serverFile = ({ file, name, path }: ServerModule): ApiFile => ({ file, name, path, kind: "call" });

  let warned = false;

  const names = [...new Set([OWN, owner])];
  const documentNames = names.map(name => `${name}/openapi`);
  const builtNames = [...names.flatMap(name => [`${name}/fetch`, `${name}/node`]), ...documentNames];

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

  const inApi = (file: string) => normalizePath(file).startsWith(normalizePath(apiDir) + "/");
  const apiRoute = (file: string) => (inApi(file) ? apiScanned().routes.find(route => normalizePath(route.file) === normalizePath(file)) : undefined);

  type Imported = Map<string, string[] | "*">;

  const imports = new Map<string, Imported>();
  const reading = new Map<string, Imported>();
  const rendered = new Map<string, string[]>();

  const render = (bundle: Rollup.OutputBundle) => {
    for (const chunk of Object.values(bundle))
      for (const [id, module] of Object.entries((chunk as Rollup.OutputChunk).modules ?? {})) {
        const file = id.split("?")[0];

        for (const key of new Set([file, privacy?.logical(file) ?? file])) rendered.set(key, [...(rendered.get(key) ?? []), ...module.renderedExports]);
      }
  };

  const ownsApi = (file: string) => !!apiRoute(file);

  const scans = new Map<string, { read: Map<string, string | undefined>; scan: Promise<RouteScan> }>();

  /** What the tables of routes and gates are read from, each by its stamp then - the first kept, so a table read before a change is seen to be stale. */
  const bases = new Map<string, string | undefined>();
  const basedOn = (file: string) => {
    const key = normalizePath(file);

    if (!bases.has(key)) bases.set(key, stampOf(file));
  };

  const cached = (file: string, sources: Sources, scan: (source: string, sources: Sources) => Promise<RouteScan>) => {
    let known = scans.get(file);

    if (!known || [...known.read].some(([file, at]) => stampOf(file) !== at)) {
      const read = new Map([[file, stampOf(file)]]);
      const watch = (file: string) => {
        read.set(file, stampOf(file));
        basedOn(file);
      };

      scans.set(file, (known = { read, scan: scan(readFileSync(file, "utf8"), { ...sources, watch }) }));
    }

    return known.scan;
  };

  const sourcing = (context: Pick<Rollup.PluginContext, "resolve">) => (vite ? serverSources(vite) : resolving(context));
  const scanOf = (context: Pick<Rollup.PluginContext, "resolve">, route: ApiFile) => cached(route.file, sourcing(context), (source, sources) => scanCalls(route, source, sources, ownsApi));

  const standing = (at: string, remotes: RouteScan["remotes"]) => remotes.map(remote => ({ ...remote, address: `${at}/${kebab(remote.name)}` }));
  const apiPath = (route: ApiFile) => [apiPrefix, ...route.path].join("/");

  type Offered = Pick<RouteScan, "calls" | "signatures" | "errors" | "remotes">;

  /** Hold what a module offers the client - in a build its remote classes before its stub loads, since an import used by nothing compiles away. */
  const expose = (route: ApiFile, { calls, signatures, errors, remotes }: Offered) => {
    const exposed = { ...apiAt(route.file), calls, signatures, errors, remotes: standing(apiPath(route), remotes) };

    exposure.api.set(route.file, exposed);

    return exposed;
  };

  const exposePrivate = ({ file, path }: ServerModule, { calls, signatures, errors, remotes }: Offered) => {
    const exposed = { ...serverAt(keyOf(file)), calls, signatures, errors, remotes: standing(base + path.join("/"), remotes) };

    exposure.api.set(keyOf(file), exposed);

    return exposed;
  };

  const serverScan = (file: string, sources: Sources) => cached(file, sources, (source, sources) => scanServer(file, source, sources, ownsServer));

  /** Every `_` module with its scan and what is wrong with it - its place and form first, then its exports. */
  const serverChecked = async (sources: Sources) =>
    Promise.all(
      (await serverList()).map(async module => {
        if (module.problems.length) return { ...module, scan: undefined };

        const scan = await serverScan(module.file, sources);

        return { ...module, scan, problems: scan.problems.length ? [`${module.name}: ${scan.problems.join(" ")}`] : [] };
      }),
    );

  /** Take `names` of `file` as imported by `from` - at once, or once the read filling `into` is done. */
  const record = (file: string, from: string, names: string[] | "*", into?: Imported) => {
    if (!imports.has(file)) imports.set(file, new Map());

    const [to, key] = into ? [into, file] : [imports.get(file)!, from];
    const had = to.get(key) ?? [];

    to.set(key, had === "*" || names === "*" ? "*" : [...had, ...names]);
  };

  type Taken = [route: ApiFile, names: string[] | "*"];

  type Forwarded = ReturnType<typeof forwardsOf>[number] & { route?: ApiFile };

  const surfaces = new Map<string, { at: number; surface: Promise<{ forwards: Forwarded[]; local: Set<string> }> }>();

  /** What a plain module re-exports, by the module it is from, and the names it exports itself - kept until `api/` changes. */
  const surfaceOf = (context: Pick<Rollup.PluginContext, "resolve">, { file }: ApiFile) => {
    const at = statSync(file).mtimeMs;
    const known = surfaces.get(file);

    if (known?.at === at) return known.surface;

    const read = async () => {
      const source = readFileSync(file, "utf8");
      const forwards = await Promise.all(
        forwardsOf(file, source).map(async forward => {
          const target = await sourcing(context).resolve(forward.from, file);
          const route = target ? apiRoute(target) : undefined;

          return { ...forward, route: route?.kind === "call" ? route : undefined };
        }),
      );

      return { forwards, local: new Set(moduleOf(file, source).exports.keys()) };
    };

    const surface = read();

    surfaces.set(file, { at, surface });

    return surface;
  };

  /** Where `name` of the plain module `route` is declared, through re-exports - `undefined` for nothing the client may take. */
  const declaredIn = async (context: Pick<Rollup.PluginContext, "resolve">, route: ApiFile, name: string, seen = new Set<string>()): Promise<Taken | undefined> => {
    const key = `${route.file}#${name}`;

    if (seen.has(key)) return;
    seen.add(key);

    const { calls, errors, remotes, named, types } = await scanOf(context, route);

    if (calls.includes(name) || [...errors, ...remotes].some(found => found.name === name) || named?.[name]) return [route, [name]];

    const { forwards, local } = await surfaceOf(context, route);
    const own = forwards.find(forward => forward.name === name);

    if (own) return own.route && (own.take === "*" ? [own.route, "*"] : declaredIn(context, own.route, own.take, seen));

    if (types?.includes(name) || local.has(name)) return;

    let only: Taken | undefined;

    for (const star of forwards) {
      const found = star.name === undefined && star.route && (await declaredIn(context, star.route, name, seen));

      if (found && only) return;
      if (found) only = found;
    }

    return only;
  };

  /** Where each name the plain module `route` gives the client is declared - `undefined` for one it may not take, `null` for one two modules give. */
  const allIn = async (context: Pick<Rollup.PluginContext, "resolve">, route: ApiFile, known = new Map<string, Map<string, Taken | undefined | null>>()): Promise<Map<string, Taken | undefined | null>> => {
    if (known.has(route.file)) return known.get(route.file)!;

    const names = new Map<string, Taken | undefined | null>();

    known.set(route.file, new Map());

    const { calls, errors, remotes, named, types } = await scanOf(context, route);
    const { forwards, local } = await surfaceOf(context, route);

    for (const name of [...local, ...new Set(types)]) names.set(name, undefined);
    for (const name of [...calls, ...[...errors, ...remotes].map(({ name }) => name), ...Object.keys({ ...named })]) names.set(name, [route, [name]]);
    for (const { name } of forwards) if (name !== undefined && !names.get(name)) names.set(name, await declaredIn(context, route, name));

    const own = new Set(names.keys());

    for (const { name: as, route: next } of forwards)
      if (as === undefined && next)
        for (const [name, taken] of await allIn(context, next, known)) {
          const had = names.get(name);

          if (taken !== undefined && !own.has(name)) names.set(name, had === undefined || `${had?.[0].file}#${had?.[1]}` === `${taken?.[0].file}#${taken?.[1]}` ? taken : null);
        }

    known.set(route.file, names);

    return names;
  };

  /** What `names` of the plain module `route` comes to, by the module declaring each - a name none declares is left to `route`. */
  const traced = async (context: Pick<Rollup.PluginContext, "resolve">, route: ApiFile, names: string[] | "*", seen = new Set<string>()): Promise<Taken[]> => {
    if (names !== "*") {
      const found = await Promise.all(names.map(async name => (await declaredIn(context, route, name)) ?? ([route, [name]] as Taken)));

      const own = new Map<ApiFile, string[]>();

      for (const [to, taken] of found) if (taken !== "*") own.set(to, [...(own.get(to) ?? []), ...taken]);

      const whole = await Promise.all(found.map(([to, taken]) => (taken === "*" ? traced(context, to, "*", seen) : [])));

      return [...own, ...whole.flat()];
    }

    if (seen.has(route.file)) return [];
    seen.add(route.file);

    const through = await Promise.all(
      [...(await allIn(context, route)).values()].map(async found => (!found || found[0] === route ? [] : found[1] === "*" ? traced(context, found[0], "*", seen) : [found])),
    );

    return [[route, "*"], ...through.flat()];
  };

  /** The modules whose stubs re-export others' calls - stale, as what their importers took is, once any of `api/` changes. */
  const forwarding = new Set<string>();

  /** The stub's lines for what the plain module `route` re-exports of other modules' calls and error classes. */
  const forwardLines = async (context: Rollup.PluginContext, route: ApiFile) => {
    const lines: string[] = [];

    for (const { name, take, route: next } of (await surfaceOf(context, route)).forwards) {
      forwarding.add(normalizePath(route.file));
      if (!next || (take !== "*" && !(await declaredIn(context, next, take)))) continue;

      const from = JSON.stringify(importRel(dirname(route.file), next.file));
      const as = name === undefined ? "" : ` as ${JSON.stringify(name)}`;

      lines.push(take === "*" ? `export *${as} from ${from};\n` : `export { ${JSON.stringify(take)}${as} } from ${from};\n`);
    }

    return lines.join("");
  };

  /**
   * Record what the client module `from` imports from plain `api/` modules and `_` modules - the only calls served - failing on a name that isn't a call.
   *
   * A plugin's page isn't JavaScript yet where it is transformed: in dev `resolveId` opens each module it imports whole as `compiled` resolves them, a build reads it once compiled.
   */
  const opens = async (context: Rollup.PluginContext, code: string, from: string, into?: Imported) => {
    const api = existsSync(apiDir) && !inApi(from);

    if ((!api && !project.appDir) || privateOf(from) || from.includes("/node_modules/")) return;

    for (const [spec, names] of importsOf(types.has(extname(from)) ? `${from}.js` : from, code)) {
      const file = (await context.resolve(spec, from, { skipSelf: true }))?.id.split("?")[0] ?? "";

      if (privateOf(file)?.module) {
        const module = await serverModuleAt(context, file);
        const scan = await serverScan(file, sourcing(context));
        const wrong = importErrors(serverFile(module), names, scan, [], [], "a `_` module");

        if (wrong.length) context.error(`${relative(root, from)} imports ${module.name} - ${wrong.join(" ")}`);
        record(keyOf(file), from, names, into);
        if (build && scan.remotes.length && !exposure.api.has(keyOf(file))) exposePrivate(module, { ...scan, calls: [], errors: [] });
        continue;
      }

      const route = api ? apiRoute(file) : undefined;

      if (route?.kind !== "call") continue;

      const { routes } = apiScanned();

      for (const [to, taken] of await traced(context, route, names)) {
        const near = routes.filter(other => other.kind !== "gate" && other.file !== to.file && other.path.join("/") === to.path.join("/"));
        const beside = await Promise.all(near.map(async other => [other, await scanOf(context, other).then(({ calls, errors, remotes }) => [...calls, ...[...errors, ...remotes].map(({ name }) => name), ...remotes.map(({ name }) => kebab(name))])] as [ApiFile, string[]]));
        const wrong = importErrors(to, taken, await scanOf(context, to), routes, beside);

        if (wrong.length) context.error(`${relative(root, from)} imports ${to.name} - ${wrong.join(" ")}`);
        record(to.file, from, taken, into);

        const offered = await scanOf(context, to);

        if (build && offered.remotes.length && !exposure.api.has(to.file)) expose(to, { ...offered, calls: [], errors: [] });
      }
    }
  };

  const former = (from: string) => `\0${from}`;

  const cleared = (from: string) => {
    for (const taken of imports.values()) taken.delete(from);
  };

  const dropped = (from: string) => {
    reading.delete(from);
    cleared(from);
    cleared(former(from));
  };

  /** Begin to read what the client module `from` imports, into what this returns - what its last read found is served until `finish`. */
  const begin = (from: string) => {
    const fresh: Imported = new Map();

    for (const [file, taken] of imports) if (taken.has(from)) record(file, former(from), taken.get(from)!);

    cleared(from);
    reading.set(from, fresh);

    return fresh;
  };

  /** Serve what a read found instead of what the last did, unless a newer read began or the module is gone. */
  const finish = (from: string, fresh: Imported) => {
    if (reading.get(from) !== fresh) return;

    reading.delete(from);
    cleared(former(from));
    for (const [file, names] of fresh) record(file, from, names);
  };

  /** Each plugin page's read, by the context its transforms share. */
  const reads = new WeakMap<object, Imported>();

  const opened = (file: string) => {
    const names = new Set<string>();

    for (const taken of imports.get(file)?.values() ?? [])
      if (taken === "*") return "*";
      else taken.forEach(name => names.add(name));

    return names;
  };

  /** Of a module's calls or classes, those the client imports, each by its export's name. */
  const openOf = <T>(file: string, all: Record<string, T>, nameOf = ([name]: [string, T]) => name) => {
    const open = opened(file);

    return open === "*" ? all : Object.fromEntries(Object.entries(all).filter(entry => open.has(nameOf(entry))));
  };

  const stubCode = new Map<string, string>();
  const stub = (environment: { name: string }, id: string, code: string) => (stubCode.set(`${environment.name} ${id}`, code), code);

  /** Those of `modules` a page has to take again - a stub alike before and after an edit to its server module, or one which now fails to load, it does not. */
  const altering = async ({ name, pluginContainer, logger }: DevEnvironment, modules: EnvironmentModuleNode[]) => {
    const altered = await Promise.all(
      modules.map(async ({ id }) => {
        const key = `${name} ${id}`;
        const before = stubCode.get(key);

        if (!before) return true;

        try {
          await pluginContainer.load(id!);
          return stubCode.get(key) !== before;
        } catch (error) {
          logger.error(`${relative(root, id!)} no longer loads for pages importing it, which stay as they are. ${(error as Error).message}`, { timestamp: true });
          return false;
        }
      }),
    );

    return modules.filter((_, i) => altered[i]);
  };
  const isPrivate = (file: string) => !!privateOf(file) || inApi(file);

  /** The stamp each of the app's modules on the dev server last loaded at, by id. */
  const loaded = new Map<string, string | undefined>();
  /** The files a request had run again before the watcher told of it, each by its stamp then. */
  const renewed = new Map<string, string | undefined>();
  const isRenewed = (file: string) => renewed.has(file) && renewed.get(file) === stampOf(file);
  const named = (file: string) => relative(root, inApi(file) ? file : privacy!.logical(file));
  const SERVER_CODE = "`_` modules and api/ hold server code; the client gets none of it.";
  let scripts: Map<string, string> | undefined;

  const guard = (limit: BuildOptions["assetsInlineLimit"]) => (file: string, content: Buffer) => {
    if (isPrivate(file)) return false;
    if (typeof limit == "function") return limit(file, content);

    return content.length >= Number(limit) ? false : content.length < VITE_INLINE_LIMIT ? undefined : true;
  };

  const privateScripts = () =>
    (scripts ??= new Map(
      [project.appDir, existsSync(apiDir) ? apiDir : undefined]
        .flatMap(dir => (dir ? scriptsIn(dir) : []))
        .filter(isPrivate)
        .flatMap(file => {
          const source = readFileSync(file, "utf8");
          return normal(source).trim() ? [[digest(source), file] as const] : [];
        }),
    ));

  const audit = (context: Rollup.PluginContext, bundle: Rollup.OutputBundle) => {
    const found = new Map<string, string | undefined>();
    const carried: string[] = [];
    const check = (id: string, exempt: boolean, from?: string) => {
      const file = id.split("?")[0];

      if (!id.startsWith("\0") && isPrivate(file) && !(exempt && stubCode.has(`${context.environment.name} ${id}`)) && !found.has(file)) found.set(file, from);
    };

    for (const output of Object.values(bundle)) {
      if (output.type === "chunk") for (const id of output.moduleIds) check(id, true, context.getModuleInfo(id)?.importers[0]);
      else for (const name of output.originalFileNames) check(resolve(root, name), false);

      const text = output.type === "chunk" ? output.code : typeof output.source == "string" ? output.source : textOf(output.source);

      for (const bytes of inlined(text ?? "")) {
        const file = privateScripts().get(digest(bytes));

        if (file) carried.push(`dist would carry ${named(file)} inlined in ${output.fileName} - ${SERVER_CODE}`);
      }
    }

    const problems = [...[...found].map(([file, from]) => `dist would carry ${named(file)}${from ? ` (from ${relative(root, from.split("?")[0])})` : ""} - ${SERVER_CODE}`), ...carried];

    if (problems.length) context.error(problems.join("\n"));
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

        const first = layout === undefined;

        layout = files;
        if (!first) await runner.renew([settingsId, indexId, normalizePath(join(root, "index.ts"))]);
      }

      const { index, dev } = await runner.import(settingsId);

      if (index) check(index.before ?? {}, index.exports);
      if (dev) return check(dev.default, Object.keys(dev), "index.dev.ts");

      return index?.settings ?? {};
    },
  };

  let imported = false;

  const openapi = async () => {
    const { describe } = await import("../openapi/document");
    const { document } = await describe(root, { prefix: apiPrefix, routes: apiFiles()!.routes, resolve: aliases });

    return JSON.stringify(document);
  };

  const serverKey = randomUUID();

  const built = (context: Pick<Rollup.PluginContext, "error" | "environment">, name: string, importer?: string) => {
    const [, from, kind] = BUILT.exec(name)!;
    const node = kind === "node";

    if (kind === "openapi") {
      if (context.environment.config.consumer === "server") return openapiId;

      return context.error(`${relative(root, importer!)} imports ${name} - it lists every route, so only a route serves it.`);
    }

    if (build === "server") {
      if (node && settings!.target === "fetch") return context.error(`${name} is a Node listener - on the fetch target, import ${from}/fetch.`);

      imported = true;
      return node ? nodeId : fetchId;
    }

    if (build) return context.error(`${importer ? relative(root, importer) : "Client code"} imports ${name} - the built server app, for server.ts only.`);

    return context.error(`${name} exists only in \`expressive dev build\`'s server bundle - dev serves the app itself and never runs server.ts.`);
  };

  const self: Plugin<Host> = {
    name: "expressive",
    enforce: "pre",

    api,

    async config(user, env) {
      root = realpathSync(resolve(user.root ?? process.cwd()));
      project = resolveProject(root);
      aliases = user.resolve;
      build = env.command !== "build" ? undefined : env.isSsrBuild ? "server" : "client";
      prerendering = user.build?.rollupOptions?.input === PRERENDER_ENTRY;
      warned = prerendering;
      settings = build && (await buildConfig(project, user.resolve));

      const reserved = reservedApi(root);

      if (reserved.length) throw new Error(reserved.join("\n"));

      const paged = hasPages(project);

      if (paged && !platform)
        throw new Error(`Found ${relative(root, project.appDir ?? project.appPath!)}${project.appDir ? "/" : ""} but no package to show its pages - install @expressive/web${given ? "" : ", and take expressive() from @expressive/web/vite"}.`);

      const entries = project.appDir ? clientEntries(root, project.appDir) : paged ? [importRel(root, project.appPath!)] : [];
      const input = paged ? MAIN : EMPTY;

      return {
        root,
        appType: "custom",
        ...(user.server?.cors === undefined && { server: { cors: false } }),
        ...(platform && { oxc: { jsx: { runtime: "automatic", importSource: owner } } }),
        optimizeDeps: paged ? {
          entries,
          include: [...depsOf(owner), ...remoteRuntimes(root)],
          ...(platform && { rolldownOptions: { transform: { jsx: { runtime: "automatic", importSource: owner } } } }),
        } : { noDiscovery: true },
        resolve: { alias: [...hosted(), ...documentNames.map(name => ({ find: name, replacement: name }))], ...(platform && { dedupe: appOwned(root, owner) }) },
        worker: { plugins: () => [worker] },
        environments: { ssr: { resolve: { external: [...SHARED, owner] } }, ...(env.command === "serve" && { [ROUTES_ENV]: { consumer: "server", resolve: { external: [...SHARED, owner] }, optimizeDeps: { noDiscovery: true, include: [] } } }) },
        build: env.isSsrBuild || prerendering ? undefined : { rollupOptions: { input } },
        ...(build === "server" && settings?.target === "fetch" && FETCH),
      };
    },

    configResolved(config) {
      if (build === "server") {
        for (const output of [(config.build.rolldownOptions.output ??= {})].flat()) output.keepNames = true;
        for (const each of [config.build, config.environments.ssr.build]) each.minify &&= "oxc";
      }

      root = config.root;
      mode = config.mode;
      types = routeTypes(config.plugins);
      stubs = stubbed(root, owner, types);
      generatedDir = join(root, GENERATED);
      mainId = join(root, MAIN);
      emptyId = join(root, EMPTY);
      routesId = join(generatedDir, ROUTES);
      serverId = join(generatedDir, SERVER);
      appId = join(generatedDir, APP);
      fetchId = join(generatedDir, FETCH_MODULE);
      nodeId = join(generatedDir, NODE);
      openapiId = join(generatedDir, OPENAPI);
      localId = join(generatedDir, LOCAL);
      prerenderId = join(generatedDir, PRERENDER);
      documentId = join(generatedDir, DOCUMENT);
      callId = join(generatedDir, CALL);
      settingsId = join(generatedDir, SETTINGS);
      indexId = join(generatedDir, INDEX);
      htmlId = join(root, "index.html");
      apiDir = join(root, "api");
      base = config.base.startsWith(".") ? "/" : config.base;
      apiPrefix = `${base}api`;
      privacy = project.appDir ? canonical(project.appDir, types) : undefined;
      assetsDir = config.build.assetsDir.replace(/\/+$/, "");

      if (!hasPages(project) && build !== "server") config.logger.info("No app/ or app.tsx - api/ alone.");

      if (config.command === "build")
        for (const options of [config.build, ...Object.values(config.environments).filter(environment => environment.consumer === "client").map(environment => environment.build)])
          options.assetsInlineLimit = guard(options.assetsInlineLimit);
    },

    async buildStart() {
      if (build === "client") {
        builds.set(root, (exposure = new Exposure()));
        stubCode.clear();
        scripts = undefined;

        const declared = (route: ApiFile, { errors }: RouteScan) => errors.length && route.kind !== "call" && exposure.api.set(route.file, { ...apiAt(route.file), calls: [], signatures: {}, errors });
        const errors = existsSync(apiDir) ? await apiErrors(root, resolving(this), declared) : [];

        if (errors.length) this.error(errors.join("\n"));

        const broken = privacy ? (await serverChecked(resolving(this))).flatMap(({ problems }) => problems) : [];

        if (broken.length) this.error(broken.join("\n"));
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
      if (build === "server" && !error && !imported && existsSync(join(root, SERVER))) this.warn(`server.ts never imports ${owner}/fetch or ${owner}/node, so the server serves none of the app - \`import app from "${owner}/fetch"\`.`);
    },

    async closeBundle() {
      const closing = this.environment && generators.get(this.environment);

      if (closing === generating) generating = undefined;
      OPENAPIS.delete(serverKey);
      await closing?.close();
      await (this.environment && hotters.get(this.environment))?.close();
    },

    hotUpdate: {
      order: "post",
      async handler(update) {
        if (this.environment.name === ROUTES_ENV) updated(update);
        if (this.environment.name === "client") return update.type === "update" ? altering(this.environment, update.modules) : undefined;

        const hotter = hotters.get(this.environment);

        if (!hotter) return;

        hotter.reload(update, isRenewed(update.file));
        return [];
      },
    },

    async resolveId(id, importer, options) {
      const generated = generatedPath(id, importer);

      if (this.environment?.name === ROUTES_ENV) return generated === documentId || generated === routesId ? generated : stubs.resolveId(this, id, importer);

      if (builtNames.includes(id)) return built(this, id, importer);

      switch (generated) {
        case mainId:
        case emptyId:
        case routesId:
        case serverId:
        case appId:
        case fetchId:
        case nodeId:
        case openapiId:
        case localId:
        case prerenderId:
        case callId:
        case settingsId:
        case indexId:
          return generated;
      }

      if (id === RPC) {
        const split = !warned && !options.ssr && importer && importer !== callId && splitRpc(root, owner, importer.split("?")[0]);

        if (split && split.found !== split.used) {
          warned = true;
          this.warn(`${split.text}. The client uses ${split.used} for both - ${ONE_RPC}`);
        }

        return this.resolve(id, fileURLToPath(import.meta.url), { ...options, skipSelf: true });
      }

      const api = !options.ssr && existsSync(apiDir);

      if (!importer || (!api && !project.appDir)) return;

      const into: Imported | undefined = options.custom?.[READ];
      const compiling = !build && !options.ssr && types.has(extname(importer.split("?")[0])) && (into || importer.includes("?"));
      const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });
      const place = resolved && privateOf(resolved.id.split("?")[0]);
      const written = /^\.\.?\//.test(id) && privacy?.written(join(dirname(importer.split("?")[0]), id));

      if (resolved && written && !place) this.error(`${relative(root, importer.split("?")[0])} imports ${id}, which leaves app/ for ${relative(root, resolved.id.split("?")[0])} - app/ can't contain links; move the files in.`);

      if (place) {
        const file = resolved.id.split("?")[0];
        const from = importer.split("?")[0];

        if ("scan" in options && options.scan) return { id: `\0${resolved.id}`, external: true };
        if (!build && normalizePath(from) === normalizePath(htmlId)) return resolved;
        if (!reaches(place.owner, keyOf(from)) && !normalizePath(from).startsWith(normalizePath(generatedDir) + "/"))
          this.error(`${relative(root, importer.split("?")[0])} imports ${relative(root, file)} - a \`_\` module is private to ${relative(root, place.owner).split(sep).join("/")}/ and below; move what both need to api/.`);
        if (compiling && place.module) record(keyOf(file), from, "*", into);
        if (!options.ssr && !place.module && !typeOnly(from, id)) this.error(`${relative(root, importer.split("?")[0])} imports ${relative(root, file)} - it is server code but no \`_\` module; the client imports only a \`_\` module's calls, Error classes and types.`);

        return resolved;
      }

      if (!api) return;

      if (resolved && inApi(resolved.id)) {
        const file = resolved.id.split("?")[0];

        if ("scan" in options && options.scan) return { id: `\0${resolved.id}`, external: true };
        const kind = apiRoute(file)?.kind;

        if (!kind) this.error(`${relative(root, importer.split("?")[0])} imports ${relative(root, file)} - not a module api/ serves; import a module's calls, or move what both need outside api/.`);
        if (inApi(importer)) return resolved;

        if (compiling && kind === "call") for (const [to, taken] of await traced(this, apiRoute(file)!, "*")) record(to.file, importer.split("?")[0], taken, into);
        if (kind !== "call" && !typeOnly(importer.split("?")[0], id)) this.error(`${relative(root, importer.split("?")[0])} imports ${relative(root, file)} - ${SERVER_ONLY}`);

        return resolved;
      }

      return resolved;
    },

    async load(id, options) {
      if (this.environment?.name === ROUTES_ENV) {
        if (id === documentId) return documentEntry(owner, project.appPath ? importRel(generatedDir, project.appPath) : `./${ROUTES}`, await alone());

        return id === routesId ? generate() : stubs.load(this, id);
      }

      const file = id.split("?")[0];
      const route = !options?.ssr && apiRoute(file);
      const place = !options?.ssr && privateOf(file);

      if (place && !place.module) this.error(`${relative(root, file)}: server code but no \`_\` module - the client never loads it.`);

      if (place) {
        const module = await serverModuleAt(this, file);
        const { problems, calls, signatures, errors, remotes } = await serverScan(file, sourcing(this));
        for (const decides of scans.get(file)!.read.keys()) this.addWatchFile(decides);
        const at = base + module.path.join("/");

        if (problems.length) this.error(`${module.name}: ${problems.join(" ")}`);

        const exposed = exposePrivate(module, { calls, signatures, errors, remotes });

        return stub(this.environment, id, exposure.stub(exposed, located, { from: `/${GENERATED}/${CALL}`, at }));
      }

      if (route) {
        const { problems, calls, signatures, errors, remotes } = await scanCalls(route, readFileSync(file, "utf8"), { ...sourcing(this), watch: decides => this.addWatchFile(decides) }, ownsApi);
        const at = apiPath(route);

        if (problems.length) this.error(`${route.name}: ${problems.join(" ")}`);

        const exposed = expose(route, { calls, signatures, errors, remotes });

        return stub(this.environment, id, exposure.stub(exposed, located, { from: `/${GENERATED}/${CALL}`, at }) + (await forwardLines(this, route)));
      }

      switch (id) {
        case callId:
          if (prerendering) return PRERENDER_CALL;

          return project.appDir ? caller(owner) : PLAIN_CALL;
        case emptyId:
          return "";
        case mainId:
          return mainEntry(owner, project.appPath && importRel(generatedDir, project.appPath));
        case routesId:
          failed = true;
          routes = await generate();
          failed = false;

          return routes;
        case serverId:
          return serverEntry(owner, project, generatedDir, settings?.target === "fetch" ? await namedExports(project) : [], settings?.target);
        case appId: {
          const api = { prefix: apiPrefix, routes: apiFiles()?.routes.map(route => ({ ...route, ...(route.kind !== "gate" && exposure.idsOf(route.file)) })) };
          const list = project.appDir ? await serverList() : [];
          const served = list.flatMap(module => [{ ...serverFile(module), ...exposure.idsOf(normalizePath(module.file)) }, ...(module.gate ? [{ ...serverFile(module), kind: "gate" as const }] : [])]);

          return appModule(owner, project, generatedDir, api, await pages(), list.length ? { prefix: base.slice(0, -1), routes: served } : undefined);
        }
        case fetchId:
          return fetchModule(settings?.target);
        case nodeId:
          return nodeModule(runtime());
        case openapiId:
          return openapiModule(serverKey, build && (await openapi()));
        case localId:
          return localModule(owner, runtime(), await pages());
        case prerenderId: {
          if (!project.appDir) return prerenderEntry(owner, importRel(generatedDir, project.appPath!), ["/"]) + partsOf("App", true, "scope");

          const { paths, sources } = await staticPaths(project.appDir, modules());
          return prerenderEntry(owner, `./${ROUTES}`, paths, sources.map(file => importRel(generatedDir, file)), true) + partsOf("routes.default", await alone(), "scope");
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
      }
    },

    async transform(code, id, options) {
      const stub = builtNames.find(name => code.includes(name + UNBUILT));

      if (stub) return { code: `export { default } from ${JSON.stringify(built(this, stub))};\n`, map: null };

      const path = id.split("?")[0];

      const problem = !options?.ssr && (await guardScript(code, path));

      if (problem) this.error(`${relative(root, path)} ${problem}`);
      if (options?.ssr) {
        const split = this.environment.name !== ROUTES_ENV && code.includes(RPC) && SCRIPT.test(path) && !path.includes("/node_modules/") && splitRpc(root, owner, path);

        if (split && [...importsOf(path, code)].some(([from, names]) => (from === RPC || from.startsWith(`${RPC}/`)) && names.length))
          this.error(`${split.text}. On the server each keeps its own request and error classes, so neither sees the other's - ${ONE_RPC}`);

        return;
      }

      const fresh = id === path ? begin(path) : undefined;

      if (types.has(extname(path))) {
        if (fresh) reads.set(this, fresh);
        return;
      }

      try {
        await opens(this, code, path, fresh);
      } finally {
        if (fresh) finish(path, fresh);
      }
    },

    async moduleParsed({ id, code }) {
      const path = id.split("?")[0];

      if (this.environment.name === "client" && code && types.has(extname(path))) await opens(this, code, path);
    },

    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        if (build === "client" && !prerendering) {
          render(bundle);
          audit(this, bundle);

          for (const [file, exposed] of exposure.api) {
            const open = opened(file);

            exposed.calls = exposed.calls.filter(name => rendered.get(file)?.includes(name));
            exposed.remotes = exposed.remotes?.filter(({ name }) => open === "*" || open.has(name));
          }
          rendered.clear();

          if (!hasPages(project))
            for (const [name, { type }] of Object.entries(bundle))
              if (type === "chunk") {
                delete bundle[name];
                delete bundle[`${name}.map`];
              }
        }

        if (build !== "server") return;

        this.emitFile({ type: "asset", fileName: "package.json", source: `${JSON.stringify({ type: "module" })}\n` });

        const entry = Object.values(bundle).find(chunk => (chunk as Rollup.OutputChunk).isEntry)!;

        if (entry.fileName === BOOT) return;

        this.emitFile({ type: "prebuilt-chunk", fileName: BOOT, code: boot(owner, entry.fileName, dotenv) });
      },
    },

    configureServer(server) {
      vite = server;
      resaved(server);
      const { ssr } = server.environments;
      let host: Pick<HotRunner, "import" | "renew">;

      if (ssr.plugins.some(({ name }) => name === SERVER_HOT)) {
        const hotter = (host = hotRunner(ssr));

        hotters.set(ssr, hotter);
      } else {
        const fixed = createServerModuleRunner(ssr);

        host = { import: url => fixed.import(url), renew: async () => fixed.evaluatedModules.clear() };
      }

      runner = host;

      const { moduleGraph, pluginContainer } = ssr;
      const load = pluginContainer.load.bind(pluginContainer);
      const changed = moduleGraph.onFileChange.bind(moduleGraph);
      const resolveId = pluginContainer.resolveId.bind(pluginContainer);
      /** What each import resolved to, by the id of the module importing it. */
      const imported = new Map<string, Map<string, { at: Promise<string | undefined>; again: () => Promise<string | undefined> }>>();

      moduleGraph.onFileChange = file => void (isRenewed(file) || changed(file));

      /** The folders of those modules and the ones above, each by its stamp as an import was last resolved - a file added or gone changes it. */
      const folders = new Map<string, string | undefined>();

      pluginContainer.resolveId = (spec, importer, options) => {
        const found = resolveId(spec, importer, options);
        const from = importer ?? "";
        const known = imported.get(from) ?? new Map();
        const idOf = (found: ReturnType<typeof resolveId>) => found.then(at => at?.id, () => undefined);

        imported.set(from, known.set(spec, { at: idOf(found), again: () => idOf(resolveId(spec, importer, options)) }));

        return found;
      };

      pluginContainer.load = id => {
        const file = fileOf(id);

        imported.delete(id);

        if (!/^\0|\/node_modules\//.test(id)) {
          loaded.set(id, stampOf(file));
          for (const dir of [dirname(file), dirname(dirname(file))]) if (!folders.has(dir)) folders.set(dir, stampOf(dir));
        }

        return load(id);
      };

      const generator = server.environments[ROUTES_ENV];
      const routed = (generating = new ModuleRunner({ transport: { invoke: payload => generator.hot.handleInvoke(payload) }, hmr: false, createImportMeta: createNodeImportMeta }, new ESModulesEvaluator()));

      generators.set(generator, routed);
      install();
      let pending: string | undefined;

      const regenerated = async () => {
        if (failed) return true;
        if (routes === undefined) return false;

        const next = await generate();
        const fresh = next !== routes && next !== pending;

        pending = next;

        return fresh;
      };

      let documented: Promise<unknown> | undefined;

      const document = () =>
        (documented ??= routed.import(documentId).then(module => outline(module.document)).catch(error => {
          routed.clearCache();
          generator.moduleGraph.invalidateAll();
          throw error;
        }));

      const forget = () => {
        documented = undefined;

        for (const id of [routesId, documentId]) {
          const mod = generator.moduleGraph.getModuleById(id);
          const node = routed.evaluatedModules.getModuleById(id);

          if (mod) generator.moduleGraph.invalidateModule(mod);
          if (node) routed.evaluatedModules.invalidateModule(node);
        }
      };

      const edited = watchRoutes(server, project, routesId, regenerated, () => {
        scanned = undefined;
        forget();
      });

      /** Every route module runs again for an edit to one or what it imports - a class binds once, so the module binding it can't run again without it. */
      updated = ({ type, file, modules }) => {
        const invalid = new Set<EnvironmentModuleNode>();
        const stub = generator.moduleGraph.getModuleById(stubOf(file));

        [...modules, ...(stub ? [stub] : [])].forEach(mod => generator.moduleGraph.invalidateModule(mod, invalid));

        if (invalid.size) {
          routed.clearCache();
          forget();
        }

        if (invalid.size || type === "update") edited(file, invalid.size > 0);
      };

      if (server.config.server.hmr === false) {
        for (const [event, type] of [["change", "update"], ["unlink", "delete"]] as const)
          server.watcher.on(event, (path: string) => {
            const file = normalizePath(path);

            updated({ type, file, modules: [...(generator.moduleGraph.getModulesByFile(file) ?? [])] });
          });

        server.watcher.on("add", (path: string) => {
          const file = normalizePath(path);

          if (generator.moduleGraph.getModuleById(stubOf(file))) updated({ type: "create", file, modules: [] });
        });
      }

      let table: Promise<ApiRoute[]> | undefined;

      const sources: Sources = { ...serverSources(server), watch: basedOn };

      const scan = async (route: ApiFile, into: Exposure) => {
        try {
          const { problems, calls, signatures, errors, remotes } = await scanCalls(route, readFileSync(route.file, "utf8"), sources, ownsApi);

          if (!problems.length) into.api.set(route.file, { ...apiAt(route.file), calls, signatures, errors, remotes: standing(apiPath(route), remotes) });
          else if (FOLDER.test(route.file)) return { ...route, problem: `${route.name}: ${problems.join(" ")}` };
        } catch (error) {
          server.config.logger.error(`${route.name}: ${error}`);
        }
      };

      /** Has the tables read again where a folder, a file that may hold a gate or one it is read with isn't as it was, before the watcher tells of it. */
      const refresh = () => {
        const changed = [...bases].filter(([file, at]) => stampOf(file) !== at);

        if (!changed.length) return;

        for (const [file] of changed) bases.delete(file);
        table = apiScan = serverTable = serverListing = undefined;
      };

      /** Counts a tree's folders, and its files that may hold a gate, among what the tables are read from. */
      const watchGates = (dir: string, holds: (file: string) => boolean, above: string[] = []) => {
        const chain = descend(dir, above);

        if (!chain) return;

        basedOn(dir);
        for (const { full, isDir } of entriesOf(dir))
          if (isDir) watchGates(full, holds, chain);
          else if (holds(full)) basedOn(full);
      };

      let added = 0;
      let heard = 0;

      /** Has modules run again whose imports resolve to another file since one was added or gone - Vite keeps what each resolved to. */
      const readdress = async () => {
        const shifted = [...folders].map(([dir, was]) => ({ dir, was, at: stampOf(dir) })).filter(({ was, at }) => was !== at);

        const count = added;

        if (count === heard && !shifted.length) return;

        const moved = new Set<EnvironmentModuleNode>();
        const answers: (() => void)[] = [];

        await pluginContainer.watchChange(root, { event: "create" });

        for (const [from, specs] of [...imported])
          for (const [spec, known] of [...specs]) {
            const was = await known.at;
            const now = await known.again();

            if (was === now) continue;

            answers.push(() => (known.at = Promise.resolve(now)));
            (moduleGraph as unknown as { _unresolvedUrlToModuleMap: Map<string, unknown> })._unresolvedUrlToModuleMap.delete(spec);
            for (const mod of [moduleGraph.getModuleById(from), moduleGraph.getModuleById(was ?? "")]) if (mod) moved.add(mod);
          }

        if (moved.size) {
          scans.clear();
          table = serverTable = undefined;
          for (const mod of moved) moduleGraph.invalidateModule(mod);
          await host.renew([...moved].map(({ id }) => id!));
        }

        heard = count;
        for (const answer of answers) answer();
        for (const { dir, at } of shifted) folders.set(dir, at);
      };

      server.watcher.on("add", () => added++);

      /** Has the app's modules loaded run again where not as last saved, before the watcher tells of it - an old gate, or what one imports, might let in what the new one refuses. */
      const renew = async () => {
        await readdress();

        const changed = [...loaded].filter(([id, at]) => stampOf(fileOf(id)) !== at).map(([id]) => ({ id, file: fileOf(id), at: stampOf(fileOf(id)) }));

        if (!changed.length) return;

        for (const { id, file, at } of changed) {
          stale(file);
          if (!at && existsSync(file.slice(0, -extname(file).length))) moduleGraph.getModuleById(id)?.importers.forEach(importer => moduleGraph.invalidateModule(importer));
        }

        await host.renew(changed.map(({ id }) => id));

        for (const { id, file, at } of changed) {
          loaded.set(id, at);
          renewed.set(file, at);
        }
      };

      let renewing = Promise.resolve();

      /** Takes one step at a time, so no request runs what another is having run again. */
      const inTurn = (step: () => Promise<void>) => {
        const done = renewing.then(step);

        renewing = done.catch(() => {});
        return done;
      };

      const tableOf = async (routes: ApiFile[]): Promise<ApiRoute[]> => {
        const scanned = new Exposure();

        const broken = (await Promise.all(routes.map(route => (route.kind === "gate" ? undefined : scan(route, scanned))))).filter(route => !!route);
        // A wrong index may have meant a gate - its folder refuses, rather than answer without one.
        const shut = broken.filter(({ file }) => !routes.some(route => route.kind === "gate" && route.file === file));

        const loading = ({ file, ...route }: ApiFile) => ({
          ...route,
          async load() {
            const exports = await host.import(file);
            verifyApi(route, exports);
            return exports;
          },
        });

        return [...shut.map(({ name, path, problem }): ApiRoute => ({ name, path, kind: "gate", load: async () => { throw new Error(problem); } })), ...routes.map(({ file, ...route }) => route.kind === "gate" ? loading({ file, ...route }) : ({
          ...loading({ file, ...route }),
          get calls() {
            return openOf(file, scanned.idsOf(file).calls);
          },
          get remotes() {
            return openOf(file, scanned.idsOf(file).remotes, ([, name]) => name);
          },
          get classes() {
            const { exports } = moduleOf(file, readFileSync(file, "utf8"));
            const names = [...exports].filter(([name, value]) => name !== "default" && isClass(value)).map(([name]) => name);

            return Object.fromEntries(names.map(name => [exposure.classId(apiAt(file), name), name]));
          },
        }))];
      };

      /** Those of the last table - for a save that moves or deletes one first. */
      let indexes: string[] = [];

      const tabled = () => {
        const found = () => apiScanned().routes.filter(({ file }) => FOLDER.test(file)).map(({ file }) => file);

        return unwritten([...new Set([...indexes, ...found()])])
          .then(() => {
            apiScan = undefined;
            watchGates(apiDir, file => FOLDER.test(file));
            indexes = found();
            return tableOf(apiFiles()!.routes);
          })
          .catch(error => {
            table = undefined;
            throw error;
          });
      };

      const routing: Api = {
        prefix: apiPrefix,
        routes: () => (table ??= tabled()),
      };

      type ServerTable = { routes: ApiRoute[]; broken: ServerModule[]; paths: Map<string, string[][]> };

      let serverTable: Promise<ServerTable> | undefined;
      let lastTable: ServerTable | undefined;
      let serverFound: string[] = [];

      /**
       * The `_` modules that serve as routes; those that break the rules serve nothing, each a gate refusing every call at or below it.
       * `paths` are each module's call paths - scanned, else read from its text with those `last` knew - which tell a call from any other POST.
       */
      const serverTableOf = async (last = new Map<string, string[][]>()): Promise<ServerTable> => {
        await unwritten([...new Set([...serverFound, ...(await serverList()).map(({ file }) => file)])]);
        serverListing = undefined;
        watchGates(project.appDir!, file => !!privateOf(file)?.module);

        const checked = await serverChecked(sources);

        serverFound = checked.map(({ file }) => file);

        const scanned = new Exposure();
        const paths = new Map<string, string[][]>();

        for (const { file, path, scan } of checked) {
          const read = scan ?? (await serverScan(file, sources).catch(() => undefined));
          const known = read ? read.calls.map(call => [...path, call]) : [...exportedNames(file).map(call => [...path, call]), ...(last.get(file) ?? [])];

          paths.set(file, known);
        }

        for (const { file, path, scan, problems } of checked) if (!problems.length) scanned.api.set(normalizePath(file), { ...serverAt(normalizePath(file)), calls: scan!.calls, signatures: scan!.signatures, errors: scan!.errors, remotes: standing(base + path.join("/"), scan!.remotes) });

        const broken = checked.filter(({ problems }) => problems.length);
        const refusing = broken.map(({ name, path, problems }): ApiRoute => ({
          name,
          path,
          kind: "gate",
          load: () => {
            throw new Error(problems.join("\n"));
          },
        }));

        const routes = checked.flatMap(({ file, name, path, gate, problems }): ApiRoute[] => {
          if (problems.length) return [];

          const key = normalizePath(file);
          const load = async () => {
            const exports = await host.import(file);
            verifyGate(name, exports);
            return exports;
          };

          const call: ApiRoute = {
            name,
            path,
            kind: "call",
            get calls() {
              return openOf(key, scanned.idsOf(key).calls);
            },
            get remotes() {
              return openOf(key, scanned.idsOf(key).remotes, ([, name]) => name);
            },
            classes: scanned.idsOf(key).classes,
            load,
          };

          return gate ? [call, { name, path, kind: "gate", load }] : [call];
        });

        return { routes: [...refusing, ...routes], broken, paths };
      };

      const serverTabled = () =>
        (serverTable ??= serverTableOf(lastTable?.paths).then(
          table => ((lastTable = table), (table.broken.length && (serverTable = undefined)), table),
          error => ((serverTable = undefined), Promise.reject(error)),
        ));

      /** `app/`'s `_` calls for one request, all from the one table it first asks for. */
      const serverRoutingOf = (): Api & { table: () => Promise<ServerTable> } => {
        let table: Promise<ServerTable> | undefined;
        const once = () => (table ??= serverTabled());

        return { prefix: base.slice(0, -1), routes: async () => (await once()).routes, table: once };
      };

      /** Whether a POST names one of `paths`, a module's calls. */
      const names = (paths: string[][] | undefined, request: Request) => {
        const path = new URL(request.url).pathname.slice(base.length - 1).split("/").filter(Boolean).map(decoded);

        return !!paths?.some(call => fits(call, path));
      };

      /** What is wrong with a broken `_` module whose own call a POST names - `undefined` for none. */
      const refusal = ({ broken, paths }: ServerTable, request: Request) => broken.find(module => names(paths.get(module.file), request))?.problems.join("\n");

      const shifted = (file: string) => {
        if (!privacy || (normalizePath(file) !== normalizePath(apiDir) && !normalizePath(file).startsWith(normalizePath(project.appDir!) + "/"))) return;

        serverTable = serverListing = undefined;
      };

      const rebased = (file: string) => {
        if (bases.has(normalizePath(file))) table = serverTable = undefined;
      };

      const reported = async (file: string) => {
        if (!privacy || !normalizePath(file).startsWith(normalizePath(project.appDir!) + "/")) return;

        try {
          for (const { problems } of await serverChecked(sources)) for (const problem of problems) server.config.logger.error(problem);
        } catch (error) {
          server.config.logger.error(`${(error as Error).message}`);
        }
      };

      let spec: Promise<string> | undefined;

      OPENAPIS.set(serverKey, () => (spec ??= openapi().catch(error => ((spec = undefined), Promise.reject(error)))));
      server.watcher.on("all", () => void (spec = undefined));

      const unread = new Set<string>();

      const moved = (file: string) => {
        if (!inApi(file)) return;

        table = apiScan = undefined;
        surfaces.clear();

        const { moduleGraph } = server.environments.client;

        for (const mod of moduleGraph.idToModuleMap.values())
          if (forwarding.has(mod.file!))
            for (const one of [mod, ...mod.importers]) {
              moduleGraph.invalidateModule(one);
              if (!unread.has(one.file!) && !reading.has(one.file!) && ![...imports.values()].some(taken => taken.has(one.file!))) continue;

              unread.add(one.file!);
              server.environments.client.transformRequest(one.url).then(() => unread.delete(one.file!), () => {});
            }
      };

      const stale = (file: string) => server.environments.ssr.moduleGraph.onFileChange(normalizePath(file));

      const saved = async (file: string) => {
        if (!inApi(file)) return;

        try {
          for (const error of await apiErrors(root, sources)) server.config.logger.error(error);
        } catch (error) {
          server.config.logger.error(`${error}`);
        }
      };

      for (const event of ["add", "unlink", "addDir", "unlinkDir", "change"]) server.watcher.on(event, shifted);
      for (const event of ["add", "unlink", "change"]) server.watcher.on(event, rebased);
      server.watcher.on("add", reported);
      server.watcher.on("change", reported);
      server.watcher.on("add", moved);
      server.watcher.on("unlink", moved);
      server.watcher.on("unlink", file => dropped(normalizePath(file)));
      server.watcher.on("addDir", moved);
      server.watcher.on("unlinkDir", moved);
      server.watcher.on("change", moved);
      server.watcher.on("change", stale);
      server.watcher.on("add", saved);
      server.watcher.on("change", saved);
      const ctx = { waitUntil: (promise: Promise<unknown>) => void promise.catch(error => server.config.logger.error(`waitUntil: ${error}`)) };
      const paged = hasPages(project) && !!platform?.page;
      const opened = async (url: string, pathname: string) => {
        const { body, headers } = await platform!.page!(url, document);
        const reply = new Response(body, { status: await pageStatus(pathname), headers });

        reply.headers.append("vary", "accept");

        return reply;
      };
      const replayed = new WeakSet<object>();
      const skipped = skipList(server);

      const stubbed = (request: Request) => {
        if (request.method !== "GET" && request.method !== "HEAD") return false;

        const path = new URL(request.url).pathname.slice(base.length - 1);

        try {
          return !!apiRoute(join(root, decodeURIComponent(path)));
        } catch {
          return false;
        }
      };

      const privatePath = (request: Request) => {
        const { pathname, searchParams } = new URL(request.url);
        const path = pathname.slice(base.length - 1);
        const queried = [...searchParams.keys()].some(key => !STUB.includes(key));

        try {
          const decoded = decodeURIComponent(path);
          const named = /^\/@(fs|id)\//.test(decoded) ? decoded.slice(4).replace(/^\/__x00__/, "") : undefined;
          const files = [join(root, decoded), ...(named ? [named, named.replace(/^\/(?=[A-Za-z]:)/, ""), join(root, named)] : [])];

          return files.some(file => {
            const place = existsSync(file) && privateOf(file);
            return !!place && (!place.module || queried);
          });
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

          const calling = !owned && !!privacy && request.method === "POST";

          if (privatePath(request)) return await send(res, new Response("Not found.", { status: 404 }));
          if (owned || calling) refresh();

          let broken: string | undefined;
          const serverRouting = serverRoutingOf();
          const called =
            calling &&
            (await serverRouting.table().then(
              table => !(broken = refusal(table, request)) && isCall(serverRouting, request),
              error => ((broken = names([...(lastTable?.paths.values() ?? [])].flat(), request) ? (error as Error).message : undefined), false),
            ));

          if (broken) return await send(res, Response.json({ message: stripVTControlCharacters(broken) }, { status: 500 }));
          if (!called && (owned ? stubbed(request) : skipped(request))) return next();
          if (!owned && !calling) refresh();
          await inTurn(renew);
          const settings = await api.config();

          if (!owned && !called && !settings.handle) return next();

          let fell: { request: Request; error?: unknown } | undefined;

          const assets = {
            async fetch(forward: Request) {
              const { pathname, search } = new URL(forward.url);
              const file = server.config.publicDir && staticFile(server.config.publicDir, pathname);
              const navigation = paged && (forward.method === "GET" || forward.method === "HEAD") && !!forward.headers.get("accept")?.includes("text/html");

              if (file) return file;

              if (navigation)
                try {
                  return await opened(pathname + search, pathname);
                } catch (error) {
                  fell = { request: forward, error };
                }

              fell ??= { request: forward };

              return new Response(null, { status: 404, headers: { [FELL]: "1" } });
            },
          };

          const app = compose(settings, { api: existsSync(apiDir) ? routing : undefined, server: project.appDir ? serverRouting : undefined, dev: true });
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

          if (!file && (!paged || req.method !== "GET" || !req.headers.accept?.includes("text/html"))) return next();

          try {
            await send(res, file || (await opened(req.originalUrl!, new URL(req.originalUrl!, "http://x").pathname)));
          } catch (error) {
            next(error);
          }
        });
      };
    },
  };

  const worker: Plugin = { name: "expressive:worker", enforce: "pre", resolveId: self.resolveId, load(id, options) {
      if (id === callId && project.appDir) return WORKER_CALL;

      return (self.load as Function).call(this, id, options);
    }, transform: self.transform, moduleParsed: self.moduleParsed, generateBundle: {
      order: "post",
      handler(_options, bundle) {
        render(bundle);
        audit(this, bundle);
      },
    } };

  /** Reads what a plugin's page imports once it is compiled - `resolveId` records it. */
  const compiled: Plugin = {
    name: "expressive:compiled",
    apply: "serve",
    enforce: "post",
    async transform(code, id, options) {
      if (options?.ssr || !types.has(extname(id))) return;

      const fresh = reads.get(this)!;

      try {
        await Promise.all([...importsOf(`${id}.js`, code).keys()].map(spec => this.resolve(spec, id, { custom: { [READ]: fresh } })));
      } finally {
        finish(id, fresh);
      }
    },
  };

  return [self, compiled];
}

/** The `custom` resolve option holding the read an import is for. */
const READ = "expressive:read";

const SERVER_ONLY = "a (name) route serves HTTP on the server, so the client imports nothing from it; import calls from a plain module.";

function watchRoutes(server: ViteDevServer, project: Project, routesId: string, stale: () => Promise<boolean>, changed: () => void) {
  const { appDir } = project;
  const inside = (file: string) => !!appDir && (file === appDir || file.startsWith(appDir + sep));

  if (appDir) server.watcher.add(appDir);

  const reload = () => {
    const mod = server.moduleGraph.getModuleById(routesId);
    if (mod) server.moduleGraph.invalidateModule(mod);
    server.ws.send({ type: "full-reload" });
  };

  const moved = (file: string, event: string) => {
    if (!inside(file)) return;

    changed();
    if (event != "unlink" || !server.environments[ROUTES_ENV].moduleGraph.getModulesByFile(normalizePath(file))?.size) reload();
  };

  for (const event of ["add", "unlink", "addDir", "unlinkDir"]) server.watcher.on(event, (file: string) => moved(file, event));

  return async (file: string, affected: boolean) => {
    if (!affected && !inside(file)) return;

    changed();

    try {
      if (await stale()) reload();
    } catch (error) {
      server.config.logger.error(`${error}`);
    }
  };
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

/** What the source `code` of a client module takes from each specifier, `type` imports left out - `"*"` for all of it: a namespace, `export *` or a dynamic import. */
function importsOf(file: string, code: string): Map<string, string[] | "*"> {
  const found = new Map<string, string[] | "*">();
  const take = (spec: string, names: string[] | "*") => {
    const had = found.get(spec) ?? [];
    found.set(spec, had === "*" || names === "*" ? "*" : [...had, ...names]);
  };

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node != "object") return;

    const { type, source } = node as { type?: string; source?: { type: string; value: unknown } };

    if (type === "ImportExpression" && source?.type === "Literal" && typeof source.value == "string") take(source.value, "*");

    for (const value of Object.values(node)) if (value && typeof value == "object") walk(value);
  };

  for (const node of parseSync(file, code).program.body) {
    if (node.type === "ImportDeclaration") {
      if (node.importKind !== "type")
        take(node.source.value, node.specifiers.some(one => one.type === "ImportNamespaceSpecifier") ? "*" : node.specifiers.flatMap(one => (one.type !== "ImportSpecifier" ? ["default"] : one.importKind === "type" ? [] : [nameOf(one.imported)])));
    } else if (node.type === "ExportAllDeclaration") {
      if (node.exportKind !== "type") take(node.source.value, "*");
    } else if (node.type === "ExportNamedDeclaration" && node.source) {
      if (node.exportKind !== "type") take(node.source.value, node.specifiers.flatMap(one => (one.exportKind === "type" ? [] : [nameOf(one.local)])));
    } else walk(node);
  }

  return found;
}

/** The names a script that doesn't parse appears to export, read from its text. */
function exportedNames(file: string) {
  return [...readFileSync(file, "utf8").matchAll(/\bexport\s+(?:async\s+)?(?:function\s*\*?|const|let|var)\s*([\p{L}_$][\p{L}\p{N}_$]*)/gu)].map(([, name]) => name);
}

const nameOf = (node: { type: string; name?: string; value?: unknown }) => (node.type === "Identifier" ? node.name! : String(node.value));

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

const serverSources = (server: ViteDevServer) => sourcesOf(async (spec, importer) => (await server.environments.ssr.pluginContainer.resolveId(spec, importer))?.id.split("?")[0]);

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

const STUB = ["t", "v", "import"];

const VITE_INLINE_LIMIT = 4096;

const fileOf = (id: string) => id.split("?")[0];

/** A text's hash, read the same with or without a byte order mark or CRLF line ends. */
const digest = (text: string) => createHash("sha256").update(normal(text)).digest("hex");

const normal = (text: string) => text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

/** What each base64 payload in a text holds - every run of the alphabet after a `;base64,`. */
function inlined(text: string): string[] {
  const found: string[] = [];
  let end = 0;

  for (let at = text.indexOf(";base64,"); at >= 0; at = text.indexOf(";base64,", end)) {
    const start = at + 8;

    end = start;
    while (end < text.length && BASE64[text.charCodeAt(end)]) end++;
    for (let pad = 0; pad < 2 && text.charCodeAt(end) === 61; pad++) end++;

    found.push(Buffer.from(text.slice(start, end), "base64").toString("utf8"));
  }

  return found;
}

const BASE64 = Array.from({ length: 128 }, (_, code) => /[A-Za-z0-9+/]/.test(String.fromCharCode(code)));

/** Every script file below a folder, following links to files and folders - but none back into a folder above - past dangling ones. */
function scriptsIn(dir: string, above: string[] = []): string[] {
  const chain = descend(dir, above);

  return !chain ? [] : entriesOf(dir).flatMap(({ entry, full, isDir }) => (isDir ? scriptsIn(full, chain) : isScript(entry) ? [full] : []));
}

const UTF8 = new TextDecoder("utf-8", { fatal: true });

/** Bytes read as UTF-8 text - `undefined` for binary. */
const textOf = (bytes: Uint8Array) => {
  try {
    return UTF8.decode(bytes);
  } catch {
    return;
  }
};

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
