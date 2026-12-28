import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

import { MAIN } from "../vite/project";
import { indexHtml } from "./shell";

/** Makes `index.html` - the project's own, else a virtual one - the client's input, and hands `served` what renders it in dev. */
export function html(served: (document: (url: string) => Promise<string>) => void): Plugin {
  let file: string | undefined;
  let written = false;

  const source = () => indexHtml(written ? readFileSync(file!, "utf8") : undefined);

  return {
    name: "expressive:html",
    enforce: "pre",

    config({ root, build }) {
      const options = build?.rollupOptions;
      const swap = (input: unknown) => (input === MAIN ? file! : input);

      if (![options?.input].flat().includes(MAIN)) return;

      file = join(root!, "index.html");
      written = existsSync(file);
      options!.input = (Array.isArray(options!.input) ? options!.input.map(swap) : swap(options!.input)) as string | string[];
    },

    resolveId(id) {
      if (id === file && !written) return id;
    },

    load(id) {
      if (id === file && !written) return source();
    },

    transformIndexHtml: { order: "pre", handler: html => indexHtml(html) },

    configureServer(server) {
      if (file) served(url => server.transformIndexHtml("/index.html", source(), url));
    },
  };
}
