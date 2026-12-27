import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { loadConfigFromFile, loadEnv, mergeConfig, normalizePath, runnerImport, type InlineConfig, type Plugin, type PluginOption, type EnvironmentModuleGraph, type Rollup, type UserConfig } from "vite";
import type { ModuleRunner } from "vite/module-runner";

import { isClass, moduleOf } from "@expressive/rpc/vite";

import { viteConfigFile } from "./config";
import { canonical, STYLE } from "./private";
import type { Loaded, Modules } from "./routes";
import { scanExports } from "./scan";

/** The dev server environment route modules load in for generation - the app's config, with server code stubbed. */
export const ROUTES_ENV = "expressive_routes";

const ENTRY = "expressive:route-modules";
const CALLS = "\0expressive:call:";
const BUILT = /^@expressive\/dev\/(fetch|node)$/;
const SHEET = "\0expressive:sheet";
const COMPONENT = "expressive:component";
const SCRIPT = /\.[cm]?[jt]sx?$/;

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
 * but for a blank class per class one exports by name, which a route may extend - what reading any other static throws is thenable, so a `Query` waits on it,
 * and stylesheets as a CSS module whose classes read as their own names.
 */
export function stubbed(root: string) {
  const dirs = [root, realpathSync(root)].map(dir => normalizePath(join(dir, "api")) + "/");
  const app = canonical(join(root, "app"));
  const api = (id: string) => dirs.some(dir => id.startsWith(dir)) || !!app.of(id);

  return {
    async resolveId(context: Pick<Rollup.PluginContext, "resolve">, id: string, importer?: string) {
      if (id === COMPONENT) return "\0" + COMPONENT;
      if (BUILT.test(id)) return CALLS + id;
      if (STYLE.test(id.split("?")[0])) return SHEET;

      const resolved = await context.resolve(id, importer, { skipSelf: true });

      if (resolved && api(resolved.id)) return stubOf(resolved.id.split("?")[0]);
    },
    load(id: string) {
      if (id === "\0" + COMPONENT) return 'export { Component } from "@expressive/mvc";\n';
      if (id.startsWith(CALLS) || api(id.split("?")[0])) return `${blanks(id)}export {};\nexport default undefined;\n`;
      if (id === SHEET) return 'export default new Proxy({}, { get: (_, key) => (typeof key == "string" ? key : undefined) });\n';
    },
  };
}

/** The id generation loads server module `file` under, where a route imports it. */
export const stubOf = (file: string) => `${CALLS}${file}.js`;

function blanks(id: string) {
  const file = (id.startsWith(CALLS) ? id.slice(CALLS.length).replace(/\.js$/, "") : id).split("?")[0];

  if (!SCRIPT.test(file) || !existsSync(file)) return "";

  const { exports } = moduleOf(file, readFileSync(file, "utf8"));
  const classes = [...exports].filter(([name, value]) => name !== "default" && isClass(value));

  return (classes.length ? BLANK : "") + classes.map(([name], i) => `const blank${i} = { ${JSON.stringify(name)}: class extends Blank {} }[${JSON.stringify(name)}];\nexport { blank${i} as ${JSON.stringify(name)} };\n`).join("");
}

const modules = (load: Modules["load"]): Modules => ({
  exports: async (source, path) => (await scanExports(source, path)).exports,
  load,
});

/** Route modules read in the dev server's routes environment - the app's plugins, `define` and mode, and Vite's module cache, dropped after a module fails. */
export function devModules(runner: ModuleRunner, graph: Pick<EnvironmentModuleGraph, "invalidateAll">): Modules {
  return modules(async files => {
    const Component = await runner.import(COMPONENT).then(mvc => mvc.Component, () => undefined);
    const component = (value: unknown) => !!Component && typeof value == "function" && value.prototype instanceof Component;
    const loaded: Loaded[] = await Promise.all(files.map(file => runner.import(file).then(module => ({ module, component: component(module.default) }), error => ({ error }))));

    if (loaded.some(each => "error" in each)) {
      runner.clearCache();
      graph.invalidateAll();
    }

    return loaded;
  });
}

/**
 * Route modules read through Vite's module runner where no dev server runs - under the app's `vite.config` and `mode`,
 * without the host's own plugins, JSX on `@expressive/dev`, and server code stubbed.
 */
export function routeModules(root: string, { resolve, mode }: Pick<UserConfig, "resolve" | "mode"> = {}): Modules {
  const stubs = stubbed(root);

  return modules(async files => {
    const plugin: Plugin = {
      name: "expressive:route-modules",
      enforce: "pre",
      resolveId(id, importer) {
        return id === ENTRY ? "\0" + ENTRY : stubs.resolveId(this, id, importer);
      },
      load(id) {
        if (id !== "\0" + ENTRY) return stubs.load(id);

        return [
          'const Component = await import("@expressive/mvc").then(mvc => mvc.Component, () => undefined);',
          "const component = value => !!Component && typeof value == \"function\" && value.prototype instanceof Component;",
          `export default await Promise.all([${files.map(file => `import(${JSON.stringify(file)}).then(module => ({ module, component: component(module.default) }), error => ({ error }))`).join(", ")}]);`,
          "",
        ].join("\n");
      },
    };

    const app = await appConfig(root, mode);
    const env = app.envDir === false ? {} : loadEnv(mode ?? "production", resolvePath(root, app.envDir ?? ""), app.envPrefix);
    const config = mergeConfig(app, {
      root,
      mode,
      define: Object.fromEntries(Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)])),
      configFile: false,
      logLevel: "silent",
      resolve,
      oxc: { jsx: { runtime: "automatic", importSource: "@expressive/dev" } },
      plugins: [plugin],
    } satisfies InlineConfig);

    return (await runnerImport<{ default: Loaded[] }>(ENTRY, config)).module.default;
  });
}

/** The app's `vite.config`, as a build reads it, less the host's own plugin and those a build doesn't apply - the rest applied at generation without their build-end hooks. */
async function appConfig(root: string, mode = "production"): Promise<UserConfig> {
  const file = viteConfigFile(root);
  const env = { command: "build", mode, isSsrBuild: false, isPreview: false } as const;
  const loaded = file && (await loadConfigFromFile(env, file, root, "silent"));

  if (!loaded) return {};

  const { config } = loaded;
  const applies = ({ name, apply }: Plugin) => name !== "expressive" && (typeof apply == "function" ? apply(config, env) : apply !== "serve");
  const plugins = (await flat(config.plugins)).filter(applies).map(({ apply, buildEnd, closeBundle, ...plugin }) => plugin);

  return { ...config, plugins };
}

async function flat(options: PluginOption[] = []): Promise<Plugin[]> {
  const out: Plugin[] = [];

  for (const option of await Promise.all(options)) {
    if (Array.isArray(option)) out.push(...(await flat(option)));
    else if (option) out.push(option as Plugin);
  }

  return out;
}
