import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { loadConfigFromFile, loadEnv, mergeConfig, normalizePath, runnerImport, type InlineConfig, type Plugin, type PluginOption, type EnvironmentModuleGraph, type Rollup, type UserConfig } from "vite";
import type { ModuleRunner } from "vite/module-runner";

import { isClass, moduleOf } from "@expressive/rpc/vite";

import { pickup, viteConfigFile } from "./config";
import { forwardsOf } from "./api";
import { canonical, STYLE } from "./private";
import { extendsRoute, MEMBERS, type Loaded, type Modules, type RouteTypes } from "./routes";
import { scanExports } from "./scan";

/** The dev server environment route modules load in for generation - the app's config, with server code stubbed. */
export const ROUTES_ENV = "expressive_routes";

/**
 * Packages every importer takes from the app, for `resolve.dedupe`.
 *
 * Compiling adds imports of the platform's JSX, and in dev of mvc, to source of a package which may have neither.
 * Vite looks for these from the app's root alone, so mvc is left out where the root doesn't reach it.
 */
export function appOwned(root: string, platform: string) {
  const holds = (dir: string): boolean => existsSync(join(dir, "node_modules/@expressive/mvc/package.json")) || (dir !== dirname(dir) && holds(dirname(dir)));

  return holds(root) ? [platform, "@expressive/mvc"] : [platform];
}

/** The manifest of the `@expressive/rpc` which code in `dir` imports. */
function rpcFrom(dir: string): string | undefined {
  const file = join(dir, "node_modules/@expressive/rpc/package.json");

  return existsSync(file) ? realpathSync(file) : dir === dirname(dir) ? undefined : rpcFrom(dirname(dir));
}

/** Where `file` imports another copy of `@expressive/rpc` than this package runs, both versions and what to say of them. */
export function splitRpc(root: string, owner: string, file: string) {
  const [theirs, ours] = [file, fileURLToPath(import.meta.url)].map(from => rpcFrom(dirname(from)));

  if (!theirs || theirs === ours) return;

  const [found, used] = [theirs, ours!].map(manifest => JSON.parse(readFileSync(manifest, "utf8")).version as string);
  const [importer, app, own] = [file, dirname(theirs), dirname(ours!)].map(path => relative(root, path));

  return { found, used, text: `${importer} imports @expressive/rpc ${found} (${app}), but ${owner} runs on ${used} (${own})` };
}

const ENTRY = "expressive:route-modules";
const CALLS = "\0expressive:call:";
const SHEET = "\0expressive:sheet";
const COMPONENT = "expressive:component";
const ROUTE = "expressive:route";
export const SCRIPT = /\.[cm]?[jt]sx?$/;

const BLANK = `const Blank = new Proxy(Error, {
  get(target, key, type) {
    if (typeof key != "string" || key in target || key == "then" || key == "toJSON") return Reflect.get(target, key);

    const early = () => new Error(\`\${type.name}.\${key} is read at generation, where a server module's class is blank - read it, or await a Query on the class, from a method.\`);

    throw Object.defineProperty(early(), "then", { value: (_, reject) => reject(early()) });
  },
});
`;

/**
 * What a route module imports that generation must not run: `api/` modules, `app/`'s `_` files and the built server app load empty
 * but for a blank class per class one exports by name, or re-exports from another, which a route may extend - what reading any other static throws is thenable, so a `Query` waits on it,
 * and stylesheets as a CSS module whose classes read as their own names.
 */
export function stubbed(root: string, name: string, types?: RouteTypes) {
  const built = ["@expressive/dev", name].flatMap(from => [`${from}/fetch`, `${from}/node`, `${from}/openapi`]);
  const dirs = [root, realpathSync(root)].map(dir => normalizePath(join(dir, "api")) + "/");
  const app = canonical(join(root, "app"), types);
  const api = (id: string) => dirs.some(dir => id.startsWith(dir)) || !!app.of(id);

  return {
    async resolveId(context: Pick<Rollup.PluginContext, "resolve">, id: string, importer?: string) {
      if (id === COMPONENT || id === ROUTE) return "\0" + id;
      if (built.includes(id)) return CALLS + id;
      if (STYLE.test(id.split("?")[0])) return SHEET;

      const from = importer && fileOf(importer);
      const resolved = await context.resolve(id, from, { skipSelf: true });

      if (resolved && api(resolved.id)) return stubOf(resolved.id.split("?")[0]);
    },
    async load(context: Pick<Rollup.PluginContext, "resolve">, id: string) {
      const served = async (from: string, file: string) => {
        const found = await context.resolve(from, file, { skipSelf: true });

        return !!found && api(found.id);
      };

      if (id === "\0" + COMPONENT) return 'export { Component } from "@expressive/mvc";\n';
      if (id === "\0" + ROUTE) return `export { Route } from ${JSON.stringify(name)};\n`;
      if (id.startsWith(CALLS) || api(id.split("?")[0])) return `${await blanks(id, served)}export {};\nexport default undefined;\n`;
      if (id === SHEET) return 'export default new Proxy({}, { get: (_, key) => (typeof key == "string" ? key : undefined) });\n';
    },
  };
}

