import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin } from "vite";

const VITE_CONFIGS = ["vite.config.ts", "vite.config.js", "vite.config.mts", "vite.config.mjs"];
const PICKUP = ["@expressive/mdx/vite"];

export function viteConfigFile(root: string): string | false {
  const found = VITE_CONFIGS.map(name => join(root, name)).find(existsSync);
  return found ?? false;
}

export function nodeMode(): string | undefined {
  return process.env.NODE_ENV || undefined;
}

/** Plugins the project installed but has no Vite config to add - each package's default export, called bare. */
export async function pickup(root: string): Promise<Plugin[]> {
  if (viteConfigFile(root)) return [];

  const require = createRequire(join(root, "package.json"));
  const found: string[] = [];

  for (const id of PICKUP)
    try {
      found.push(require.resolve(id));
    } catch {}

  return Promise.all(found.map(async file => (await import(pathToFileURL(file).href)).default()));
}
