import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

const OLD = /^\(.*\)$|^\[.*\]$/;

const NAMED = /^\(([^()[\]]+)\)$/;

/** Extensions a route module may have, in `app/` and `api/`. */
export const MODULE = new Set([".ts", ".tsx", ".js", ".jsx"]);

/** Whether a file is a test, a spec or a declaration - never a route. */
export const skipped = (entry: string, dir: boolean) => !dir && SKIP.test(entry);

/** Whether an entry under `api/` is left out of routing - private with `_`, a test, or a declaration file. */
export const unrouted = (entry: string, dir: boolean) => entry.startsWith("_") || skipped(entry, dir);

const rawOf = (entry: string, dir: boolean) => (dir ? entry : basename(entry, extname(entry)));

/** Whether an entry has a parenthesised or bracketed name. */
export const isOld = (entry: string, dir: boolean) => OLD.test(rawOf(entry, dir));

/** Whether an entry's name is in parentheses. */
export const parenthesised = (entry: string, dir: boolean) => /^\(.*\)$/.test(rawOf(entry, dir));

/** The segment an `app/` entry named `(name)` routes at - `undefined` for a plain name. */
export const routeOf = (entry: string, dir: boolean) => NAMED.exec(rawOf(entry, dir))?.[1];

/** What is wrong with an entry's name - for a parenthesised or bracketed one, what it became. */
export function renamed(entry: string, dir: boolean, api: boolean, top = false): string | undefined {
  const ext = dir ? "/" : extname(entry);
  const raw = rawOf(entry, dir);
  const plain = NAMED.exec(raw)?.[1];
  const param = /^\[(.+)\]$/.exec(raw)?.[1];
  const spread = param?.startsWith("...");
  const rest = param?.slice(3) || "path";
  const folder = api ? "<folder>" : "(<folder>)";
  const declare = (body: string) => (api ? `export const Params = ${body}` : `params = ${body}`);

  if (plain === "index") return `it is the folder's own ${api ? "page" : "module"} - rename it index${ext}`;
  if (plain && /^[:*]/.test(plain) && !api) return `a name starting with : or * reads as a param - name the route (name)${ext} and declare a params field.`;
  if (plain && !/^[:*]/.test(plain)) return api ? `a plain name is a route now - rename it ${plain}${ext}` : undefined;
  if (spread && api) return param === "..."
    ? "[...] is gone - a module's default answers its path and everything below it, so export default from a module named for the folder, or declare a rest param: export const Params = { path: [] as string[] }."
    : `[${param}] is gone - declare a rest param on a module named for the folder: export const Params = { ${rest}: [] as string[] }.`;
  if (spread) return `[${param}] is gone - declare a rest param on the folder's index, the root's too: ${declare(`{ ${rest}: [] as string[] }`)}. It holds the path below the folder.`;
  if (param && top) return api
    ? `[${param}] is gone - api/ has no root param. Move it into a folder: api/<folder>.ts with export const Params = { ${param}: "" }.`
    : `[${param}] is gone - the root has no segment for a named param. Declare a rest param on app/index.tsx and branch on its length in render() - ${declare("{ path: [] as string[] }")} - or move it into a folder: ${folder}.tsx with ${declare(`{ ${param}: "" }`)}.`;
  if (param && dir) return `[${param}] is gone - move its routes up a level and declare the param on the index there, which moves that folder's routes below it: ${declare(`{ ${param}: "" }`)}.`;
  if (param) return `[${param}] is gone - declare the param in a module named for the folder, beside it${api ? "" : ` as ${folder}${ext}`}: ${declare(`{ ${param}: "" }`)}. The folder's own routes win over it; for routes below the param, declare it on the folder's index instead.`;
  if (OLD.test(raw)) return api ? "parens and brackets are gone - give it a plain name." : "a route is named (name) - one plain name in parentheses, no brackets.";
  if (/^[:*]/.test(raw)) return api ? "a name starting with : or * reads as a param - declare a Params export instead." : `a name starting with : or * reads as a param - name the route (name)${ext} and declare a params field.`;
}

/** Every parenthesised or bracketed route name left in the project's `api/`, with what each became. */
export function oldNames(root: string): string[] {
  const found: string[] = [];

  if (existsSync(join(root, "api"))) (function walk(folder: string, at: string) {
    for (const entry of readdirSync(folder).sort()) {
      const dir = statSync(join(folder, entry)).isDirectory();

      if (unrouted(entry, dir) || (!dir && !MODULE.has(extname(entry)))) continue;
      if (isOld(entry, dir)) found.push(`${at}/${entry}: ${renamed(entry, dir, true, at === "api")}`);
      else if (dir) walk(join(folder, entry), `${at}/${entry}`);
    }
  })(join(root, "api"), "api");

  return found;
}

/** The error while old names remain - each one and what it became, then the plain files that route once they're gone. */
export function migration(old: string[], routing: string[]): string {
  const lines = ["Plain file names route now, and these old names remain - rename each:", ...old.map(line => "  " + line)];

  if (routing.length) lines.push("Once they're renamed, these plain files route too - prefix _ to keep one private:", ...routing.map(line => "  " + line));

  return lines.join("\n");
}
