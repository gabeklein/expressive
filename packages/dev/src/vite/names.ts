import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

const OLD = /^\(.*\)$|^\[.*\]$/;

/** Whether an entry under `app/` or `api/` is left out of routing - private with `_`, a test, or a declaration file. */
export const unrouted = (entry: string, dir: boolean) => entry.startsWith("_") || (!dir && SKIP.test(entry));

const rawOf = (entry: string, dir: boolean) => (dir ? entry : basename(entry, extname(entry)));

/** What is wrong with an entry's name - for a parenthesised or bracketed one, what it became. */
export function renamed(entry: string, dir: boolean, api: boolean): string | undefined {
  const ext = dir ? "/" : extname(entry);
  const raw = rawOf(entry, dir);
  const plain = /^\((.+)\)$/.exec(raw)?.[1];
  const param = /^\[(.+)\]$/.exec(raw)?.[1];

  if (plain && !OLD.test(plain) && !/^[:*]/.test(plain)) return `a plain name is a route now - rename it ${plain}${ext}`;
  if (param === "...") return api
    ? "[...] is gone - a module's default answers its path and everything below it, so export default from a module named for the folder, or declare a rest param: export const Params = { path: [] as string[] }."
    : "[...] is gone - declare a rest param on a page named for the folder: export const Params = { path: [] as string[] }, or let the folder's Catch answer unmatched paths.";
  if (param) return `[${param}] is gone - declare the param on the route above, in a module named for the folder or the folder's index: export const Params = { ${param.replace(/^\.\.\./, "")}: "" }.`;
  if (OLD.test(raw)) return "parens and brackets are gone - give it a plain name.";
  if (/^[:*]/.test(raw)) return "a name starting with : or * reads as a param - declare a Params export instead.";
}

/** Whether the project under `root` still has a parenthesised or bracketed name in `app/` or `api/`. */
export function legacy(root: string): boolean {
  return ["app", "api"].some(dir => existsSync(join(root, dir)) && (function walk(folder: string): boolean {
    return readdirSync(folder).some(entry => {
      const dir = statSync(join(folder, entry)).isDirectory();

      return !unrouted(entry, dir) && (OLD.test(rawOf(entry, dir)) || (dir && walk(join(folder, entry))));
    });
  })(join(root, dir)));
}

/** A bare file that the old names left out of routing, and plain names make a route. */
export const changed = (name: string, url: string) =>
  `${name}: a plain name is a route now, so it would serve ${url} - rename it ${name.replace(/([^/]+)$/, "_$1")} to keep it private, or keep the name to confirm the route once no (name) or [name] files remain.`;
