import { basename, extname } from "node:path";

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

const OLD = /^\(.*\)$|^\[.*\]$/;

const NAMED = /^\(([^()[\]]+)\)$/;

/** Whether a file is a test, a spec or a declaration - never a route. */
export const skipped = (entry: string, dir: boolean) => !dir && SKIP.test(entry);

/** Whether an entry under `api/` is left out of routing - private with `_`, a test, or a declaration file. */
export const unrouted = (entry: string, dir: boolean) => entry.startsWith("_") || skipped(entry, dir);

const rawOf = (entry: string, dir: boolean) => (dir ? entry : basename(entry, extname(entry)));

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
  const rest = param?.slice(3) || "path";
  const route = `(<folder>)${api ? ".ts" : ext === "/" ? ".tsx" : ext}`;
  const declare = (body: string) => (api ? `export const Params = ${body}` : `params = ${body}`);
  const named = `a name starting with : or * reads as a param - name the route (name)${api ? ".ts" : ext} and declare ${api ? "a Params export" : "a params field"}.`;

  if (plain === "index") return api ? "index.ts gates its folder - serve the folder's own path from a route named for it, beside it: (<folder>).ts." : `it is the folder's own module - rename it index${ext}`;
  if (plain && /^[:*]/.test(plain)) return named;
  if (plain && dir && api) return `a folder in api/ has a plain name - the route is (${plain}).ts beside it, and ${plain}/ holds its helpers and its gate.`;
  if (plain) return;
  if (param?.startsWith("...") && api) return param === "..."
    ? `[...] is gone - a route's default answers its path and everything below it, so export default from ${route}, or declare a rest param on it: ${declare("{ path: [] as string[] }")}.`
    : `[${param}] is gone - declare a rest param on a route named for the folder, beside it as ${route}: ${declare(`{ ${rest}: [] as string[] }`)}.`;
  if (param?.startsWith("...")) return `[${param}] is gone - declare a rest param on the folder's index, the root's too: ${declare(`{ ${rest}: [] as string[] }`)}. It holds the path below the folder.`;
  if (param && top) return api
    ? `[${param}] is gone - api/ has no root param. Move it into a folder: api/${route} with ${declare(`{ ${param}: "" }`)}.`
    : `[${param}] is gone - the root has no segment for a named param. Declare a rest param on app/index.tsx and branch on its length in render() - ${declare("{ path: [] as string[] }")} - or move it into a folder: ${route} with ${declare(`{ ${param}: "" }`)}.`;
  if (param && dir) return `[${param}] is gone - move its routes up a level and declare the param on the index there, which moves that folder's routes below it: ${declare(`{ ${param}: "" }`)}.`;
  if (param) return `[${param}] is gone - declare the param in a module named for the folder, beside it as ${route}: ${declare(`{ ${param}: "" }`)}. The folder's own routes win over it; for routes below the param, declare it on the folder's index instead.`;
  if (OLD.test(raw)) return "a route is named (name) - one plain name in parentheses, no brackets.";
  if (/^[:*]/.test(raw)) return named;
}
