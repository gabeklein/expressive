import { readdirSync, realpathSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { normalizePath } from "vite";

import type { Sources } from "@expressive/rpc/vite";

import { callScan, type RouteScan } from "./api";
import { scanExports } from "./scan";

const SCRIPT = new Set([".ts", ".tsx", ".js", ".jsx"]);

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

const UNDERSCORE = /^_(?!_)/;

/** Where `file` sits among `app/`'s `_` entries: the folder owning it, and whether it is a `_` module or a helper - `undefined` outside them. */
export function privateOf(appDir: string, file: string): { owner: string; module: boolean } | undefined {
  const app = normalizePath(appDir);
  const path = normalizePath(file);

  if (!path.startsWith(app + "/")) return;

  const parts = path.slice(app.length + 1).split("/");
  const at = parts.findIndex(part => UNDERSCORE.test(part));

  if (at < 0) return;

  const [entry, below, ...rest] = parts.slice(at);
  const owner = [app, ...parts.slice(0, at)].join("/");
  const module = below === undefined ? SCRIPT.has(extname(entry)) && !SKIP.test(entry) : !rest.length && /^index\.[jt]sx?$/.test(below);

  return { owner, module };
}

/** Whether `importer` may import what `owner` keeps private: it sits in that folder or below. */
export const reaches = (owner: string, importer: string) => normalizePath(importer).startsWith(normalizePath(owner) + "/");

const real = (path: string) => {
  try {
    return normalizePath(realpathSync.native(path));
  } catch {
    return;
  }
};

/**
 * `app/`'s files as the host sees them, whatever path reaches one: its real path, in its real case, mapped back into `app/`
 * through `app/` itself or any folder linked below it.
 */
export function canonical(appDir: string) {
  let links: [string, string][] | undefined;

  const linked = () => {
    if (links) return links;

    const found: [string, string][] = [];
    const seen = new Set<string>();

    (function walk(dir: string) {
      const at = real(dir);

      if (!at || seen.has(at)) return;

      seen.add(at);
      found.push([at, normalizePath(dir)]);

      for (const entry of readdirSync(dir, { withFileTypes: true }))
        if (entry.name !== "node_modules" && (entry.isDirectory() || (entry.isSymbolicLink() && isDir(join(dir, entry.name))))) walk(join(dir, entry.name));
    })(appDir);

    return (links = found.filter(([at, path]) => at !== path || path === normalizePath(appDir)).sort((a, b) => b[0].length - a[0].length));
  };

  const logical = (file: string) => {
    const path = normalizePath(file);

    if (!path.startsWith("/") && !/^[A-Za-z]:\//.test(path)) return path;
    if (path.includes("/node_modules/")) return path;

    const at = real(path) ?? path;
    const link = linked().find(([from]) => at === from || at.startsWith(from + "/"));

    return link ? link[1] + at.slice(link[0].length) : at;
  };

  return {
    logical,
    of: (file: string) => privateOf(appDir, logical(file)),
    reset: () => void (links = undefined),
  };
}

const isDir = (path: string) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** A `_` module's calls and error classes - its default is its gate, never a call. */
export async function scanServer(file: string, source: string, sources: Sources, owned: (file: string) => boolean): Promise<RouteScan> {
  const { exports, classDefault } = await scanExports(source, file);

  return callScan(file, source, sources, owned, exports, key => key !== "default", classDefault ? [GATE] : []);
}

const GATE = "a `_` module's default is its gate - a function, not a class: export default () => { Session.new() }";

/** Throw if a loaded `_` module's default is no function, naming its file. */
export function verifyServer(name: string, exports: Record<string, unknown>): void {
  if ("default" in exports && typeof exports.default != "function") throw new Error(`${name}: \`default\` is not a function - ${GATE}`);
}
