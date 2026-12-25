import { realpathSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { normalizePath } from "vite";

import type { Sources } from "@expressive/rpc/vite";

import { callScan, type RouteScan } from "./api";
import { isScript, isServer, skipped, UNDERSCORE } from "./names";
import { scanExports } from "./scan";

/** A style file's name. */
export const STYLE = /\.(css|scss|sass|less|styl|stylus|pcss|postcss|sss)$/;

/** Plugin route types, by extension. */
type Types = { has(ext: string): boolean };

/** Whether a `_` file is a partial to import, no server module - a style, or a plugin's page type that is no script. */
export const partial = (file: string, types?: Types) => STYLE.test(file) || (!isScript(file) && !!types?.has(extname(file)));

/** Where `file` sits among `app/`'s `_` entries: the folder owning it, and whether it is a `_` module - a `_` script directly in it - or other server code, such as a test or a file in a `_` folder generation refuses; `undefined` outside them. */
export function privateOf(appDir: string, file: string, types?: Types): { owner: string; module: boolean } | undefined {
  const app = normalizePath(appDir);
  const path = normalizePath(file);

  if (!path.startsWith(app + "/")) return;

  const parts = path.slice(app.length + 1).split("/");
  const at = parts.findIndex((part, index) => UNDERSCORE.test(part) && !(index === parts.length - 1 && partial(part, types)));

  if (at < 0) return;

  const owner = [app, ...parts.slice(0, at)].join("/");
  const module = at === parts.length - 1 && isServer(parts[at]) && !skipped(parts[at], false);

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
export function canonical(appDir: string, types?: Types) {
  const app = normalizePath(appDir);
  let at: string | undefined;

  const logical = (file: string) => {
    const path = normalizePath(file);

    if (!path.startsWith("/") && !/^[A-Za-z]:\//.test(path)) return path;

    const found = real(path);
    const inside = (at ??= real(appDir)) && found && (found === at || found.startsWith(at + "/"));

    return inside ? app + found.slice(at!.length) : (found ?? path);
  };

  return { logical, of: (file: string) => privateOf(appDir, logical(file), types), written: (file: string) => privateOf(appDir, join(logical(dirname(file)), basename(file)), types) };
}

/** A `_` module's calls and error classes - its default is its gate, never a call. */
export async function scanServer(file: string, source: string, sources: Sources, owned: (file: string) => boolean): Promise<RouteScan> {
  const { exports } = await scanExports(source, file);

  return callScan(file, source, sources, owned, exports, key => key !== "default", []);
}
