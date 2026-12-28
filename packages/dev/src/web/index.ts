import { flag } from "@expressive/cli";
import type { PluginOption } from "vite";

import { Platform, type Page } from "../platform";
import { indexHtml } from "./shell";

/** The browser: an HTML page rendered by `@expressive/dom`. */
export class Browser extends Platform {
  static help = "Browser options";

  name = "@expressive/dev";

  html = flag({ default: true, help: "skip prerendering static pages in a build - every page renders in the browser" });

  plugins(): PluginOption[] {
    return [import("@expressive/dom/vite").then(({ default: hot }) => hot())];
  }

  document(source?: string, page?: Page) {
    return indexHtml(source, page);
  }

  async built(prerender: () => Promise<void>) {
    if (this.html) await prerender();
  }
}
