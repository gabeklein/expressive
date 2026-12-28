import { flag } from "@expressive/cli";
import type { Plugin, PluginOption, ViteDevServer } from "vite";

import { Platform, type Built } from "../platform";
import { documentOf, html } from "./html";

/** The browser: an HTML page rendered by `@expressive/dom`. */
export class Browser extends Platform {
  static help = "Browser options";

  name = "@expressive/dev";

  html = flag({ default: true, help: "skip prerendering static pages in a build - every page renders in the browser" });

  #server?: ViteDevServer;

  /** Makes `index.html` the client's input, and keeps the dev server for `page`. */
  htmlPlugin(): Plugin {
    return { ...html(), configureServer: server => () => void (this.#server = server) };
  }

  plugins(): PluginOption[] {
    return [this.htmlPlugin(), import("@expressive/dom/vite").then(({ default: hot }) => hot())];
  }

  async page(url: string) {
    const server = this.#server!;
    const html = await server.transformIndexHtml("/index.html", documentOf(server.config.root), url);

    return new Response(html, { headers: { "content-type": "text/html" } });
  }

  async built({ dir, pages }: Built) {
    if (this.html) await (await import("./prerender")).prerender(dir, pages);
  }
}
