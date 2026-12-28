import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { register } from "@expressive/env";
import { env } from "@expressive/env/vite";
import { build, type InlineConfig } from "vite";

import { nodeMode, pickup, viteConfigFile } from "./config";
import type { Kept } from "./modules";
import type { Platform } from "../platform";
import { command } from "./plugin";
import { hasPages, resolveProject } from "./project";
import { Browser } from "../web";

export interface BuildOptions {
  /** Unminified client output with stable filenames and no sourcemaps. */
  pretty?: boolean;
  /** Default true; false builds in memory. */
  write?: boolean;
  /** Default true; false skips prerendering, leaving every page to the browser. Otherwise each static page renders to `dist/client/<path>/index.html` after the build, keeping the empty shell as `200.html`; skipped when `write` is false, and a failure warns and leaves every page to the browser. */
  html?: boolean;
  /** Default true; false skips copying `.env` files into `process.env` - during the build and at the built server's boot. `env` reads them either way. */
  env?: boolean;
}

/** The host and what a project adds to it, for one build. */
export const plugins = (root: string, { env: dotenv = true }: BuildOptions, kept?: Kept, platform?: Platform) => [...command(dotenv, kept, platform), env(), pickup(root)];

export function clientBuild(root: string, options: BuildOptions = {}, kept?: Kept, platform?: Platform): InlineConfig {
  const { pretty = false, write = true } = options;

  return {
    root,
    mode: nodeMode(),
    configFile: viteConfigFile(root),
    plugins: plugins(root, options, kept, platform),
    build: {
      write,
      outDir: "dist/client",
      minify: !pretty,
      sourcemap: !pretty,
      rollupOptions: pretty
        ? { output: { entryFileNames: "[name].js", chunkFileNames: "[name].js", assetFileNames: "[name].[ext]" } }
        : undefined,
    },
  };
}

export function serverBuild(root: string, options: BuildOptions = {}, kept?: Kept, platform?: Platform): InlineConfig {
  const { write = true } = options;

  return {
    root,
    mode: nodeMode(),
    configFile: viteConfigFile(root),
    plugins: plugins(root, options, kept, platform),
    build: {
      write,
      ssr: existsSync(join(root, "server.ts")) ? "/server.ts" : "/.expressive/server.ts",
      outDir: "dist/server",
      copyPublicDir: false,
      rollupOptions: { output: { entryFileNames: "app.js" } },
    },
  };
}

/** `expressive dev build` - the client into `dist/client`, then the server into `dist/server/index.js` from `server.ts` if present, then any prerendered pages. */
export async function runBuild(root = process.cwd(), { html = true, ...options }: BuildOptions = {}): Promise<void> {
  const browser = Browser.new({ html });

  try {
    await buildApp(root, options, browser);
  } finally {
    browser.set(null);
  }
}

export async function buildApp(root: string, options: BuildOptions, platform: Platform): Promise<void> {
  if (options.env !== false) register();

  const kept: Kept = [];

  await build(clientBuild(root, options, kept, platform));
  await build(serverBuild(root, options, kept, platform));

  if (options.write === false || !hasPages(resolveProject(root))) return;

  await platform.built?.({
    dir: resolve(root, "dist", "client"),
    async *pages() {
      yield* (await import("./prerender")).prerender(root, options, kept, platform);
    },
  });
}
