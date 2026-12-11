import { realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { runnerImport, type UserConfig } from "vite";

import type { Loaded, Modules } from "./routes";
import { scanExports } from "./scan";

const ENTRY = "expressive:route-modules";
const CALLS = "\0expressive:call:";
const BUILT = /^@expressive\/dev\/(fetch|node)$/;

/**
 * Route modules read through Vite's module runner, as `index.ts` is for a build - resolved with the app's aliases,
 * JSX on `@expressive/dev`, and `api/` modules and the built server app stubbed empty so no server code runs.
 */
export function routeModules(root: string, resolve?: UserConfig["resolve"]): Modules {
  const api = join(realpathSync(root), "api") + sep;

  return {
    exports: async (source, path) => (await scanExports(source, path)).exports,

    async load(files) {
      const { module } = await runnerImport<{ default: Loaded[] }>(ENTRY, {
        root,
        configFile: false,
        logLevel: "silent",
        resolve,
        oxc: { jsx: { runtime: "automatic", importSource: "@expressive/dev" } },
        plugins: [{
          name: "expressive:route-modules",
          enforce: "pre",
          async resolveId(id, importer) {
            if (id === ENTRY) return "\0" + ENTRY;
            if (BUILT.test(id)) return CALLS + id;

            const resolved = await this.resolve(id, importer, { skipSelf: true });

            if (resolved?.id.startsWith(api)) return CALLS + resolved.id;
          },
          load(id) {
            if (id === "\0" + ENTRY)
              return [
                'const Component = await import("@expressive/mvc").then(mvc => mvc.Component, () => undefined);',
                "const component = value => !!Component && typeof value == \"function\" && value.prototype instanceof Component;",
                `export default await Promise.all([${files.map(file => `import(${JSON.stringify(file)}).then(module => ({ module, component: component(module.default) }), error => ({ error }))`).join(", ")}]);`,
                "",
              ].join("\n");
            if (id.startsWith(CALLS)) return "export {};\nexport default undefined;\n";
          },
        }],
      });

      return module.default;
    },
  };
}
