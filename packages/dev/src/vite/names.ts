import { basename, extname } from "node:path";

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

const OLD = /^\(.*\)$|^\[.*\]$/;

const NAMED = /^\(([^()[\]]+)\)$/;

const BRACKETED = /^\[(.*)\]$/;

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** Props a route's element already takes - a param can't be named for one. */
export const OWNED = ["children", "key", "ref", "is", "fallback", "catch", "to", "as", "none", "label", "meta", "redirect", "router", "parent", "inner", "query", "base", "path", "anchor", "match", "matched", "matches", "active", "props", "render", "resolve", "goto", "reset", "get", "set", "new", "Layout", "Index", "Default", "Fallback", "Catch"];

/** Whether a file is a test, a spec or a declaration - never a route. */
export const skipped = (entry: string, dir: boolean) => !dir && SKIP.test(entry);

const rawOf = (entry: string, dir: boolean) => (dir ? entry : basename(entry, extname(entry)));

/** Whether an entry's name is in parentheses. */
export const parenthesised = (entry: string, dir: boolean) => /^\(.*\)$/.test(rawOf(entry, dir));

/** The segment an `app/` entry named `(name)` routes at - `undefined` for a plain name. */
export const routeOf = (entry: string, dir: boolean) => NAMED.exec(rawOf(entry, dir))?.[1];

/** The param an `app/` entry named `[name]` or `[...name]` declares - `undefined` for another name. */
export function paramOf(entry: string, dir: boolean): { name: string; rest: boolean } | undefined {
  const inner = BRACKETED.exec(rawOf(entry, dir))?.[1];

  if (inner === undefined) return;

  const rest = inner.startsWith("...");

  return { name: rest ? inner.slice(3) : inner, rest };
}

/** What is wrong with an entry's name - for a parenthesised or bracketed one, what it became. */
export function renamed(entry: string, dir: boolean, api: boolean, top = false): string | undefined {
  const ext = dir ? "/" : extname(entry);
  const raw = rawOf(entry, dir);
  const plain = NAMED.exec(raw)?.[1];
  const param = /^\[(.+)\]$/.exec(raw)?.[1];
  const rest = param?.slice(3) || "path";
  const named = api ? "a name starting with : or * reads as a param - name the route (name).ts and declare a Params export." : `a name starting with : or * reads as a param - name it [name]${ext}.`;
  const own = !api && paramOf(entry, dir);

  if (plain === "index") return api ? "index.ts gates its folder - serve the folder's own path from a route named for it, beside it: (<folder>).ts." : `it is the folder's own module - rename it index${ext}`;
  if (plain && /^[:*]/.test(plain)) return named;
  if (plain && /["*:]/.test(plain)) return `a route name can't hold ", : or * - they would break its path; rename it.`;
  if (plain && dir && api) return `a folder in api/ has a plain name - the route is (${plain}).ts beside it, and ${plain}/ holds its helpers and its gate.`;
  if (plain) return;
  if (own && !own.name) return own.rest ? `a rest param needs a name - [...rest]${ext}.` : `a param needs a name - [id]${ext}.`;
  if (own && !IDENTIFIER.test(own.name)) return `[${param}] names a prop - use letters, digits, _ or $, not starting with a digit.`;
  if (own && OWNED.includes(own.name)) return `[${param}] would set the route's own \`${own.name}\` prop - rename it.`;
  if (own) return;
  if (param?.startsWith("...")) return param === "..."
    ? "[...] is gone - a route's default answers its path and everything below it, so export default from (<folder>).ts, or declare a rest param on it: export const Params = { path: [] as string[] }."
    : `[${param}] is gone - declare a rest param on a route named for the folder, beside it as (<folder>).ts: export const Params = { ${rest}: [] as string[] }.`;
  if (param && top) return `[${param}] is gone - api/ has no root param. Move it into a folder: api/(<folder>).ts with export const Params = { ${param}: "" }.`;
  if (param && dir) return `[${param}] is gone - move its routes up a level and declare the param on the index there, which moves that folder's routes below it: export const Params = { ${param}: "" }.`;
  if (param) return `[${param}] is gone - declare the param in a module named for the folder, beside it as (<folder>).ts: export const Params = { ${param}: "" }. The folder's own routes win over it; for routes below the param, declare it on the folder's index instead.`;
  if (OLD.test(raw)) return "a route is named (name) - one plain name in parentheses, no brackets.";
  if (/^[:*]/.test(raw)) return named;
}
