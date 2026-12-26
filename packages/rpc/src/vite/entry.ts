import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export interface Package {
  name: string;
  /** Its `package.json`. */
  file: string;
  /** The specifier of its rpc-runtime, for the subpath asked. */
  spec: string;
  /** What its `exports` names for that specifier. */
  target?: string;
  /** That target as a file - unset when it does not stay inside the package. */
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

  const made: Read = { mtimeMs, ...parsed(file) };

  read.set(file, made);

  return made;
}

function parsed(file: string): Pick<Read, "name" | "exports"> {
  try {
    const { name, exports } = JSON.parse(readFileSync(file, "utf8")) ?? {};

    return { name, exports };
  } catch {
    return {};
  }
}

function runtimeOf(exports: unknown, subpath: string): string | undefined {
  const entry = exports && typeof exports == "object" ? (exports as Record<string, unknown>)[`${subpath}/rpc-runtime`] : undefined;
  const { browser, import: module, default: fallback } = (entry && typeof entry == "object" ? entry : { default: entry }) as Record<string, unknown>;
  const file = browser ?? module ?? fallback;

  return typeof file == "string" ? file : undefined;
}

/**
 * The package a bare specifier names: installed where Node would find it from `importer`,
 * or else the one holding `resolved` under that name.
 */
export function packageOf(spec: string, importer: string, resolved?: string): Package | undefined {
  const [, name, sub = ""] = NAME.exec(spec) ?? [];

  if (!name) return;

  for (let dir = dirname(resolved ?? importer); ; dir = dirname(dir)) {
    const file = resolved ? join(dir, "package.json") : join(dir, "node_modules", name, "package.json");
    const found = existsSync(file) ? manifestOf(file) : undefined;

    if (found && (!resolved || found.name === name)) {
      const real = realpathSync(file);
      const target = runtimeOf(found.exports, "." + sub);
      const remote = target?.startsWith("./") ? join(dirname(real), target) : undefined;
      const inside = remote && !/^\.\.(\/|\\|$)/.test(relative(dirname(real), remote));

      return { name, file: real, spec: `${name}${sub}/rpc-runtime`, ...(target && { target }), ...(inside && { remote }) };
    }

    if (dir === dirname(dir)) return;
  }
}
