import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

const LOCKS: [string, string][] = [
  ['bun.lock', 'bun add -d'],
  ['bun.lockb', 'bun add -d'],
  ['pnpm-lock.yaml', 'pnpm add -D'],
  ['yarn.lock', 'yarn add -D']
];

function* upward(from: string) {
  for (let dir = from; ; dir = dirname(dir)) {
    yield dir;

    if (dirname(dir) == dir) return;
  }
}

/** Folders whose `node_modules` to search - from the working directory upward, then beside the running script. */
function places() {
  const script = process.argv[1];
  const found = [process.cwd()];

  if (script && existsSync(script)) found.push(dirname(realpathSync(script)));

  return [...new Set(found.flatMap((origin) => [...upward(origin)]))];
}

/** Which of the places searched has `pkg`, 0 nearest - the copy holding `file`, if given - or `Infinity` for none. */
function distance(pkg: string, file?: string) {
  const index = places().findIndex((dir) => {
    const at = join(dir, 'node_modules', pkg);

    return existsSync(join(at, 'package.json')) && (!file || file.startsWith(realpathSync(at) + sep));
  });

  return index < 0 ? Infinity : index;
}

function locate(pkg: string) {
  const dir = places()[distance(pkg)];

  return dir && join(dir, 'node_modules', pkg);
}

const manifest = (at: string) => JSON.parse(readFileSync(join(at, 'package.json'), 'utf8'));

const unscoped = (pkg: string) => pkg.replace(/^@[^/]+\//, '');

const binOf = (pkg: string, bin: unknown, name: string): string | undefined =>
  typeof bin == 'string' ? (unscoped(pkg) == name ? bin : undefined) : (bin as any)?.[name];

/** Module path of `pkg`'s `bin` named `name`, or `undefined` when not installed. */
function peer(pkg: string, name: string) {
  const at = locate(pkg);

  if (!at) return;

  const path = binOf(pkg, manifest(at).bin, name);

  if (!path) throw new Error(`${pkg} has no "${name}" bin.`);

  return realpathSync(join(at, path));
}

/** Command that installs `pkg` as a dev dependency, by the lockfile nearest the working directory. */
function install(pkg: string) {
  for (const dir of upward(process.cwd())) {
    const lock = LOCKS.find(([file]) => existsSync(join(dir, file)));

    if (lock) return `${lock[1]} ${pkg}`;
  }

  return `npm i -D ${pkg}`;
}

function* listing(at: string): Generator<[string, string]> {
  let entries: string[];

  try {
    entries = readdirSync(at);
  } catch {
    return;
  }

  for (const entry of entries.sort())
    if (entry[0] == '@') for (const [pkg, dir] of listing(join(at, entry))) yield [`${entry}/${pkg}`, dir];
    else if (entry[0] != '.') yield [entry, join(at, entry)];
}

/**
 * Names of installed packages passing `filter` whose `bin` has an entry `name`, in sorted order per folder.
 *
 * Searches `node_modules` from the working directory upward, then beside the running script; nearest copy
 * wins. pnpm's hidden hoist is skipped, so only declared dependencies are found.
 */
function discover(filter: RegExp, name: string) {
  const found: string[] = [];
  const seen = new Set<string>();

  for (const dir of places()) {
    if (basename(dir) == '.pnpm') continue;

    for (const [pkg, at] of listing(join(dir, 'node_modules'))) {
      filter.lastIndex = 0;

      if (seen.has(pkg) || !filter.test(pkg)) continue;

      seen.add(pkg);

      try {
        if (binOf(pkg, manifest(at).bin, name)) found.push(pkg);
      } catch {}
    }
  }

  return found;
}

/** Name of the package holding `file` - the nearest `package.json` with a name - or `undefined` outside one. */
function owner(file: string) {
  for (const dir of upward(dirname(file))) {
    const name = existsSync(join(dir, 'package.json')) && manifest(dir).name;

    if (name) return name as string;
  }
}

/**
 * What its package's `bin` calls the running script, or `undefined` where that has no entry for it. Of several, the one it was run as.
 *
 * A binary from `bun build --compile` names a script that exists yet has no real path.
 */
function binName() {
  const script = process.argv[1];

  try {
    const file = realpathSync(script);

    for (const dir of upward(dirname(file))) {
      const { name, bin } = existsSync(join(dir, 'package.json')) ? manifest(dir) : {};

      if (!name) continue;

      const bins: [string, string][] = typeof bin == 'string' ? [[unscoped(name), bin]] : Object.entries(bin ?? {});
      const names = bins.filter(([, path]) => resolve(dir, path) == file).map(([name]) => name);

      return names.find((name) => name == basename(script)) ?? names[0];
    }
  } catch {}
}

/** `description` of an installed package. */
function described(pkg: string) {
  const at = locate(pkg);

  return at && (manifest(at).description as string | undefined);
}

export { binName, described, discover, distance, install, locate, owner, peer, unscoped };
