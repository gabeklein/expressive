import mdx from "@expressive/mdx/vite";
import { defineConfig } from "vite";

import { search } from "./kit/search.vite";
import { remarkPlayground } from "./playground";
import { remarkSize } from "./size";

export default defineConfig({
  build: { assetsDir: "docs-assets" },
  plugins: [mdx({ remarkPlugins: [remarkSize, remarkPlayground] }), search({ dir: "app/(docs)", base: "/docs" })],
  resolve: { dedupe: ["@expressive/dev", "@expressive/dom", "@expressive/mvc", "@expressive/router"] },
});
