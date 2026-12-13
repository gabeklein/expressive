import { realpathSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { normalizePath } from "vite";

import type { Sources } from "@expressive/rpc/vite";

import { callScan, type RouteScan } from "./api";
import { scanExports } from "./scan";

const SCRIPT = new Set([".ts", ".tsx", ".js", ".jsx"]);

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

const UNDERSCORE = /^_(?!_)/;

/** A style file's name - a `_name.scss` partial is no server module. */
export const STYLE = /\.(css|scss|sass|less|styl|stylus|pcss|postcss|sss)$/;

/** Where `file` sits among `app/`'s `_` entries: the folder owning it, and whether it is a `_` module or a helper - `undefined` outside them. */
export function privateOf(appDir: string, file: string): { owner: string; module: boolean } | undefined {
  const app = normalizePath(appDir);
  const path = normalizePath(file);

  if (!path.startsWith(app + "/")) return;

  const parts = path.slice(app.length + 1).split("/");
  const at = parts.findIndex((part, index) => UNDERSCORE.test(part) && !(index === parts.length - 1 && STYLE.test(part)));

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

/** `app/`'s files by their real path, in its real case, read as under `appDir` - a path that doesn't resolve read as written; `written` judges a path by its folder's real path and its name as written. */
export function canonical(appDir: string) {
  const app = normalizePath(appDir);
  let at: string | undefined;

  const logical = (file: string) => {
    const path = normalizePath(file);

    if (!path.startsWith("/") && !/^[A-Za-z]:\//.test(path)) return path;

    const found = real(path);
    const inside = (at ??= real(appDir)) && found && (found === at || found.startsWith(at + "/"));

    return inside ? app + found.slice(at!.length) : (found ?? path);
  };

  return { logical, of: (file: string) => privateOf(appDir, logical(file)), written: (file: string) => privateOf(appDir, join(logical(dirname(file)), basename(file))) };
}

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
