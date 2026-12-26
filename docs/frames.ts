import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";

import examples from "../examples/vite.config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** The examples as standalone pages on `@expressive/dom`, for a Playground's iframe: `/docs/live/dom.html?page=<path>`. */
export default defineConfig(async env =>
  mergeConfig(await examples({ ...env, mode: "dom" }), {
    root: at("../examples"),
    base: "/docs/live/",
    logLevel: "warn",
    build: {
      outDir: at("public/docs/live"),
      emptyOutDir: true,
      target: "es2022",
      rollupOptions: { input: at("../examples/dom.html") },
    },
  }),
);
