import { readFileSync } from "node:fs";

import type { FrontEnd } from "../vite/front";
import { ROOT } from "./root";
import { SHELL, bootstrap, ensureBootstrap, prerenderEntry } from "./shell";

/** The browser: an HTML page rendered by `@expressive/dom`, and static pages rendered at build. */
export const web: FrontEnd = {
  root: ROOT,
  shell: SHELL,
  entry: bootstrap,
  prerenderEntry,
  html: ensureBootstrap,

  page(server, url, { htmlPath }) {
    return server.transformIndexHtml("/index.html", htmlPath ? ensureBootstrap(readFileSync(htmlPath, "utf8")) : SHELL, url);
  },

  async finish(root, options, kept) {
    if (options.html === false || options.write === false) return;

    try {
      await (await import("./prerender")).prerender(root, options, kept);
    } catch (error) {
      console.warn(`Prerendering failed - every page renders in the browser: ${(error as Error).message}`);
    }
  },
};
