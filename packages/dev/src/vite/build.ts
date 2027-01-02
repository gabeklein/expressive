import { existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

import { register } from "@expressive/env";
import { env } from "@expressive/env/vite";
import { build as bundle, type InlineConfig } from "vite";

import { nodeMode, pickup, viteConfigFile } from "./config";
import type { Kept } from "./modules";
import type { Platform } from "../platform";
import type { Renderer } from "./render";
import { command } from "./plugin";
import { hasPages, resolveProject } from "./project";

export interface BuildOptions {
  /** Unminified client output with stable filenames and no sourcemaps. */
  pretty?: boolean;
  /** Default true; false builds in memory. */
  write?: boolean;
  /** Default true; false skips copying `.env` files into `process.env` - during the build and at the built server's boot. `env` reads them either way. */
  env?: boolean;
  /** Default true; false skips `dist/openapi.json`, which describes the routes in `api/`. A project without routes, or without `typescript`, gets none. */
  spec?: boolean;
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

/**
 * `expressive dev build` - the client into `dist/client`, the server into `dist/server/index.js` from `server.ts` if present, then `dist/openapi.json`.
 *
 * A project with pages needs a `platform`, whose `built` then finishes them, unless `write` is false. Unstable, as `Platform` is.
 */
export async function runBuild(root = process.cwd(), options: BuildOptions = {}, platform?: Platform): Promise<void> {
  await build(root, options, platform);
}

/** Resolves whether the build is finished - not where a Vite config has it watch. */
export async function build(root: string, options: BuildOptions, platform?: Platform): Promise<boolean> {
  if (options.env !== false) register();

  const kept: Kept = [];

  const client = await bundle(clientBuild(root, options, kept, platform));
  const server = await bundle(serverBuild(root, options, kept, platform));
  const done = !("close" in client || "close" in server);

  if (options.write !== false && options.spec !== false) await spec(root);
  if (options.write === false || !platform?.built || !hasPages(resolveProject(root))) return done;

  let launched: Promise<Renderer> | undefined;
  const renderer = () => (launched ??= import("./render").then(({ launch }) => launch(root, options, kept, platform)));

  try {
    await platform.built({
      dir: resolve(root, "dist", "client"),
      async document() {
        return (await renderer()).document();
      },
      async *pages() {
        yield* (await import("./prerender")).prerender(await renderer());
      },
    });
  } finally {
    await launched?.then(({ close }) => close(), () => {});
  }

  return done;
}

/** Write `dist/openapi.json`. A document that can't be made warns, as the build is good without it. */
async function spec(root: string) {
  const file = resolve(root, "dist", "openapi.json");

  rmSync(file, { force: true });

  try {
    const { writeSpec } = await import("../openapi/project");
    const open = await writeSpec(root, file);

    if (open) console.log(`Wrote dist/openapi.json.${open.length ? ` It leaves ${open.length} open - expressive dev build spec lists them.` : ""}`);
  } catch (error) {
    console.warn(`No dist/openapi.json, and --no-spec skips it: ${(error as Error).message}`);
  }
}
