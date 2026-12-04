import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

const OLD = /^\(.*\)$|^\[.*\]$/;

/** Extensions a route module may have, in `app/` and `api/`. */
export const MODULE = new Set([".ts", ".tsx", ".js", ".jsx"]);

/** Whether an entry under `app/` or `api/` is left out of routing - private with `_`, a test, or a declaration file. */
export const unrouted = (entry: string, dir: boolean) => entry.startsWith("_") || (!dir && SKIP.test(entry));

const rawOf = (entry: string, dir: boolean) => (dir ? entry : basename(entry, extname(entry)));

/** Whether an entry has a parenthesised or bracketed name. */
export const isOld = (entry: string, dir: boolean) => OLD.test(rawOf(entry, dir));

/** What is wrong with an entry's name - for a parenthesised or bracketed one, what it became. */
export function renamed(entry: string, dir: boolean, api: boolean, top = false): string | undefined {
  const ext = dir ? "/" : extname(entry);
  const raw = rawOf(entry, dir);
  const plain = /^\(([^()[\]]+)\)$/.exec(raw)?.[1];
  const param = /^\[(.+)\]$/.exec(raw)?.[1];
  const spread = param?.startsWith("...");
  const rest = param?.slice(3) || "path";

  if (plain === "index") return `it is the folder's own page - rename it index${ext}`;
  if (plain && !/^[:*]/.test(plain)) return `a plain name is a route now - rename it ${plain}${ext}`;
  if (spread && api) return param === "..."
    ? "[...] is gone - a module's default answers its path and everything below it, so export default from a module named for the folder, or declare a rest param: export const Params = { path: [] as string[] }."
    : `[${param}] is gone - declare a rest param on a module named for the folder: export const Params = { ${rest}: [] as string[] }.`;
  if (spread) return `[${param}] is gone - declare a rest param on the folder's index, the root's too: export const Params = { ${rest}: [] as string[] }. Its Page gets every path no route below takes.`;
  if (param && top) return api
    ? `[${param}] is gone - api/ has no root param. Move it into a folder: api/<folder>.ts with export const Params = { ${param}: "" }.`
    : `[${param}] is gone - the root has no segment for a named param. Declare a rest param on app/index.tsx and branch on its length in Page - export const Params = { path: [] as string[] } - or move it into a folder: <folder>.tsx with export const Params = { ${param}: "" }.`;
  if (param && dir) return `[${param}] is gone - move its routes up a level and declare the param on the index there, which moves that folder's routes below it: export const Params = { ${param}: "" }.`;
  if (param) return `[${param}] is gone - declare the param in a module named for the folder, beside it: export const Params = { ${param}: "" }. The folder's own routes win over it; for routes below the param, declare it on the folder's index instead.`;
  if (OLD.test(raw)) return "parens and brackets are gone - give it a plain name.";
  if (/^[:*]/.test(raw)) return "a name starting with : or * reads as a param - declare a Params export instead.";
}

/** Every parenthesised or bracketed route name left in the project's `app/` and `api/`, with what each became. */
export function oldNames(root: string): string[] {
  const found: string[] = [];

  for (const top of ["app", "api"])
    if (existsSync(join(root, top))) (function walk(folder: string, at: string) {
      for (const entry of readdirSync(folder).sort()) {
        const dir = statSync(join(folder, entry)).isDirectory();

        if (unrouted(entry, dir) || (!dir && !MODULE.has(extname(entry)))) continue;
        if (isOld(entry, dir)) found.push(`${at}/${entry}: ${renamed(entry, dir, top === "api", at === top)}`);
        else if (dir) walk(join(folder, entry), `${at}/${entry}`);
      }
    })(join(root, top), top);

  return found;
}

/** The error while old names remain - each one and what it became, then the plain files that route once they're gone. */
export function migration(old: string[], routing: string[]): string {
  const lines = ["Plain file names route now, and these old names remain - rename each:", ...old.map(line => "  " + line)];

  if (routing.length) lines.push("Once they're renamed, these plain files route too - prefix _ to keep one private:", ...routing.map(line => "  " + line));

  return lines.join("\n");
}
