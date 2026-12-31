import { rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type InlineConfig } from "vite";

import { plugins, type BuildOptions } from "./build";
import { nodeMode, viteConfigFile } from "./config";
import { outline } from "./document";
import type { Kept } from "./modules";
import type { Page, Platform } from "../platform";
import { PRERENDER_ENTRY } from "./project";

export interface Renderer {
  paths(): Promise<string[]>;
  render(path: string): Promise<Page | "decided" | "unmatched" | null>;
  document(): Promise<unknown>;
  close(): void;
}

/** Where `@expressive/jsx` lists its loaded copies. Reading routes loaded one, which renders nothing. */
const COPIES = Symbol.for("@expressive/jsx");

export function prerenderBuild(root: string, outDir: string, options: BuildOptions = {}, kept?: Kept, platform?: Platform): InlineConfig {
  const { pretty = false } = options;

  return {
    root,
    mode: nodeMode(),
    configFile: viteConfigFile(root),
    plugins: plugins(root, options, kept, platform),
    logLevel: "warn",
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      copyPublicDir: false,
      modulePreload: false,
      rollupOptions: {
        input: PRERENDER_ENTRY,
        preserveEntrySignatures: "strict",
        output: { format: "es", entryFileNames: "prerender.mjs", codeSplitting: false, ...(pretty && { assetFileNames: "[name].[ext]" }) },
      },
    },
  };
}

/** Bundle the app for Node with client transforms - remote modules stay call stubs - and render pages from it. */
export async function launch(root: string, options: BuildOptions = {}, kept?: Kept, platform?: Platform): Promise<Renderer> {
  const outDir = join(root, "dist", ".prerender");
  const close = () => rmSync(outDir, { recursive: true, force: true });

  try {
    await build(prerenderBuild(root, outDir, options, kept, platform));

    const url = pathToFileURL(join(outDir, "prerender.mjs"));
    url.search = String(Date.now());

    delete (globalThis as { [COPIES]?: string[] })[COPIES];

    const { default: render, paths, document } = await import(url.href);

    return { paths, render, document: () => outline(document), close };
  } catch (error) {
    close();
    throw error;
  }
}
