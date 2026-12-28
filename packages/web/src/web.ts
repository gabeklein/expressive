import { flag } from "@expressive/cli";
import { Platform, type Built } from "@expressive/dev/command";
import hot from "@expressive/dom/vite";
import type { PluginOption, ViteDevServer } from "vite";

import { documentOf, html } from "./html";

/** The browser: HTML pages rendered by `@expressive/dom`. */
export class Web extends Platform {
  static help = "Web options";

  name = "@expressive/web";

  html = flag({ default: true, help: "skip prerendering static pages in a build - every page renders in the browser" });

  #server?: ViteDevServer;

  plugins(): PluginOption[] {
    return [{ ...html(), configureServer: server => () => void (this.#server = server) }, hot()];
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
