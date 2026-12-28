import { flag } from "@expressive/cli";
import type { PluginOption } from "vite";

import { Platform, type Built } from "../platform";
import { html } from "./html";

/** The browser: an HTML page rendered by `@expressive/dom`. */
export class Browser extends Platform {
  static help = "Browser options";

  name = "@expressive/dev";

  html = flag({ default: true, help: "skip prerendering static pages in a build - every page renders in the browser" });

  #document?: (url: string) => Promise<string>;

  /** The plugin giving Vite its `index.html`, which `page` serves. */
  document() {
    return html(document => (this.#document = document));
  }

  plugins(): PluginOption[] {
    return [this.document(), import("@expressive/dom/vite").then(({ default: hot }) => hot())];
  }

  async page(url: string) {
    return new Response(await this.#document!(url), { headers: { "content-type": "text/html" } });
  }

  async built({ dir, pages }: Built) {
    if (this.html) await (await import("./prerender")).prerender(dir, pages);
  }
}