/** The id generation loads server module `file` under, where a route imports it. */
export const stubOf = (file: string) => `${CALLS}${file}.js`;

const fileOf = (id: string) => (id.startsWith(CALLS) ? id.slice(CALLS.length).replace(/\.js$/, "") : id).split("?")[0];

async function blanks(id: string, api: (from: string, file: string) => Promise<boolean>) {
  const file = fileOf(id);

  if (!SCRIPT.test(file) || !existsSync(file)) return "";

  const source = readFileSync(file, "utf8");
  const { exports } = moduleOf(file, source);
  const classes = [...exports].filter(([name, value]) => name !== "default" && isClass(value));

  const forwards = await Promise.all(
    forwardsOf(file, source).map(async ({ name, take, from }) => {
      const as = name === undefined ? "" : ` as ${JSON.stringify(name)}`;

      return (await api(from, file)) ? `export ${take === "*" ? `*${as}` : `{ ${JSON.stringify(take)}${as} }`} from ${JSON.stringify(from)};\n` : "";
    }),
  );

  return forwards.join("") + (classes.length ? BLANK : "") + classes.map(([name], i) => `const blank${i} = { ${JSON.stringify(name)}: class extends Blank {} }[${JSON.stringify(name)}];\nexport { blank${i} as ${JSON.stringify(name)} };\n`).join("");
}

const modules = (load: Modules["load"], name: string, types?: RouteTypes): Modules => ({
  name,
  types,
  exports: async (source, path) => (await scanExports(source, path)).exports,
  load,
});

/** Route modules read in the dev server's routes environment - the app's plugins, `define` and mode, and Vite's module cache, dropped after a module fails. */
export function devModules(runner: ModuleRunner, graph: Pick<EnvironmentModuleGraph, "invalidateAll">, name: string, types?: RouteTypes): Modules {
  return modules(async files => {
    const read = (id: string, name: string) => runner.import(id).then(found => found[name], () => undefined);
    const Component = await read(COMPONENT, "Component");
    const component = (value: unknown) => !!Component && typeof value == "function" && value.prototype instanceof Component;
    const loaded: Loaded[] = await Promise.all(files.map(file => runner.import(file).then(module => ({ module, component: component(module.default) }), error => ({ error }))));
    const routes = loaded.filter(each => "module" in each && extendsRoute(each.module.default));

    if (routes.length) {
      const route = await read(ROUTE, "Route");

      for (const each of routes) Object.assign(each, { route });
    }

    if (loaded.some(each => "error" in each)) {
      runner.clearCache();
      graph.invalidateAll();
    }

    return loaded;
  }, name, types);
}

/** One load of route modules: what it ran under, when it began, and the files it evaluated. */
interface Batch {
  under: unknown;
  at: number;
  loaded: Map<string, Loaded>;
  evaluated: string[];
}

/** Loads the later reads of one build can use. */
export type Kept = Batch[];

const unchanged = ({ at, evaluated }: Batch) => evaluated.every(file => (statSync(file, { throwIfNoEntry: false })?.ctimeMs ?? Infinity) < at);

/**
 * Route modules read through Vite's module runner where no dev server runs - under the app's `vite.config` and `mode`,
 * without the host's own plugins, JSX on the platform's, and server code stubbed.
 *
 * A load in `kept` serves again until a file it evaluated changes. One where a module failed isn't kept.
 */
