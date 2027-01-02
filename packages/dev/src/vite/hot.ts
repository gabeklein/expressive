import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { stat } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { styleText, types } from "node:util";
import { createServerModuleRunner, type DevEnvironment, type HotUpdateOptions, type Plugin, type ViteDevServer } from "vite";
import { ESModulesEvaluator, type EvaluatedModuleNode, type ModuleRunner } from "vite/module-runner";

type Node = { type: string; start: number; end: number; [key: string]: any };
type Class = Function & { new: (...args: unknown[]) => any };
type Stop = () => unknown;

/** What a server module's code calls after each class it declares, for the class to go on with - and through `at`, before each variable whose value it makes. */
type Take = (name: string, type: Class, text: string, uses: Read[], calls: Read[]) => Class;

/** What gets a variable or import, and members to follow from there. */
type Read = [get: () => any, path: string[]];

interface Fact {
  text: string;
  uses: unknown[];
}

interface Made {
  state: any;
  args: unknown[];
}

/** One run of a module: the Models it made at its top level, by variable, class and order, and what removes its listeners. */
interface Run {
  made: Map<string, Made>;
  /** Those of the last run not made again yet. */
  rest: Map<string, Made>;
  count: Map<string, number>;
  /** The variable being given its value. */
  at: string;
  /** Reads its variables and imports. */
  held: Read[];
  stops: Stop[];
  running: boolean;
  host: Host;
}

interface Host {
  made(run: Run, type: Class, args: unknown[], make: () => any): any;
}

type Update = Pick<HotUpdateOptions, "type" | "file" | "modules">;

export interface HotRunner {
  import(url: string): Promise<any>;
  /** Runs what `update` changed again, with every module importing it - where `renewed`, only those which haven't since. */
  reload(update: Update, renewed?: boolean): void;
  /** Has modules run again when next imported, with those importing them. */
  renew(ids: string[]): Promise<unknown>;
  /** Destroys every Model its modules hold, removes their listeners and runs what they dispose of. */
  close(): Promise<void>;
}

/** Tells one version of a file or folder from the next - by its change time and inode too, as a copy may keep its size and time of writing. */
export function stampOf(file: string) {
  const stat = statSync(file, { throwIfNoEntry: false });

  return stat && `${stat.mtimeMs} ${stat.size} ${stat.ctimeMs} ${stat.ino}`;
}

