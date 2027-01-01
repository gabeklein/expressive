import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Model } from '@expressive/mvc';

import { help, usage, type Section } from './help';
import { cmd, sample, SPECS, type Source, type Spec, type Target } from './input';
import { isNamed, isPositional, kebab, label, Reader, Usage, type Group, type Values } from './parse';
import { binName, described, discover, distance, install, locate, owner, peer, unscoped } from './peer';

/** Where a command writes - `console`, or a test double. */
type Output = Pick<Console, 'log' | 'error'>;

/**
 * Argv after the command name in, exit code out - what {@link command} returns.
 *
 * `name` is the invoked command path, such as `"expressive sql"`, for help text.
 */
type Run = (args: string[], out: Output, name?: string) => Promise<number>;

/** Where a bin's default export carries its runner, for a root on any copy of this package. */
const RUNNER = Symbol.for('@expressive/cli');

/** Set true on a command that is done once it returns, and where `main` hears of it - see `Build` in @expressive/dev. */
const EXITS = Symbol.for('@expressive/cli#exits');

/** Each family root, with the members that failed to load. */
const FAMILY = new WeakMap<Function, string[]>();

const own = (Type: unknown, key: PropertyKey): any =>
  typeof Type == 'function' && Object.hasOwn(Type, key) ? (Type as any)[key] : undefined;

