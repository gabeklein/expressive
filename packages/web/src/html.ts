import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

import { MAIN, indexHtml } from "./shell";

/** The document of the project at `root`: its own `index.html`, completed, else the default one. */
export function documentOf(root: string): string {
  const file = join(root, "index.html");

  return indexHtml(existsSync(file) ? readFileSync(file, "utf8") : undefined);
}

const DOM = ["@expressive/dom", "@expressive/dom/jsx-runtime", "@expressive/dom/jsx-dev-runtime"];

/** Makes `index.html` the client's input, a virtual one if the project has none, and pre-bundles the renderer. */
export function html(): Plugin {
  let root: string;
  let file: string | undefined;

  const missing = (id: string) => id === file && !existsSync(id);

  return {
    name: "expressive:html",
    enforce: "pre",

    config(config) {
      const options = config.build?.rollupOptions;
      const swap = (input: unknown) => (input === MAIN ? file! : input);

      if (![options?.input].flat().includes(MAIN)) return;

      root = config.root!;
      file = join(root, "index.html");
      options!.input = (Array.isArray(options!.input) ? options!.input.map(swap) : swap(options!.input)) as string | string[];

      return { optimizeDeps: { include: DOM.map(dep => `@expressive/web > ${dep}`) } };
    },

    resolveId(id) {
      if (missing(id)) return id;
    },

    load(id) {
      if (missing(id)) return documentOf(root);
    },

    transformIndexHtml: { order: "pre", handler: html => indexHtml(html) },
  };
}