export function routeModules(root: string, name: string, { resolve, mode }: Pick<UserConfig, "resolve" | "mode"> = {}, types?: RouteTypes, kept: Kept = [], given?: () => PluginOption[]): Modules {
  const stubs = stubbed(root, name, types);
  const under = { root, resolve, mode, types: [...(types?.keys() ?? [])] };

  const load = async (files: string[]) => {
    const plugin: Plugin = {
      name: "expressive:route-modules",
      enforce: "pre",
      resolveId(id, importer) {
        return id === ENTRY ? "\0" + ENTRY : stubs.resolveId(this, id, importer);
      },
      load(id) {
        if (id !== "\0" + ENTRY) return stubs.load(this, id);

        return [
          'const Component = await import("@expressive/mvc").then(mvc => mvc.Component, () => undefined);',
          "const component = value => !!Component && typeof value == \"function\" && value.prototype instanceof Component;",
          `const loaded = await Promise.all([${files.map(file => `import(${JSON.stringify(file)}).then(module => ({ module, component: component(module.default) }), error => ({ error }))`).join(", ")}]);`,
          `const routes = loaded.filter(({ module }) => typeof module?.default == "function" && ${JSON.stringify(MEMBERS)}.every(key => key in (module.default.prototype ?? {})));`,
          `const route = routes.length ? await import(${JSON.stringify(name)}).then(platform => platform.Route, () => undefined) : undefined;`,
          "for (const each of routes) each.route = route;",
          "export default loaded;",
          "",
        ].join("\n");
      },
    };

    const app = await appConfig(root, mode, given?.());
    const env = app.envDir === false ? {} : loadEnv(mode ?? "production", resolvePath(root, app.envDir ?? ""), app.envPrefix);
    const config = mergeConfig(app, {
      root,
      mode,
      define: Object.fromEntries(Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)])),
      configFile: false,
      logLevel: "silent",
      resolve: { ...resolve, dedupe: [...(resolve?.dedupe ?? []), ...appOwned(root, name)] },
      oxc: { jsx: { runtime: "automatic", importSource: name } },
      plugins: [plugin],
    } satisfies InlineConfig);

    return runnerImport<{ default: Loaded[] }>(ENTRY, config);
  };

  return modules(async files => {
    const usable = kept.filter(batch => isDeepStrictEqual(batch.under, under) && unchanged(batch));
    const loaded = new Map(usable.flatMap(batch => [...batch.loaded]));
    const missing = files.filter(file => !loaded.has(file));

    kept.splice(0, kept.length, ...usable);

    if (missing.length) {
      const at = Date.now();
      const { module, dependencies } = await load(missing);
      const batch = { under, at, loaded: new Map(missing.map((file, i) => [file, module.default[i]])), evaluated: dependencies.filter(file => existsSync(file)) };

      if (!module.default.some(each => "error" in each)) kept.push(batch);
      for (const [file, each] of batch.loaded) loaded.set(file, each);
    }

    return files.map(file => loaded.get(file)!);
  }, name, types);
}

/** The app's `vite.config`, as a build reads it, with the plugins `given` by the command, less the host's own and those a build doesn't apply - the rest applied at generation without their build-end hooks. */
async function appConfig(root: string, mode = "production", given?: PluginOption[]): Promise<UserConfig> {
  const file = viteConfigFile(root);
  const env = { command: "build", mode, isSsrBuild: false, isPreview: false } as const;
  const loaded = file && (await loadConfigFromFile(env, file, root, "silent"));

  const { plugins: own = await pickup(root), ...rest } = loaded ? loaded.config : {};
  const config = { ...rest, plugins: [...own, ...(given ?? [])] };
  const applies = ({ name, apply }: Plugin) => (typeof apply == "function" ? apply(config, env) : apply !== "serve") && name !== "expressive";
  const plugins = (await flat(config.plugins)).filter(applies).map(plugin => altered(plugin, { apply: undefined, buildEnd: undefined, closeBundle: undefined }));

  return { ...config, plugins };
}

/** A copy of `plugin` with `change`, keeping what it inherits. */
export const altered = <T extends Plugin>(plugin: T, change: Partial<Plugin>): T => Object.assign(Object.create(Object.getPrototypeOf(plugin)), plugin, change);

async function flat(options: PluginOption[]): Promise<Plugin[]> {
  const out: Plugin[] = [];

  for (const option of await Promise.all(options)) {
    if (Array.isArray(option)) out.push(...(await flat(option)));
    else if (option) out.push(option as Plugin);
  }

  return out;
}
