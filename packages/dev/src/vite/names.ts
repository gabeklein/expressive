import { basename, extname } from "node:path";

const SKIP = /\.(test|spec)\.|\.d\.ts$/;

/** A route or `api/` module's extension. */
export const MODULE = new Set([".ts", ".tsx", ".js", ".jsx"]);

/** A `_` module's extension - an ES module. */
const SERVER = new Set([...MODULE, ".mjs", ".mts"]);

/** A script's extension - any server script's, CommonJS too. */
const SCRIPT = new Set([...SERVER, ".cjs", ".cts"]);

export const isServer = (entry: string) => SERVER.has(extname(entry));

export const isScript = (entry: string) => SCRIPT.has(extname(entry));

/** A `_` name - a server module; `__name` is left to tools. */
export const UNDERSCORE = /^_(?!_)/;

const OLD = /^\(.*\)$/;

const NAMED = /^\(([^()[\]]+)\)$/;

const BRACKETED = /^\[(.*)\]$/;

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** Props a route's element already takes - a param can't be named for one. */
export const OWNED = ["children", "key", "ref", "is", "fallback", "catch", "to", "as", "none", "label", "meta", "pages", "redirect", "router", "parent", "inner", "query", "base", "path", "anchor", "match", "matched", "matches", "active", "props", "render", "resolve", "go", "reset", "get", "set", "new", "Frame", "Layout", "Index", "Default", "Fallback", "Catch", "params", "constructor", "toString", "then", "valueOf", "hasOwnProperty", "__proto__"];

/** What a route or `_` module name can't hold - its path would break. */
const BREAKS = /["*:#?%\\]/;

/** Why a name can't be a path segment - `undefined` for one that can. */
export const unsafe = (name: string, what: string) => (BREAKS.test(name) ? `${what} can't hold ", :, *, #, ?, % or \\ - they would break its path; rename it.` : undefined);

/** Whether a file is a test, a spec or a declaration - never a route. */
export const skipped = (entry: string, dir: boolean) => !dir && SKIP.test(entry);

const rawOf = (entry: string, dir: boolean) => (dir ? entry : basename(entry, extname(entry)));

/** Whether an entry's name is in parentheses. */
export const parenthesised = (entry: string, dir: boolean) => OLD.test(rawOf(entry, dir));

/** The segment an `app/` entry named `(name)` routes at - `undefined` for a plain name. */
export const routeOf = (entry: string, dir: boolean) => NAMED.exec(rawOf(entry, dir))?.[1];

/** The segment a plugin's route file serves - its name as it is, unless a param's or private, starting with `_`. */
export const contentOf = (entry: string) => (paramOf(entry, false) || entry.startsWith("_") ? undefined : rawOf(entry, false));

/** What is wrong with a plugin route file's name. */
export function misnamed(entry: string): string | undefined {
  if (paramOf(entry, false)) return renamed(entry, false, false);

  const ext = extname(entry);
  const raw = rawOf(entry, false);
  const plain = NAMED.exec(raw)?.[1];

  if (plain) return `${ext} files are pages by their plain names - rename it ${plain}${ext}.`;
  if (/[()[\]]/.test(raw)) return "a page's name can't hold parentheses or brackets - rename it.";

  return unsafe(raw, "a page's name");
}

/** The param an `app/` entry named `[name]` or `[...name]` declares - `undefined` for another name. */
export function paramOf(entry: string, dir: boolean): { name: string; rest: boolean } | undefined {
  const inner = BRACKETED.exec(rawOf(entry, dir))?.[1];

  if (inner === undefined) return;

  const rest = inner.startsWith("...");

  return { name: rest ? inner.slice(3) : inner, rest };
}

/** What is wrong with an entry's name - for a parenthesised or bracketed one, what it became. */
export function renamed(entry: string, dir: boolean, api: boolean): string | undefined {
  const ext = dir ? "/" : extname(entry);
  const raw = rawOf(entry, dir);
  const plain = NAMED.exec(raw)?.[1];
  const param = paramOf(entry, dir);
  const broken = plain && unsafe(plain, "a route name");
  const named = `a name starting with : or * reads as a param - name it [name]${ext}.`;

  if (plain === "index") return api ? "index.ts gates its folder - serve the folder's own path from a route named for it, beside it: (<folder>).ts." : dir ? "a folder's own page is its index module, so no folder is named (index) - rename it." : `it is the folder's own module - rename it index${ext}`;
  if (plain && /^[:*]/.test(plain)) return named;
  if (broken) return broken;
  if (plain && dir && api) return `a folder in api/ has a plain name - the route is (${plain}).ts beside it, and ${plain}/ holds its helpers and its gate.`;
  if (plain) return;
  if (param && !param.name) return param.rest ? `a rest param needs a name - [...rest]${ext}.` : `a param needs a name - [id]${ext}.`;
  if (param && !IDENTIFIER.test(param.name)) return `${raw} names a ${api ? "field of this" : "prop"} - use letters, digits, _ or $, not starting with a digit.`;
  if (param && api && param.rest && dir) return `a rest param takes the rest of the path, leaving none for a folder - serve it from a route, ${raw}.ts.`;
  if (param && !api && OWNED.includes(param.name)) return `${raw} would set the route's own \`${param.name}\` prop - rename it.`;
  if (param) return;
  if (OLD.test(raw)) return "a route is named (name) - one plain name in parentheses, no brackets.";
  if (/^[:*]/.test(raw)) return named;
  if (api) return unsafe(raw, "a name in api/");
}
