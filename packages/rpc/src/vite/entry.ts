import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

export interface Package {
  name: string;
  /** The file its `exports` names under the `remote` condition, for the subpath asked. */
  remote?: string;
}

interface Read {
  mtimeMs: number;
  name?: unknown;
  exports?: unknown;
}

const NAME = /^(@[^/]+\/[^/]+|[^/]+)(\/.*)?$/;
const read = new Map<string, Read>();

function manifestOf(file: string): Read {
  const { mtimeMs } = statSync(file);
  const kept = read.get(file);

  if (kept?.mtimeMs === mtimeMs) return kept;

  const { name, exports } = JSON.parse(readFileSync(file, "utf8"));
  const made = { mtimeMs, name, exports };

  read.set(file, made);

  return made;
}

function remoteOf(exports: unknown, subpath: string): string | undefined {
  if (!exports || typeof exports != "object") return;

  const map = exports as Record<string, unknown>;
  const paths = Object.keys(map).some(key => key.startsWith("."));
  const conditions = paths ? map[subpath] : subpath === "." ? map : undefined;
  const remote = conditions && typeof conditions == "object" ? (conditions as Record<string, unknown>).remote : undefined;
  const { import: module, default: fallback } = (remote && typeof remote == "object" ? remote : { default: remote }) as Record<string, unknown>;
  const file = module ?? fallback;

  return typeof file == "string" ? file : undefined;
}

/**
 * The package a bare specifier names: installed where Node would find it from `importer`,
 * or else the one holding `resolved` under that name.
 */
export function packageOf(spec: string, importer: string, resolved?: string): Package | undefined {
  const [, name, sub = ""] = NAME.exec(spec)!;

  for (let dir = dirname(resolved ?? importer); ; dir = dirname(dir)) {
    const file = resolved ? join(dir, "package.json") : join(dir, "node_modules", name, "package.json");
    const found = existsSync(file) ? manifestOf(file) : undefined;

    if (found && (!resolved || found.name === name)) {
      const remote = remoteOf(found.exports, "." + sub);

      return { name, ...(remote && { remote: join(dirname(realpathSync(file)), remote) }) };
    }

    if (dir === dirname(dir)) return;
  }
}
