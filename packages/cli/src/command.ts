import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Model } from '@expressive/mvc';

import { help, parameter, scope, usage } from './help';
import { cmd, sample, SPECS, type Spec, type Target } from './input';
import { serve, takeover, type Tool } from './mcp';
import { kebab, Reader, Usage } from './parse';
import { described, discover, install, locate, owner, peer, unscoped } from './peer';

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

const FAMILY = new WeakSet<Function>();

const own = (Type: unknown, key: PropertyKey): any =>
  typeof Type == 'function' && Object.hasOwn(Type, key) ? (Type as any)[key] : undefined;

const helpOf = (Type: unknown): string | undefined => {
  const help = own(Type, 'help');

  return typeof help == 'string' ? help : undefined;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

class Help extends Error {}

class Absent extends Error {}

/** Another copy's runner. One from before `tools` runs, but cannot serve. */
interface Runner {
  run: Run;
  tools?: () => Promise<Tool[]>;
}

class Hand {
  constructor(readonly runner: Runner) {}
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

interface Level {
  Type: Model.Type;
  specs: Spec[];
  runs: boolean;
  key?: string;
  inline?: boolean;
}

/**
 * Turn a Model class into a command - argv in, exit code out.
 *
 * Argv is routed against bare instances of each class on the path - constructed, never activated - so
 * help and usage errors start nothing. Then the path is built, outermost first, each class filled from
 * argv before any `new()` runs. Once every class is ready, the last one's `run()` is awaited, then the
 * path is destroyed.
 *
 * `run` returns `undefined` or `true` for 0, `false` for 1, or an exit code - anything else is an error,
 * so a command prints its own output. A usage error prints to `out.error` and returns 2. `--help`, `-h`,
 * `help` in place of a command, or a group run alone prints help for the path and returns 0. A throw, or
 * a failed async `new()`, prints its message and gives 1. The command name in help is `name` if given,
 * else the class name in kebab case.
 *
 * `--mcp`, reserved on every class, serves the routed command and every command below it as MCP tools
 * over stdin and stdout until stdin ends. `out` is unused - it takes over the process's streams.
 *
 * @example
 * export default command(Lint);
 */
function command(Root: Model.Type): Run {
  return build(Root, kebab(Root.name).replace(/^-/, '')).run;
}

function build(Root: Model.Type, name: string): Required<Runner> {
  const loaded = new Map<Function, Map<string, Model.Type | Hand>>();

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

    const runner = own(Type, RUNNER);

    if (typeof runner?.run == 'function' && FAMILY.has(owner)) Type = new Hand(runner);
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

  const listing = async (Type: Function, specs: Spec[]) => {
    const rows = await Promise.all(specs.map((spec) => (spec.kind == 'cmd' ? resolve(spec) : ([spec, 0] as [Spec, number]))));

    if (FAMILY.has(Type)) rows.sort(([a, p], [b, q]) => q - p || a.key.localeCompare(b.key));

    return rows.map(([spec]) => spec);
  };

  /** Tools for a command and every one below it - `above` holds the specs of its parents. */
  const gather = async (level: Level, above: Spec[][], path: string[], seen: Set<Function>, about?: string): Promise<Tool[]> => {
    const specs = [...above, level.specs];
    const { operands, commands, options } = scope(specs);
    const taken = new Set(operands.map((spec) => spec.key));
    const inputs = [...operands, ...options].map((spec) => {
      const input = parameter(spec);

      return input.option && taken.has(spec.key) ? { ...input, name: `--${input.name}` } : input;
    });
    const inner = new Set(seen).add(level.Type);
    const tools: Tool[] = level.runs ? [{ path, help: about, inputs }] : [];

    for (const spec of await listing(level.Type, commands)) {
      const target = spec.target as Target;
      const { help } = spec.config;
      const at = [...path, kebab(spec.key)];

      if (target.run) tools.push({ path: at, help, inputs });
      else if (!target.peer || locate(target.peer))
        try {
          const Type = await load(level.Type, spec.key, target, at.join(' '));

          if (Type instanceof Hand) {
            if (!Type.runner.tools) throw new Error('its @expressive/cli is too old to serve - update it.');

            for (const tool of await Type.runner.tools()) tools.push({ ...tool, path: [...at, ...tool.path] });
          } else if (!inner.has(Type)) tools.push(...(await gather(sample(Type), specs, at, inner, help ?? helpOf(Type))));
        } catch (error) {
          tools.push({ path: at, inputs: [], error: message(error) });
        }
    }

    return tools;
  };

  const tools = () => gather(sample(Root), [], [], new Set(), helpOf(Root));

  const run = async (args: string[], out: Output, invoked = name): Promise<number> => {
    const end = args.includes('--') ? args.indexOf('--') : args.length;
    const mcp = args.slice(0, end).includes('--mcp');
    const argv = mcp ? args.filter((arg, index) => index > end || arg != '--mcp') : args;
    const streams = mcp ? takeover() : undefined;
    const reader = new Reader(argv, process.cwd());
    const levels: Level[] = [];
    const path: Model[] = [];
    let about = helpOf(Root);
    let root: Model | undefined;

    const shown = () => {
      const names = reader.levels.map((level) => level.name).join(' ');
      const specs = reader.levels.map((level) => (level.inline ? level.specs.filter((spec) => spec.kind != 'cmd') : level.specs));

      return [names, specs, !!levels.at(-1)?.runs] as const;
    };

    const route = async () => {
      for (let Type = Root, named = invoked; ; ) {
        const level: Level = sample(Type);

        levels.push(level);

        const step = reader.enter(level.specs, named, Type.name);

        if (!step) {
          if (reader.help) throw new Help();

          const [extra] = reader.levels.at(-1)!.operands;

          if (level.runs || (mcp && extra === undefined)) return;

          if (!level.specs.some((spec) => spec.kind == 'cmd')) throw new TypeError(`${Type.name} has no run() method.`);

          if (extra === undefined) throw new Help();

          throw new Usage(reader.ended ? `Unexpected argument "${extra}".` : `Unknown command "${extra}".`);
        }

        const target = step.target as Target;
        const child = kebab(step.key);

        about = step.config.help;
        level.key = step.key;

        if (target.run) {
          reader.proceed(child);
          level.inline = true;
          return;
        }

        const path = `${reader.levels.map((level) => level.name).join(' ')} ${child}`;
        const Next = await load(Type, step.key, target, path);

        about ??= helpOf(Next);

        if (Next instanceof Hand) {
          const flags = [...(mcp ? ['--mcp'] : []), ...(reader.help ? ['--help'] : [])];

          throw new Delegate(Next.runner.run, [...flags, ...reader.rest()], path);
        }

        Type = Next;
        named = child;
      }
    };

    const host = async (streams: ReturnType<typeof takeover>) => {
      const [names, specs] = shown();
      const leaf = levels.at(-1)!;

      if (reader.help) throw new Help();
      if (reader.ended || reader.levels.at(-1)!.operands.length) throw new Usage('--mcp takes no arguments - each call gives its own.');

      const level = { ...leaf, specs: specs.at(-1)!, runs: leaf.runs || !!leaf.inline };
      const found = await gather(level, specs.slice(0, -1), [], new Set(), about);
      const tools = found.map((tool) => ({ ...tool, inputs: tool.inputs.filter(({ option }) => !option || !reader.given(option)) }));

      return serve(streams, names, about, tools, (rest) => run([...argv, ...rest], console, invoked));
    };

    const assign = (index: number) =>
      function (this: Model) {
        const { key } = levels[index];
        const Next = levels[index + 1]?.Type;

        path.push(this);

        return key ? { ...values[index], [key]: Next ? new Next(assign(index + 1)) : true } : values[index];
      };

    const quiet = Model.on({
      catch(error, kind) {
        return kind == 'setup' && path.includes(this) ? undefined : error;
      }
    });

    let values: Record<string, unknown>[];

    try {
      await route();

      if (streams) return await host(streams);

      const read = reader.finish();

      if (read === true) throw new Help();

      values = read;
      root = Root.new(assign(0));

      for (const level of path) await level.get(() => {});

      const { key, inline } = levels.at(-1)!;
      const target = path.at(-1) as Model & { run(): unknown };
      const run = inline ? SPECS.get(target)!.find((spec) => spec.key == key)!.target!.run! : target.run;
      const result = await run.call(target);

      if (result === undefined || result === true) return 0;
      if (result === false) return 1;
      if (typeof result == 'number') return result;

      throw new TypeError(`${target.constructor.name} run() returned ${result === null ? 'null' : typeof result} - print output and return a status.`);
    } catch (error) {
      streams?.restore();

      if (error instanceof Delegate) return error.run(error.argv, out, error.name);

      if (error instanceof Help) {
        const [names, specs, runs] = shown();

        specs[specs.length - 1] = await listing(levels.at(-1)!.Type, specs.at(-1)!);
        out.log(help(names, specs, runs, about));

        return 0;
      }

      out.error(error instanceof Usage ? `${error.message}\n${usage(...shown())}` : message(error));

      return error instanceof Usage || error instanceof Absent ? 2 : 1;
    } finally {
      streams?.restore();
      quiet();
      root?.set(null);
    }
  };

  return { run, tools };
}

/** A command shared by several packages - see {@link main}. */
interface Family {
  /** Root command name - the `bin` entry every member ships. */
  as: string;
  /** Package names to look for - matches with an `as` bin become commands. Default: own scope. */
  filter?: RegExp;
  /** Order in the root's listing - higher first, default 0, ties alphabetical. */
  priority?: number;
}

function family(meta: { url: string }, Type: Model.Type, { as, filter }: Family) {
  const self = owner(fileURLToPath(meta.url));
  const scope = self?.match(/^@[^/]+\//)?.[0];
  const targets = new Map<string, Target>([[self ? unscoped(self) : kebab(Type.name).replace(/^-/, ''), { from: Type }]]);

  filter ??= scope ? new RegExp('^' + scope.replace(/\./g, '\\.')) : undefined;

  if (filter)
    for (const [key, pkg] of discover(filter, as))
      if (!targets.has(key) && key != 'help' && !(key in Model.prototype)) targets.set(key, { peer: pkg });

  const Root = class extends Model {
    constructor(...args: any[]) {
      super(...args);

      for (const [key, target] of targets) (this as any)[key] = cmd(target as any);
    }
  };

  FAMILY.add(Root);

  return Object.defineProperty(Root, 'name', { value: as });
}

/**
 * Make `Type` a bin's command - run it when the calling module is the entry, and return it to export.
 *
 * The returned class carries its runner, so a family root of any copy of this package that imports the
 * bin hands it argv instead of parsing with its own inputs. Imported, nothing runs. Run as the entry,
 * argv sets `process.exitCode`. Entry means `import.meta.main` where the runtime has it, else the
 * module's real path equals the script's.
 *
 * With `as`, the entry is a root named `as` instead: `Type` as a command named after its package
 * (scope dropped), plus every installed package passing `filter` - default its own scope - whose `bin`
 * has an `as` entry. Running one imports only its bin. The root's help imports every bin, lists each
 * by its class's static `help` (else its package's `description`), and orders them by `priority`. A
 * package named `help` or after a Model member is skipped.
 *
 * @example
 * export default main(import.meta, Env, { as: 'expressive' });
 */
function main<T extends Model.Type>(meta: { url: string; main?: boolean }, Type: T, shared?: Family): T {
  const script = process.argv[1];
  const entry =
    meta.main ?? (!!script && existsSync(script) && realpathSync(fileURLToPath(meta.url)) == realpathSync(script));
  const { run, tools } = build(Type, kebab(Type.name).replace(/^-/, ''));

  Object.defineProperty(Type, RUNNER, { value: { run, tools, priority: shared?.priority }, configurable: true });

  if (entry)
    (shared ? build(family(meta, Type, shared), shared.as).run : run)(process.argv.slice(2), console).then((code) => {
      process.exitCode = code;
    });

  return Type;
}

export { command, main };
export type { Family, Output, Run };
