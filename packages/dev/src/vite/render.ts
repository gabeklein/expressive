import { rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

import { prerenderBuild, type BuildOptions } from "./build";
import type { Kept } from "./modules";

export interface Page {
  html: string;
  css: string;
  head: string;
  path: string;
  files?: string[];
}

export interface Renderer {
  paths(): Promise<string[]>;
  render(path: string): Promise<Page | "decided" | "unmatched" | null>;
  close(): void;
}

/** Where `@expressive/jsx` lists its loaded copies. Reading routes loaded one, which renders nothing. */
const COPIES = Symbol.for("@expressive/jsx");

/** Bundle the app for Node with client transforms - remote modules stay call stubs - and render pages from it. */
export async function launch(root: string, options: BuildOptions = {}, kept?: Kept): Promise<Renderer> {
  const outDir = join(root, "dist", ".prerender");
  const close = () => rmSync(outDir, { recursive: true, force: true });

  try {
    await build(prerenderBuild(root, outDir, options, kept));

    const url = pathToFileURL(join(outDir, "prerender.js"));
    url.search = String(Date.now());

    delete (globalThis as { [COPIES]?: string[] })[COPIES];

    const { default: render, paths } = await import(url.href);

    return { paths, render, close };
  } catch (error) {
    close();
    throw error;
  }
}
