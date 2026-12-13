import { extname, relative, sep } from "node:path";

import type { Sources } from "@expressive/rpc/vite";

import { callScan, type RouteScan } from "./api";
import { scanExports } from "./scan";

const SCRIPT = new Set([".ts", ".tsx", ".js", ".jsx"]);

const UNDERSCORE = /^_(?!_)/;

/** Where `file` sits among `app/`'s `_` entries: the folder owning it, and whether it is a `_` module or a helper - `undefined` outside them. */
export function privateOf(appDir: string, file: string): { owner: string; module: boolean } | undefined {
  const rel = relative(appDir, file);

  if (!rel || rel.startsWith("..") || /^[\\/]/.test(rel)) return;

  const parts = rel.split(/[\\/]/);
  const at = parts.findIndex(part => UNDERSCORE.test(part));

  if (at < 0) return;

  const [entry, below, ...rest] = parts.slice(at);
  const owner = [appDir, ...parts.slice(0, at)].join(sep);
  const script = (name: string) => SCRIPT.has(extname(name));
  const module = below === undefined ? script(entry) : !rest.length && /^index\.[jt]sx?$/.test(below);

  return { owner, module };
}

/** Whether `importer` may import what `owner` keeps private: it sits in that folder or below. */
export const reaches = (owner: string, importer: string) => importer.startsWith(owner + sep);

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