/** Waits until `files` have gone unwritten for 100ms, as one still being saved may be gone, or lack its gate. */
export async function unwritten(files: string[]) {
  const young = (file: string) => {
    const found = statSync(file, { throwIfNoEntry: false });

    return !found || Math.abs(Date.now() - found.mtimeMs) < 100;
  };
  let last;

  while (files.some(young)) {
    const now = files.map(stampOf).join();

    if (now === last) break;

    last = now;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

/** Has a save within 50ms of the last seen, as by a formatter run on save - the watcher drops that one. */
export function resaved({ watcher }: ViteDevServer) {
  const checks = new Map<string, NodeJS.Timeout>();

  watcher.on("change", file => {
    const reported = stampOf(file);

    const check = (last = reported) => {
      clearTimeout(checks.get(file));
      checks.set(
        file,
        setTimeout(() => {
          const now = stampOf(file);

          checks.delete(file);

          if (!now || now === reported) return;
          if (now === last) watcher.emit("change", file);
          else check(now);
        }, 75).unref(),
      );
    };

    check();
  });
}

/** A file's size, once it has text or has gone 100ms without - a save empties it before writing it. */
async function written(file: string) {
  for (let n = 0; ; n++) {
    const found = await stat(file).catch(() => undefined);

    if (!found?.isFile() || found.size || n == 10 || Math.abs(Date.now() - found.mtimeMs) >= 100) return found?.size;

    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

/** Loads the copy of mvc the app's modules do, or else this package's. */
const ENTRY = "/.expressive/hot.ts";
const FALLBACK = `${fileURLToPath(import.meta.url)}?hot`;

export const SERVER_HOT = "expressive:server-hot";

const RETIRE = Symbol.for("@expressive/mvc.retire");
const OWN = Symbol.for("@expressive/mvc.own");

const runs = new AsyncLocalStorage<Run>();
const installed = new WeakSet<object>();

let servers = 0;

/** What an import was, of a class just made or replaced. */
const UNKNOWN = Symbol();

const running = () => {
  const run = runs.getStore();

  return run?.running ? run : undefined;
};

const own = (stop: Stop) => void running()?.stops.push(stop);

/** Has `Model` match what a module makes and registers at its top level with the module's last run. */
function install(Model: any) {
  if (installed.has(Model)) return;

  installed.add(Model);
  (globalThis as any)[OWN] = own;

  const create = Model.new;
  const { on } = Model;

  Model.new = function (this: Class, ...args: unknown[]) {
    const run = running();
    const make = () => create.apply(this, args);

    return run ? run.host.made(run, this, args, () => runs.exit(make)) : make();
  };

  Model.on = function (...args: unknown[]) {
    const stop = on.apply(this, args);

    own(stop);
    return stop;
  };

  for (const key of ["get", "set"]) {
    const method = Model.prototype[key];

    Object.defineProperty(Model.prototype, key, {
      configurable: true,
      writable: true,
      value(...args: unknown[]) {
        const out = method.apply(this, args);

        if (typeof out == "function" && args.some(arg => typeof arg == "function")) own(out);
        return out;
      },
    });
  }
}

const plain = (value: object) => !types.isProxy(value) && [Object.prototype, Array.prototype].includes(Object.getPrototypeOf(value));

/** Whether two runs passed the same - the same value, or plain data written there alike. A function made again is another, as what it reads may differ, and so is data in `shared`, which others may change. */
function same(a: any, b: any, shared: WeakSet<object>, seen = new Map<unknown, unknown>()): boolean {
  if (Object.is(a, b) || (seen.has(a) && seen.get(a) === b)) return true;
  if (!a || !b || typeof a != "object" || typeof b != "object" || !plain(a) || shared.has(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;

  const keys = Object.keys(a);

  seen.set(a, b);
  return keys.length === Object.keys(b).length && keys.every(key => key in b && same(a[key], b[key], shared, seen));
}

function retire(state: any): ((next: any) => void) | void {
  if (state.get(null)) return;

  try {
    if (state[RETIRE]) return state[RETIRE]();

    state.set(null);
  } catch (error) {
    console.error(error);
  }
}

/**
 * Runs a dev server's modules so that an edit runs its own file again and those importing it, no others.
 *
 * A Model such a module makes at its top level with `X.new()` is the live one from its last run, where class and arguments are the same and nothing it holds was replaced.
 */
export function hotRunner(environment: DevEnvironment): HotRunner {
  const { root, logger } = environment.config;
  const server = ++servers;
  const last = new Map<string, Run>();
  /** The run begun last - one overtaken by an edit while it loaded keeps nothing. */
  const latest = new Map<string, Run>();
  /** Modules the host imported, by URL, with their ids - as the runner knows one imported before by another URL. */
  const roots = new Map<string, string>();
  const broken = new Set<string>();
  const loading = new Set<Promise<unknown>>();
  const replaced = new Set<Function>();
  const live = new Set<WeakRef<any>>();
  /** Marks each class anew as its file runs - for what calls its methods, as an edit to one leaves the class itself the same. */
  const versions = new WeakMap<Function, symbol>();
  const facts = new Map<string, Fact>();
  /** Classes with imports not there yet as they were declared, as in a cycle - taken to be as before, until all has run. */
  const late = new Map<string, { id: string; fact: Fact; reads: Map<number, () => unknown> }>();
  /** Classes to replace as they run again, since such an import turned out to differ. */
  const forced = new Set<string>();
  const tried = new Set<string>();
  const over = new Set<string>();
  /** Modules one that ran again used to import. */
  const suspects = new Set<string>();
  const overtaken = new Set<unknown>();
  const listening: Stop[] = [];

  /** Plain data in variables, which a Model made with it shares with whatever else reads them. */
  const shared = new WeakSet<object>();

  const share = (from: unknown) => {
    const found = new Set([from]);

    for (const value of found) {
      if (!value || typeof value != "object" || shared.has(value) || !plain(value)) continue;

      shared.add(value);
      for (const each of Object.values(Object.getOwnPropertyDescriptors(value))) found.add(each.value);
    }
  };

  let reloads = 0;
  let turns = 0;
  let failure: { turn: number; line: string } | undefined;

  /** Out of any request, so that what a module loaded during one makes outlives it. */
  const outside = AsyncLocalStorage.snapshot();

  let Model: any;
  let accept: undefined | ((id: string, classes: Record<string, Class>, replace?: string[]) => Record<string, Class>);
  let queue: Promise<unknown> = Promise.resolve();
  let ready: Promise<void> | undefined;

  const stale = (value: object) => {
    for (let type = value.constructor; type; type = Object.getPrototypeOf(type)) if (replaced.has(type)) return true;
  };

  /** Whether `value` is, or holds, an instance of a class replaced - read from what is stored, so nothing lazy starts. */
  const holds = (value: any, seen = new Set<unknown>()): boolean => {
    if (typeof value == "function") return replaced.has(value);
    if (!value || typeof value != "object" || seen.has(value)) return false;

    seen.add(value);

    if (value instanceof Map) return [...value].flat().some(item => holds(item, seen));
    if (value instanceof Set) return [...value].some(item => holds(item, seen));
    if (!(value instanceof Model)) return (plain(value) || versions.has(value.constructor)) && Object.values(value).some(item => holds(item, seen));
    if (stale(value) || value.get(null)) return !!stale(value);

    return [...Object.keys(value.get()), ...Object.getOwnPropertyNames(value).filter(key => key[0] == "_")].some(key => holds(value[key], seen));
  };

  const kept = (state: any) => !state.get(null) && !(replaced.size && holds(state));

  const host: Host = {
    made(run, type, args, make) {
      const place = `${run.at} ${type.name}`;
      const nth = run.count.get(place) ?? 0;
      const key = `${place} ${nth}`;
      const prev = run.rest.get(key);

      run.count.set(place, nth + 1);
      run.rest.delete(key);
      run.held.forEach(read => share(follow(read)));

      if (prev?.state.constructor === type && same(prev.args, args, shared) && kept(prev.state)) {
        run.made.set(key, prev);
        return prev.state;
      }

      const give = prev && retire(prev.state);

      if (prev) over.add(type.name);

      const state = make();

      if (prev?.state.constructor === type) give?.(state);

      run.made.set(key, { state, args });
      return state;
    },
  };

  const end = (run: Pick<Run, "stops" | "rest">) => {
    for (const stop of run.stops) stop();
    for (const { state } of run.rest.values()) retire(state);
  };

  /** When Vite last had a module's code out of date, as an edit to it or to what it imports does - where `code` is what it has now. None where Vite doesn't say, so that no old run is kept. */
  const versionOf = (id: string, code?: string) => {
    const node = environment.moduleGraph.getModuleById(id);
    const text = (code: string) => code.slice(0, code.lastIndexOf("//# sourceMappingURL="));

    if (typeof node?.lastInvalidationTimestamp != "number") return;

    // The map names the URL a file was asked for by.
    if (code === undefined || (node.transformResult && text(node.transformResult.code) === text(code))) return `${node.lastInvalidationTimestamp} ${node.lastHMRTimestamp}`;
  };

  /** The version each module last ran. */
  const ranAs = new WeakMap<EvaluatedModuleNode, string | undefined>();

  const evaluator = new (class extends ESModulesEvaluator {
    async runInlinedModule(context: any, code: string, module?: Readonly<EvaluatedModuleNode>) {
      const { id } = module!;
      const before = last.get(id);

      ranAs.set(module!, versionOf(id, code));

      const run: Run = { made: new Map(), rest: new Map(before?.made), count: new Map(), at: "", held: [], stops: [], running: true, host };

      const take: Take = (name, type, text, uses, calls) => {
        const key = `${id} ${name}`;
        const prior = facts.get(key);
        const reads = new Map<number, () => unknown>();
        const known = !forced.delete(key) && prior?.text === text && !prior.uses.includes(UNKNOWN) ? prior.uses : undefined;
        const found = [
          ...uses.map(read => () => follow(read)),
          ...calls.map(read => () => {
            const value = follow(read);

            return versions.get(value) ?? versions.get(value?.constructor);
          }),
        ].map((read, i) => {
          const value = read();

          if (value !== undefined) return value;

          reads.set(i, read);
          return known?.[i];
        });

        const changed = !!prior && !known?.every((value, i) => Object.is(value, found[i]));
        const fact = { text, uses: changed || !prior ? found.map((value, i) => (reads.has(i) ? UNKNOWN : value)) : found };

        facts.set(key, fact);
        late.delete(key);
        if (reads.size) late.set(key, { id, fact, reads });

        const kept = accept!(`${server}:${id}`, { [name]: type }, changed ? [name] : [])[name];

        versions.set(kept, Symbol());
        return kept;
      };

      const abandon = () => end({ stops: run.stops, rest: new Map([...run.made].filter(([key, { state }]) => before?.made.get(key)?.state !== state)) });

      latest.set(id, run);
      if (accept) context.__vite_ssr_import_meta__.expressive = Object.assign(take, {
        at: (name: string) => void (run.at = name),
        held: (reads: Read[]) => void (run.held = reads),
      });

      try {
        await outside(() => runs.run(run, () => super.runInlinedModule(context, code)));
      } catch (error) {
        if (latest.get(id) !== run) {
          overtaken.add(error);
          abandon();
          throw error;
        }

        run.stops.forEach(stop => stop());
        broken.add(id);
        last.set(id, { ...run, made: new Map([...run.rest, ...run.made]), stops: before?.stops ?? [] });
        throw error;
      } finally {
        run.running = false;
      }

      if (latest.get(id) !== run) return abandon();

      run.held.forEach(read => share(follow(read)));
      last.set(id, run);
      end({ stops: before?.stops ?? [], rest: run.rest });
    }

    runExternalModule(file: string) {
      return runs.exit(() => super.runExternalModule(file));
    }
  })();

  const runner: ModuleRunner = createServerModuleRunner(environment, { evaluator, hmr: { logger: false } });

  const invalidate = runner.evaluatedModules.invalidateModule.bind(runner.evaluatedModules);

  // A module asked for by two URLs at once is fetched for each, and the runner would drop the run begun with the first answer as the second arrives.
  runner.evaluatedModules.invalidateModule = node => {
    const version = node.promise && ranAs.get(node);

    if (!version || version !== versionOf(node.id)) invalidate(node);
  };

  const prepare = async () => {
    const { mvc, hot } = await runner.import(ENTRY).catch(() => runner.import(FALLBACK));

    broken.clear();

    ({ Model } = mvc);
    ({ accept } = hot);
    accept!("", {});
    install(Model);

    listening.push(
      hot.replaced(({ id, name, prev }: { id: string; name: string; prev: Function }) => {
        if (!id.startsWith(`${server}:`)) return;

        replaced.add(prev);
        over.add(name);
      }),
      Model.on((state: any) => {
        const ref = new WeakRef(state);

        live.add(ref);
        return () => live.delete(ref);
      }),
    );
  };

  const load = (url: string) => {
    const loaded = runner.import(url);
    const settled: Promise<unknown> = loaded.then(() => {}, () => {}).then(() => loading.delete(settled));

    loading.add(settled);
    return loaded;
  };

  /** Lets what is loading finish - for a second, as a module may never. */
  const loaded = () => Promise.race([Promise.all(loading), new Promise(resolve => setTimeout(resolve, 1000).unref())]);

  const dispose = async (url: string) => {
    const { disposeMap, dataMap } = runner.hmrClient!;
    const stop = disposeMap.get(url);

    disposeMap.delete(url);

    try {
      await stop?.(dataMap.get(url));
    } catch (error) {
      console.error(error);
    }
  };

  /** Drops modules and all importing them, each to run again when next imported. */
  const drop = async (ids: Iterable<string>) => {
    await loaded();

    const { evaluatedModules: modules } = runner;
    const dropped = new Set<EvaluatedModuleNode>();
    const add = (id: string) => {
      const node = modules.getModuleById(id);

      if (!node || dropped.has(node)) return;

      dropped.add(node);
      node.importers.forEach(add);
    };

    for (const id of ids) add(id);

    for (const { url } of dropped) await dispose(url);

    for (const node of dropped) {
      environment.moduleGraph.getModuleById(node.id)?.importedModules.forEach(({ id }) => suspects.add(id!));
      node.imports.forEach(id => modules.getModuleById(id)!.importers.delete(node.id));
      invalidate(node);
      broken.delete(node.id);
    }

    return dropped.size;
  };

  const ran = (id: string) => !!runner.evaluatedModules.getModuleById(id)?.promise;

  /** Imports the host's modules again. Where one fails as a class kept its last run's imports, that class is replaced first. */
  const rerun = async (): Promise<void> => {
    try {
      for (const [url, id] of roots) if (!ran(id)) await load(url);
    } catch (error) {
      await loaded();

      const found = overtaken.has(error) ? [] : [...resolve(true)];

      if (!found.length) throw error;

      await drop([...found, ...broken]);
      await rerun();
    }
  };

  /** Reads the imports not there as their classes were declared, and gives the modules of those to replace for it - each once. After a failed run, leaves those still not there. */
  const resolve = (failed = false) => {
    const found = new Set<string>();

    for (const [key, { id, fact, reads }] of late)
      for (const [i, read] of reads) {
        const value = read();

        if (failed && value === undefined) continue;
        if (fact.uses[i] !== UNKNOWN && !Object.is(fact.uses[i], value) && !tried.has(key)) {
          tried.add(key);
          forced.add(key);
          found.add(id);
        }

        fact.uses[i] = value;
        reads.delete(i);
        if (!reads.size) late.delete(key);
      }

    return found;
  };

  /** Runs modules again which hold an instance of a class replaced, so its holder starts over, then destroys such instances left. */
  const settle = async () => {
    const again = new Set<string>();

    while (true) {
      await loaded();

      const holding = resolve();

      if (!holding.size) for (const [id, { made }] of last)
        for (const [key, { state }] of made)
          if (!kept(state))
            if (again.has(id) || !ran(id)) {
              retire(state);
              made.delete(key);
            } else holding.add(id);

      if (!holding.size) break;

      holding.forEach(id => again.add(id));
      await drop(holding);
      await rerun();
    }

    for (const ref of live) {
      const state = ref.deref();

      if (state && stale(state)) retire(state);
    }

    replaced.clear();
    tried.clear();
  };

  const queued = <T>(step: () => T | Promise<T>): Promise<T> => {
    const done = queue.then(step);

    queue = done.catch(() => {});
    return done;
  };

  const settled = async () => {
    if (replaced.size || late.size) await queued(() => (!broken.size ? settle() : undefined));
  };

  const release = (id: string) => {
    const { stops, made } = last.get(id)!;

    end({ stops, rest: made });
    last.delete(id);
    latest.delete(id);
  };

  const forget = (file: string) => {
    for (const [url, id] of roots) if (runner.evaluatedModules.getModuleById(id)?.file === file) roots.delete(url);
    for (const id of last.keys()) if (runner.evaluatedModules.getModuleById(id)!.file === file) release(id);
  };

  /** Every module the roots import, by their code or as they ran. */
  const reached = () => {
    const { evaluatedModules: modules } = runner;
    const found = new Set(roots.values());

    for (const id of found) {
      environment.moduleGraph.getModuleById(id)?.importedModules.forEach(({ id }) => id && found.add(id));
      modules.getModuleById(id)?.imports.forEach(id => found.add(id));
    }

    return found;
  };

  /** Lets go of modules nothing imports any more. Waits for the last of the files saved together, as one may import what another no longer does. */
  const sweep = async () => {
    if (reloads > 1) return;

    const kept = reached();

    for (const id of suspects) {
      suspects.delete(id);

      if (kept.has(id) || !last.has(id)) continue;

      const imported = environment.moduleGraph.getModuleById(id)?.importedModules;

      await drop([id]);
      release(id);
      imported?.forEach(({ id }) => suspects.add(id!));
    }
  };

  const reload = async ({ type, file, modules }: Update, renewed?: boolean) => {
    const start = performance.now();
    const at = relative(root, file);

    if (type !== "update") {
      const importing = [...modules.flatMap(({ importers }) => [...importers]), ...[...broken].map(id => environment.moduleGraph.getModuleById(id)!)];

      for (const each of [...modules, ...importing]) environment.moduleGraph.invalidateModule(each);
    }

    const count = await queued(() => drop([...(renewed ? [] : modules.map(({ id }) => id!)), ...broken]));

    if (!count && !renewed) return;

    const turn = ++turns;

    if (type === "delete") forget(file);

    try {
      await rerun();
      await settled();
      await queued(sweep);
    } catch (error) {
      tried.clear();
      if (!overtaken.delete(error)) failure = { turn, line: `${at} changed, and the server's code no longer runs. What it held stays. ${(error as Error).stack}` };
      return;
    }

    const importers = count > 1 ? ` with ${count - 1} importing it` : "";
    const fresh = over.size ? ` - started over: ${[...over].join(", ")}` : "";

    over.clear();
    logger.info(`${styleText("green", "ran again")} ${at}${importers} in ${Math.round(performance.now() - start)}ms${fresh}`, { timestamp: true });
  };

  return {
    async import(url) {
      await (ready ??= prepare());

      const found = await environment.pluginContainer.resolveId(url);

      await queue;
      if (found) roots.set(url, found.id);

      const module = await load(url);

      await settled();
      return module;
    },
    reload(update, renewed) {
      reloads++;
      void reload(update, renewed).finally(() => {
        if (--reloads) return;
        if (failure && (failure.turn === turns || broken.size)) logger.error(failure.line, { timestamp: true });

        failure = undefined;
      });
    },
    renew: ids => queued(() => drop(ids)),
    async close() {
      latest.clear();
      for (const id of last.keys()) release(id);
      for (const stop of listening) stop();
      for (const url of [...runner.hmrClient!.disposeMap.keys()]) await dispose(url);
    },
  };
}

const TOP = /^(Export(Named|Default)Declaration|ClassDeclaration|VariableDeclaration|FunctionDeclaration)$/;

/** Calls `see` with each node in `node`, names of members and properties left out. */
function walk(node: any, see: (node: Node) => boolean | void): void {
  if (Array.isArray(node)) return node.forEach(each => walk(each, see));
  if (!node || typeof node != "object" || see(node)) return;

  for (const [key, value] of Object.entries(node)) if (value && typeof value == "object" && (node.computed || (key != "key" && key != "property"))) walk(value, see);
}

/** What code at a module's top level depends on. */
interface Part {
  text: string;
  names: Set<string>;
  /** Members it reads of anything, by name. */
  members: Set<string>;
  /** Those it reads of `this` or `super`. */
  own: Set<string>;
  /** Names it may call methods of. */
  calls: Set<string>;
  /** What it reads outside any function - names, or members by path as `limits.max`, so that one copying a number doesn't count on the object it is in. None for what makes a variable's value, as that value is read itself. */
  reads?: Set<string>;
}

function named(node: unknown): Set<string> {
  const found = new Set<string>();

  walk(node, ({ type, name }) => void (type === "Identifier" && found.add(name)));
  return found;
}

const FUNCTION = /^(Arrow)?Function/;

/** Adds what `node` reads to `part`. */
function members(node: unknown, { members, own, calls }: Part) {
  walk(node, ({ type, object, property, properties, computed }) => {
    if (type === "ObjectPattern") for (const { key } of properties) if (key) members.add(key.name);
    if (type !== "MemberExpression") return;

    let from = object;

    while (from.object || from.callee) from = from.object || from.callee;
    if (from.name) calls.add(from.name);

    const name = computed ? property.value : property.name;

    if (name !== undefined) members.add(name);
    if (object.type === "ThisExpression" || object.type === "Super") own.add(name);
  });
}

/** The value `path` leads to, or the object before a getter or in a Proxy there, as running those might do something. */
function follow([get, path]: Read) {
  let value = get();

  for (const key of path) {
    if (!value || !/^(object|function)$/.test(typeof value) || types.isProxy(value)) return value;

    const found = Object.getOwnPropertyDescriptor(value, key);

    if (!found || found.get) return value;

    value = found.value;
  }

  return value;
}

/** The names and paths `nodes` read as they run, and names alone for functions there. */
function paths(nodes: Node[]) {
  const found = new Set<string>();
  const path = (node: Node): string | undefined => {
    if (node.type === "Identifier") return node.name;

    const key = node.type !== "MemberExpression" ? undefined : node.computed ? node.property.value : node.property.name;
    const from = key !== undefined && /^\w+$/.test(key) ? path(node.object) : undefined;

    return from && `${from}.${key}`;
  };

  const see = (node: Node): boolean | void => {
    if (FUNCTION.test(node.type)) {
      named(node).forEach(name => found.add(name));
      return true;
    }

    if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
      walk([node.callee.object, node.callee.computed && node.callee.property, node.arguments], see);
      return true;
    }

    const read = path(node);

    if (read) found.add(read);
    return !!read;
  };

  walk(nodes, see);
  return found;
}

/** Names `node` assigns to, or to a member of. */
function assigned(node: Node) {
  const found = new Set<string>();

  walk(node, ({ type, left, argument, operator }) => {
    let to = type === "AssignmentExpression" ? left : type === "UpdateExpression" || operator === "delete" ? argument : undefined;

    while (to?.object) to = to.object;
    if (to) named(to).forEach(name => found.add(name));
  });

  return found;
}

/** Names `node` uses as it runs, not those in functions it makes. */
function handed(node: Node) {
  const found = new Set<string>();

  walk(node, ({ type, name }) => {
    if (type === "Identifier") found.add(name);
    return FUNCTION.test(type);
  });

  return found;
}

/** Whether running `node` calls anything, not counting functions it makes. */
function makesAny(node: Node) {
  let found = false;

  walk(node, ({ type }) => {
    found ||= type === "CallExpression" || type === "NewExpression";
    return found || FUNCTION.test(type) || /^Class/.test(type);
  });

  return found;
}

/** Members a patch carries to live instances - a change to any other replaces the class. */
const carried = (member: Node) => member.type === "MethodDefinition" && member.kind !== "constructor" && !member.computed && !(member.key.name === "new" && !member.static);

/** What a class makes its instances from. */
const makes = (type: Node): Node[] => [type.superClass, ...type.decorators, ...type.body.body.filter((member: Node) => !carried(member))].filter(Boolean);

/**
 * Gives each class of a server module its last run's identity right where it is declared, so a line below - a table's connection, a Model made - has the one that stays.
 *
 * With it goes what tells whether its fields changed: the source of all they use in the module, and the values they import.
 */
export function serverHot(): Plugin {
  const full = new Set<string>();

  return {
    name: SERVER_HOT,
    apply: "serve",
    enforce: "post",
    applyToEnvironment: ({ name, config }) => name === "ssr" && config.server.hmr !== false,
    configResolved({ plugins }) {
      for (const plugin of plugins) if (/^@expressive\/\w+:hot$/.test(plugin.name)) plugin.applyToEnvironment = ({ config }) => config.consumer === "client";
    },
    resolveId: id => (id === ENTRY || id === FALLBACK ? id : undefined),
    async load(id) {
      if (id === ENTRY || id === FALLBACK) return `import * as mvc from "@expressive/mvc";import * as hot from "@expressive/mvc/hot";export { mvc, hot };`;

      const file = id.split("?")[0];
      const size = await written(file);

      if (!/\.[cm]?[jt]sx?$/.test(file)) return;
      if (size) full.add(file);
      else if (size === 0 && full.has(file)) throw new Error(`${file} is empty, and may not be saved yet. To leave it with no code, write \`export {}\`.`);
    },
    transform(code, id) {
      if (!/\.[cm]?[jt]sx?$/.test(id.split("?")[0]) || id.includes("/node_modules/")) return;

      const { body } = this.parse(code) as unknown as { body: Node[] };
      const parts = new Map<string, Part[]>();
      const methods = new Map<string, Part[]>();
      /** Code which assigns to a name, and statements which hand it to other code - that a class is handed to doesn't count. */
      const writes = new Map<string, Part[]>();
      const hands = new Map<string, Part[]>();
      const imports = new Set<string>();
      const declared = new Set<string>();
      const supers = new Map<string, Set<string>>();
      const classes: { name: string; type: Node; end: number }[] = [];
      const add = <K>(to: Map<K, Part[]>, key: K, part: Part) => void (to.get(key)?.push(part) ?? to.set(key, [part]));
      const part = (nodes: Node[]): Part => ({
        text: nodes.map(({ start, end }) => code.slice(start, end)).join("\n"),
        names: named(nodes),
        members: new Set(),
        own: new Set(),
        calls: new Set(),
      });
      const plainly = (node: Node) => {
        const made = part([node]);

        members(node, made);
        made.names.forEach(name => made.calls.add(name));
        return made;
      };
      const plains = new Set<string>();
      /** Variables which may hold something made anew as the module runs, functions written there aside - those are read by their code. */
      const held = new Set<string>();
      const enter = (name: string, type: Node, end?: number) => {
        const from = type.superClass?.name;

        if (end) classes.push({ name, type, end });

        if (!type.superClass || (from && (plains.has(from) || !(imports.has(from) || supers.has(from) || parts.has(from))))) {
          plains.add(name);
          supers.set(name, new Set());
          return add(parts, name, plainly(type));
        }

        const fields = part(makes(type));

        fields.reads = paths(makes(type));

        for (const member of type.body.body) {
          if (!member.computed && member.key) declared.add(member.key.name ?? member.key.value);
          if (carried(member)) add(methods, member.key.name ?? member.key.value, plainly(member.value));
          else if (member.kind === "constructor" || (member.key?.name !== "new" && !FUNCTION.test(member.value?.type))) members(member, fields);
        }

        members(type.superClass, fields);
        supers.set(name, named(type.superClass));
        add(parts, name, fields);
      };

      for (const top of body) {
        if (top.type === "ImportDeclaration") for (const { local } of top.specifiers) imports.add(local.name);
        if (/^(Import|ExportAll)/.test(top.type)) continue;

        const node: Node = top.declaration ?? top;

        if (node.type === "ClassDeclaration") {
          if (node.id) enter(node.id.name, node, top.end);
          continue;
        }

        if (node.type === "FunctionDeclaration" && node.id) add(parts, node.id.name, plainly(node));
        else if (node.type === "VariableDeclaration")
          for (const one of node.declarations)
            if (one.init?.type === "ClassExpression" && one.id.type === "Identifier") enter(one.id.name, one.init, node.kind === "const" ? undefined : top.end);
            else {
              const made = plainly(one);
              const value = !FUNCTION.test(one.init?.type);

              if (value) made.reads = new Set();

              for (const name of named(one.id)) {
                add(parts, name, made);
                if (value) held.add(name);
              }
            }

        const made = { ...plainly(node), reads: new Set<string>() };

        for (const name of assigned(node)) add(writes, name, made);
        if (!TOP.test(top.type)) for (const name of handed(node)) add(hands, name, made);
      }

      const edits: { start: number; end: number; text: string }[] = [];

      const about = (name: string) => (parts.has(name) || imports.has(name) ? [parts, writes, ...(supers.has(name) ? [] : [hands])].flatMap(each => each.get(name) ?? []) : []);

      const first = /^(#!.*\n)?/.exec(code)![0].length;
      const reads = (names: Iterable<string>) => `[${[...names].filter(name => [imports, held].some(each => each.has(name.split(".")[0])))
          .map(name => name.split("."))
          .map(([name, ...path]) => `[() => { try { return ${name}; } catch {} }, ${JSON.stringify(path)}]`)}]`;

      if (classes.length) edits.push({ start: first, end: first, text: `let ${classes.map(({ name }) => `__kept_${name}`)};` });
      if (held.size || body.some(makesAny))
        edits.push({ start: first, end: first, text: `import.meta.expressive?.held(${reads([...held, ...imports])});` });

      for (const { name, type, end } of classes) {
        const used = new Set([name]);
        const read = new Set<string>();
        const reached = new Set(about(name));

        for (const { names, members, reads = names } of reached) {
          reads.forEach(each => read.add(each));
          for (const each of names) {
            used.add(each);
            about(each).forEach(part => reached.add(part));
          }
          for (const each of members) methods.get(each)?.forEach(part => reached.add(part));
        }

        const calls = new Set([...reached].flatMap(({ calls }) => [...calls]));

        if ([...reached].some(({ own }) => [...own].some(each => !declared.has(each)))) for (const each of used) supers.get(each)?.forEach(name => calls.add(name));

        const text = createHash("sha256").update([...reached].map(({ text }) => text).join("\n")).digest("base64url");

        edits.push({ start: end, end, text: `;__kept_${name} = ${name} = import.meta.expressive?.("${name}", ${name}, "${text}", ${reads(read)}, ${reads([...calls].filter(name => imports.has(name)))}) ?? ${name};` });

        const own = (node: unknown) =>
          walk(node, node => {
            if (node.type === "Property" && node.shorthand && named(node.value).has(name)) {
              const { start } = node;

              edits.push({ start, end: start, text: `${node.key.name}: ` });
              own(node.value);
              return true;
            }
            if (node.type === "Identifier" && node.name === name) edits.push({ start: node.start, end: node.end, text: `__kept_${name}` });
          });

        for (const member of type.body.body) if (carried(member)) own(member.value);
      }

      const insert = (at: number, text: string) => edits.push({ start: at, end: at, text });

      for (const top of body) {
        const node: Node = top.declaration ?? top;
        const values: [string, Node][] =
          node.type === "VariableDeclaration" ? node.declarations.map(({ id, init }: Node) => [[...named(id)].join(), init]) :
          top.type === "ExportDefaultDeclaration" ? [["default", node]] :
          [];

        const made = values.filter(([, value]) => value && makesAny(value));

        if (made.length) insert(top.end, ";import.meta.expressive?.at(\"\");");

        for (const [name, { start, end }] of made) {
          insert(end, ")");
          insert(start, `(import.meta.expressive?.at("${name}"), `);
        }
      }

      if (!edits.length) return;

      let out = code;

      for (const { start, end, text } of edits.sort((a, b) => b.start - a.start || b.end - a.end)) out = out.slice(0, start) + text + out.slice(end);

      return { code: out, map: null };
    },
  };
}
