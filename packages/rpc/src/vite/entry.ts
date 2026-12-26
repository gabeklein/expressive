import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export interface Package {
  name: string;
  file: string;
  spec: string;
  target?: string;
  unread?: true;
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

const CONDITIONS = ["browser", "module", "import", "default"];

function targetOf(entry: unknown): string | undefined {
  if (typeof entry == "string") return entry;

  if (Array.isArray(entry)) {
    for (const item of entry) {
      const found = targetOf(item);

      if (found?.startsWith("./")) return found;
    }
  }
  else if (entry && typeof entry == "object") {
    for (const [key, value] of Object.entries(entry)) {
      const found = CONDITIONS.includes(key) ? targetOf(value) : undefined;

      if (found) return found;
    }
  }
}

function runtimeOf(exports: unknown, subpath: string): Pick<Package, "target" | "unread"> {
  const entry = exports && typeof exports == "object" ? (exports as Record<string, unknown>)[`${subpath}/rpc-runtime`] : undefined;
  const target = targetOf(entry);

  return target ? { target } : entry == null ? {} : { unread: true };
}

export function packageOf(spec: string, importer: string, resolved?: string): Package | undefined {
  const [, name, sub = ""] = NAME.exec(spec) ?? [];

  if (!name) return;

  for (let dir = dirname(resolved ?? importer); ; dir = dirname(dir)) {
    const file = resolved ? join(dir, "package.json") : join(dir, "node_modules", name, "package.json");
    const found = existsSync(file) ? manifestOf(file) : undefined;

    if (found && (!resolved || found.name === name)) {
      const real = realpathSync(file);
      const { target, unread } = runtimeOf(found.exports, "." + sub);
      const remote = target?.startsWith("./") ? join(dirname(real), target) : undefined;
      const inside = remote && !/^\.\.(\/|\\|$)/.test(relative(dirname(real), remote));

      return { name, file: real, spec: `${name}${sub}/rpc-runtime`, ...(target && { target }), ...(unread && { unread }), ...(inside && { remote }) };
    }

    if (dir === dirname(dir)) return;
  }
}