const helpOf = (Type: unknown): string | undefined => {
  const help = own(Type, 'help');

  return typeof help == 'string' ? help : undefined;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

class Help extends Error {}

class Absent extends Error {}

class Hand {
  constructor(readonly run: Run) {}
}

class Delegate extends Error {
  constructor(
    readonly run: Run,
    readonly argv: string[],
    readonly name: string
  ) {
    super();
  }
}

interface Part {
  Type: Model.Type;
  specs: Spec[];
  values: Values;
  added: Map<string, Part>;
  self?: Model;
}

interface Level extends Part {
  runs: boolean;
  sections: Section[];
  step?: { from: Part; key: string };
}

/**
 * Turn a Model class into a command - argv in, exit code out.
 *
 * Argv is routed against bare instances of each class on the path - constructed, never activated - so
 * help and usage errors start nothing. Then the path is built, outermost first, each class filled from
 * argv before any `new()` runs, along with what each takes by `add`. Once every class is ready, the last one's `run()` is awaited, then the
 * path is destroyed.
 *
 * `run` returns `undefined` or `true` for 0, `false` for 1, or an exit code - anything else is an error,
 * so a command prints its own output. A usage error prints to `out.error` and returns 2. `--help`, `-h`,
 * `help` in place of a command, or a group run alone prints help for the path and returns 0. A throw, or
 * a failed async `new()`, prints its message and gives 1. The command name in help is `name` if given,
 * else the class name in kebab case.
 *
 * @example
 * export default command(Lint);
 */
function command(Root: Model.Type): Run {
  return build(Root, nameOf(Root));
}

const nameOf = (Root: Model.Type) => kebab(Root.name).replace(/^-/, '');

function build(Root: Model.Type, name: string): Run {
  const loaded = new Map<Function, Map<string, Model.Type | Hand>>();
  const sources = new Map<Function, Map<string, Promise<Model.Type | undefined>>>();

  const bin = async (pkg: string) => {
    const file = peer(pkg, name);

    return file && (await import(pathToFileURL(file).href)).default;
  };

  const load = async (owner: Function, key: string, target: Target, path: string) => {
    const cache = loaded.get(owner) || loaded.set(owner, new Map()).get(owner)!;
    let Type: any = target.from || cache.get(key);

    if (Type) return Type as Model.Type | Hand;

    if (target.peer && !locate(target.peer)) throw new Absent(`"${path}" is not installed - ${install(target.peer)}`);

    Type = target.lazy ? (await target.lazy()).default : await bin(target.peer!);

    const runner = own(Type, RUNNER)?.run;

    if (typeof runner == 'function' && FAMILY.has(owner)) Type = new Hand(runner);
    else if (!(Type?.prototype instanceof Model)) throw new TypeError(`Command "${kebab(key)}" did not load a Model class.`);

    cache.set(key, Type);

    return Type as Model.Type | Hand;
  };

  const resolve = async (spec: Spec): Promise<[Spec, number]> => {
    const target = spec.target as Target;
    let Type: any = target.from;
    let help = spec.config.help;

    try {
      if (!Type && help === undefined)
        Type = target.lazy ? (await target.lazy()).default : target.peer && (await bin(target.peer));
    } catch (error) {
      help = `(failed to load: ${message(error)})`;
    }

    help ??= helpOf(Type) ?? (target.peer && described(target.peer));

    return [{ ...spec, config: { ...spec.config, help } }, own(Type, RUNNER)?.priority ?? 0];
  };

  const adds = async (owner: Function, key: string, source: Source) => {
    if ('from' in source) return source.from;

    const cache = sources.get(owner) || sources.set(owner, new Map()).get(owner)!;

    const load = async () => {
      const found = await source.load();

      if (found && !(found.default?.prototype instanceof Model))
        throw new TypeError(`${owner.name}.${key} did not load a Model class.`);

      return found?.default;
    };

    if (!cache.has(key)) cache.set(key, load());

    try {
      return await cache.get(key);
    } catch (error) {
      cache.delete(key);
      throw error;
    }
  };

  const listing = async (Type: Function, specs: Spec[]) => {
    const rows = await Promise.all(specs.map((spec) => (spec.kind == 'cmd' ? resolve(spec) : ([spec, 0] as [Spec, number]))));

    if (FAMILY.has(Type)) rows.sort(([a, p], [b, q]) => q - p || a.key.localeCompare(b.key));

    return rows.map(([spec]) => spec);
  };

  return async (argv: string[], out: Output, invoked = name) => {
    const reader = new Reader(argv, process.cwd());
    const levels: Level[] = [];
    const path: Model[] = [];
    let broken: { error: unknown } | undefined;
    let about = helpOf(Root);
    let root: Model | undefined;

    const shown = () => {
      const names = reader.levels.map((level) => level.name).join(' ');
      const specs = reader.levels.map((level) => (level.inline ? level.specs.filter((spec) => spec.kind != 'cmd') : level.specs));

      return [names, specs, !!levels.at(-1)?.runs] as const;
    };

    const extend = async (level: Level, part: Part, groups: Group[], owners: Map<Spec, Part>) => {
      for (const spec of part.specs) {
        if (spec.kind != 'add') continue;

        let Type: Model.Type | undefined;

        try {
          Type = await adds(part.Type, spec.key, spec.source!);
        } catch (error) {
          broken ||= { error };
          level.sections.push({ title: spec.key, specs: [], failed: message(error) });
        }

        if (!Type) continue;

        const name = Type.name || spec.key;
        const { specs, foreign } = sample(Type);
        const added: Part = { Type, specs, values: {}, added: new Map() };
        const options = specs.filter(isNamed);
        const operand = specs.find(isPositional);

        if (foreign) throw new Error(`${name} declares inputs with another copy of @expressive/cli - install one version.`);

        if (operand) throw new Error(`${name} is added to ${part.Type.name}, so it can't take ${label(operand)}.`);

        for (const spec of specs)
          if (spec.kind == 'cmd') {
            const other = level.specs.find((each) => each.kind == 'cmd' && each.key == spec.key);

            if (other)
              throw new Error(`Command "${kebab(spec.key)}" is declared by both ${(owners.get(other) || level).Type.name} and ${name}.`);

            owners.set(spec, added);
            level.specs = [...level.specs, spec];
          }

        part.added.set(spec.key, added);
        groups.push({ owner: name, specs: options, values: added.values });
        level.sections.push({ title: helpOf(Type) ?? `${name} options`, specs: options });

        await extend(level, added, groups, owners);
      }
    };

    const route = async () => {
      for (let Type = Root, named = invoked; ; ) {
        const level: Level = { ...sample(Type), values: {}, added: new Map(), sections: [] };
        const groups: Group[] = [{ owner: Type.name, specs: level.specs, values: level.values }];
        const owners = new Map<Spec, Part>();

        levels.push(level);
        await extend(level, level, groups, owners);

        const failed = FAMILY.get(Type)?.join(', ');
        const note = failed && ` Not loaded, and may provide it: ${failed}.`;
        const step = reader.enter(level.specs, named, groups, note);

        if (!step) {
          if (reader.help) throw new Help();

          if (level.runs) return;

          if (!level.specs.some((spec) => spec.kind == 'cmd')) throw new TypeError(`${Type.name} has no run() method.`);

          const [extra] = reader.levels.at(-1)!.operands;

          if (extra === undefined) throw new Help();

          throw new Usage(reader.ended ? `Unexpected argument "${extra}".` : `Unknown command "${extra}".`);
        }

        const target = step.target as Target;
        const child = kebab(step.key);
        const from = owners.get(step) || level;

        about = step.config.help;
        level.step = { from, key: step.key };

        if (target.run) return void reader.proceed(child);

        const path = `${reader.levels.map((level) => level.name).join(' ')} ${child}`;
        const Next = await load(from.Type, step.key, target, path);

        about ??= helpOf(Next);

        if (Next instanceof Hand) throw new Delegate(Next.run, [...(reader.help ? ['--help'] : []), ...reader.rest()], path);

        Type = Next;
        named = child;
      }
    };

    const assign = (part: Part, index: number) =>
      function (this: Model) {
        const { step } = levels[index];
        const next = levels[index + 1];
        const values = { ...part.values };

        part.self = this;
        path.push(this);

        for (const [key, added] of part.added) values[key] = new added.Type(assign(added, index));

        if (step?.from == part) values[step.key] = next ? new next.Type(assign(next, index + 1)) : true;

        return values;
      };

    const quiet = Model.on({
      catch(error, kind) {
        return kind == 'setup' && path.includes(this) ? undefined : error;
      }
    });

    try {
      await route();

      if (reader.finish() === true) throw new Help();

      if (broken) throw broken.error;

      root = Root.new(assign(levels[0], 0));

      for (const level of path) await level.get(() => {});

      const last = levels.at(-1)!;
      const target = (last.step?.from || last).self as Model & { run(): unknown };
      const run = last.step ? SPECS.get(target)!.find((spec) => spec.key == last.step!.key)!.target!.run! : target.run;
      const result = await run.call(target);

      if (result === undefined || result === true) return 0;
      if (result === false) return 1;
      if (typeof result == 'number') return result;

      throw new TypeError(`${target.constructor.name} run() returned ${result === null ? 'null' : typeof result} - print output and return a status.`);
    } catch (thrown) {
      const error = broken && !(thrown instanceof Help) ? broken.error : thrown;

      if (error instanceof Delegate) return error.run(error.argv, out, error.name);

      if (error instanceof Help) {
        const [names, specs, runs] = shown();

        specs[specs.length - 1] = await listing(levels.at(-1)!.Type, specs.at(-1)!);
        out.log(help(names, specs, runs, about, [...levels].reverse().flatMap((level) => level.sections)));

        return 0;
      }

      out.error(error instanceof Usage ? `${error.message}\n${usage(...shown())}` : message(error));

      return error instanceof Usage || error instanceof Absent ? 2 : 1;
    } finally {
      quiet();
      if ((levels.at(-1)?.self as any)?.[EXITS]) (out as any)[EXITS]?.();
      root?.set(null);
    }
  };
}

/** End the process once its output is written, after five seconds for what still runs to finish by itself. */
function exit() {
  const written = (stream: NodeJS.WriteStream) => new Promise<unknown>((done) => stream.write('', done));

  setTimeout(async () => {
    console.error('The build is done, but something a module started, such as a timer, was still running - exiting.');
    await Promise.all([process.stdout, process.stderr].map(written));
    process.exit();
  }, 5000).unref();
}

/** A command shared by several packages - see {@link main}. */
interface Family {
  /** Root command name - the `bin` entry every member ships. */
  as: string;
  /** What this package's command is called under the root - lowercase, dashes allowed. */
  name: string;
  /** Package names to look for - matches with an `as` bin become commands. Default: own scope. */
  filter?: RegExp;
  /** Order in the root's listing - higher first, default 0, ties alphabetical. */
  priority?: number;
}

const nameable = (name: string) => /^[a-z][a-z\d-]*$/.test(name) && name != 'help' && !(name in Model.prototype);

async function family(meta: { url: string }, Type: Model.Type, { as, name, filter }: Family) {
  const file = fileURLToPath(meta.url);
  const self = owner(file);
  const scope = self?.match(/^@[^/]+\//)?.[0];
  const near = self ? distance(self, file) : Infinity;
  const providers = new Map<string, { Type: unknown; from: string[]; near: number }>();
  const targets = new Map<string, Target>();
  const failed: string[] = [];

  filter ??= scope ? new RegExp('^' + scope.replace(/\./g, '\\.')) : undefined;

  const packages = filter ? discover(filter, as).filter((pkg) => pkg != self || distance(pkg) < near) : [];
  const bins = await Promise.all(
    packages.map(async (pkg) => {
      try {
        return { pkg, Bin: (await import(pathToFileURL(peer(pkg, as)!).href)).default };
      } catch (error) {
        console.error(`${pkg} failed to load: ${message(error)}`);
        failed.push(pkg);
      }
    })
  );

  const members = [
    { pkg: self || Type.name, Bin: Type, near },
    ...bins.flatMap((bin) => (bin ? [{ ...bin, near: distance(bin.pkg) }] : []))
  ].sort((a, b) => (a.near < b.near ? -1 : +(a.near > b.near)));

  for (const { pkg, Bin, near } of members) {
    const key: string = own(Bin, RUNNER)?.name ?? unscoped(pkg);
    const other = providers.get(key);

    if (!nameable(key)) continue;

    if (!other) {
      providers.set(key, { Type: Bin, from: [pkg], near });
      targets.set(key, Bin === Type ? { from: Type } : { peer: pkg });
    } else if (other.Type !== Bin && other.near == near) {
      const from = other.from.push(pkg) && other.from.join(', ');

      targets.set(key, {
        help: `(provided by ${from})`,
        lazy: () =>
          Promise.reject(
            new Error(`"${as} ${key}" is a different class in each of ${from} - remove one, or dedupe the package they share.`)
          )
      });
    }
  }

  for (const pkg of failed.sort())
    if (nameable(unscoped(pkg)) && !targets.has(unscoped(pkg))) targets.set(unscoped(pkg), { peer: pkg });

  const Root = class extends Model {
    constructor(...args: any[]) {
      super(...args);

      for (const [key, target] of targets) (this as any)[key] = cmd(target as any);
    }
  };

  FAMILY.set(Root, failed);

  return Object.defineProperty(Root, 'name', { value: as });
}

/**
 * Make `Type` a bin's command - run it when the calling module is the entry, and return it to export.
 *
 * The returned class carries its runner, so a family root of any copy of this package that imports the
 * bin hands it argv instead of parsing with its own inputs. Imported, nothing runs. Run as the entry,
 * argv sets `process.exitCode`. Entry means `import.meta.main` where the runtime has it, else the
 * module's real path equals the script's. Help calls it what the package's `bin` does, else as `command` would.
 *
 * With `as`, the entry is a root named `as` instead: `Type` as a command called `name`, plus that of every
 * installed package passing `filter` - default its own scope - whose `bin` has an `as` entry. Every such
 * bin is imported before anything runs, so keep heavy imports inside `run`. One that throws prints a
 * warning, and the rest work - its `name` is unknown, so it is listed by package, and an unknown command
 * mentions it. Packages may give one name if they export the same class; with different classes, the one
 * in the `node_modules` nearest the working directory wins, and two in the same one fail when run. A bin
 * giving no name is called after its package, scope dropped.
 * `name` is lowercase, dashes allowed - not `help` or a Model member. The root's help lists each by its class's static `help`, else
 * its package's `description`, ordered by `priority`.
 *
 * @example
 * export default main(import.meta, Env, { as: 'expressive', name: 'env' });
 */
function main<T extends Model.Type>(meta: { url: string; main?: boolean }, Type: T, shared?: Family): T {
  const script = process.argv[1];
  const entry =
    meta.main ?? (!!script && existsSync(script) && realpathSync(fileURLToPath(meta.url)) == realpathSync(script));
  const run = command(Type);
  const known = own(Type, RUNNER);

  if (shared) {
    const { name } = shared;

    if (!name || !nameable(name)) throw new TypeError(`${Type.name} can't be a command named "${name}".`);

    if (known?.name && known.name != name)
      throw new Error(`${Type.name} is already the command "${known.name}", so it can't also be "${name}".`);
  }

  const { name, priority } = { ...known, ...shared };

  Object.defineProperty(Type, RUNNER, { value: { run, name, priority }, configurable: true });

  if (entry) {
    let exits = false;
    const out: Output = Object.create(console, { [EXITS]: { value: () => (exits = true) } });

    Promise.resolve(shared ? family(meta, Type, shared).then((Root) => build(Root, shared.as)) : build(Type, binName() ?? nameOf(Type)))
      .then((run) => run(process.argv.slice(2), out))
      .catch((error) => {
        console.error(message(error));
        return 1;
      })
      .then((code) => {
        process.exitCode = code;
        if (exits) exit();
      });
  }

  return Type;
}

export { command, main };
export type { Family, Output, Run };
