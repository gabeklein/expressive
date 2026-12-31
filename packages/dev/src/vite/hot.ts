import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { styleText } from "node:util";
import { createServerModuleRunner, type DevEnvironment, type HotUpdateOptions, type Plugin } from "vite";
import { ESModulesEvaluator, type EvaluatedModuleNode, type ModuleRunner } from "vite/module-runner";

type Node = { type: string; start: number; end: number; [key: string]: any };
type Class = Function & { new: (...args: unknown[]) => any };
type Stop = () => unknown;

/** What a server module's code calls after each class it declares, for the class to go on with. */
type Take = (name: string, type: Class, text: string, uses: (() => unknown)[], calls: (() => any)[]) => Class;

interface Made {
  state: any;
  args: unknown[];
}

/** One run of a module: the Models it made at its top level, by class and order, and what removes its listeners. */
interface Run {
  made: Map<string, Made>;
  /** Those of the last run not made again yet. */
  rest: Map<string, Made>;
  count: Map<string, number>;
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
  /** Runs what `update` changed again, with every module importing it. */
  reload(update: Update): void;
  /** Has modules run again when next imported, with those importing them. */
  renew(ids: string[]): Promise<unknown>;
  /** Destroys every Model its modules hold, removes their listeners and runs what they dispose of. */
  close(): Promise<void>;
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

const plain = (value: object) => [Object.prototype, Array.prototype].includes(Object.getPrototypeOf(value));

/** Whether two runs read the same - the same value, or plain data alike. A function made again is another, as what it reads may differ. */
function same(a: any, b: any, seen = new Map<unknown, unknown>()): boolean {
  if (Object.is(a, b) || (seen.has(a) && seen.get(a) === b)) return true;
  if (!a || !b || typeof a != "object" || typeof b != "object" || !plain(a) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;

  const keys = Object.keys(a);

  seen.set(a, b);
  return keys.length === Object.keys(b).length && keys.every(key => key in b && same(a[key], b[key], seen));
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
  const roots = new Set<string>();
  const broken = new Set<string>();
  const loading = new Set<Promise<unknown>>();
  const replaced = new Set<Function>();
  const live = new Set<WeakRef<any>>();
  /** Marks each class anew as its file runs - for what calls its methods, as an edit to one leaves the class itself the same. */
  const versions = new WeakMap<Function, symbol>();
  const facts = new Map<string, { text: string; uses: unknown[] }>();
  const over = new Set<string>();
  /** Modules one that ran again used to import. */
  const suspects = new Set<string>();
  const overtaken = new Set<unknown>();
  const listening: Stop[] = [];

  let reloads = 0;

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
    if (!(value instanceof Model)) return plain(value) && Object.values(value).some(item => holds(item, seen));
    if (stale(value) || value.get(null)) return !!stale(value);

    return [...Object.keys(value.get()), ...Object.getOwnPropertyNames(value).filter(key => key[0] == "_")].some(key => holds(value[key], seen));
  };

  const kept = (state: any) => !state.get(null) && !(replaced.size && holds(state));

  const host: Host = {
    made(run, type, args, make) {
      const nth = run.count.get(type.name) ?? 0;
      const key = `${type.name} ${nth}`;
      const prev = run.rest.get(key);

      run.count.set(type.name, nth + 1);
      run.rest.delete(key);

      if (prev?.state.constructor === type && same(prev.args, args) && kept(prev.state)) {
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

  const evaluator = new (class extends ESModulesEvaluator {
    async runInlinedModule(context: any, code: string, module?: Readonly<EvaluatedModuleNode>) {
      const { id } = module!;
      const before = last.get(id);
      const run: Run = { made: new Map(), rest: new Map(before?.made), count: new Map(), stops: [], running: true, host };

      const take: Take = (name, type, text, uses, calls) => {
        const key = `${id} ${name}`;
        const prior = facts.get(key);
        const next = {
          text,
          uses: [
            ...uses.map(read => read() ?? Symbol()),
            ...calls.map(read => {
              const value = read();

              return versions.get(value) ?? versions.get(value?.constructor);
            }),
          ],
        };

        facts.set(key, next);

        const kept = accept!(`${server}:${id}`, { [name]: type }, prior && (prior.text !== text || !same(prior.uses, next.uses)) ? [name] : [])[name];

        versions.set(kept, Symbol());
        return kept;
      };

      const abandon = () => end({ stops: run.stops, rest: new Map([...run.made].filter(([key, { state }]) => before?.made.get(key)?.state !== state)) });

      latest.set(id, run);
      if (accept) context.__vite_ssr_import_meta__.expressive = take;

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

      last.set(id, run);
      end({ stops: before?.stops ?? [], rest: run.rest });
    }

    runExternalModule(file: string) {
      return runs.exit(() => super.runExternalModule(file));
    }
  })();

  const runner: ModuleRunner = createServerModuleRunner(environment, { evaluator, hmr: { logger: false } });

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
      modules.invalidateModule(node);
      broken.delete(node.id);
    }

    return dropped.size;
  };

  const ran = (id: string) => !!runner.evaluatedModules.getModuleById(id)?.promise;

  const rerun = async () => {
    for (const url of roots) if (!runner.evaluatedModules.getModuleByUrl(url)?.promise) await load(url);
  };

  /** Runs modules again which hold an instance of a class replaced, so its holder starts over, then destroys such instances left. */
  const settle = async () => {
    const again = new Set<string>();

    while (true) {
      const holding = new Set<string>();

      for (const [id, { made }] of last)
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
  };

  const queued = <T>(step: () => T | Promise<T>): Promise<T> => {
    const done = queue.then(step);

    queue = done.catch(() => {});
    return done;
  };

  const settled = async () => {
    if (replaced.size) await queued(() => (replaced.size && !broken.size ? settle() : undefined));
  };

  const release = (id: string) => {
    const { stops, made } = last.get(id)!;

    end({ stops, rest: made });
    last.delete(id);
  };

  const forget = (file: string) => {
    for (const url of roots) if (runner.evaluatedModules.getModuleByUrl(url)?.file === file) roots.delete(url);
    for (const id of last.keys()) if (runner.evaluatedModules.getModuleById(id)!.file === file) release(id);
  };

  /** Lets go of modules nothing imports any more. Waits for the last of the files saved together, as one may import what another no longer does. */
  const sweep = async () => {
    if (reloads > 1) return;

    const kept = new Set([...roots].map(url => runner.evaluatedModules.getModuleByUrl(url)?.id));
    const gone = new Set<string>();
    const check = [...suspects];

    for (const id of check) {
      const node = environment.moduleGraph.getModuleById(id);

      if (!node || kept.has(id) || gone.has(id) || !last.has(id) || runner.evaluatedModules.getModuleById(id)!.importers.size || [...node.importers].some(({ id }) => !gone.has(id!))) continue;

      gone.add(id);
      suspects.delete(id);
      await drop([id]);
      release(id);
      for (const { id } of node.importedModules) check.push(id!);
    }
  };

  const reload = async ({ type, file, modules }: Update) => {
    const start = performance.now();
    const at = relative(root, file);

    if (type !== "update") for (const each of modules) environment.moduleGraph.invalidateModule(each);

    const count = await queued(() => drop([...modules.map(({ id }) => id!), ...broken]));

    if (!count) return;
    if (type === "delete") forget(file);

    try {
      await rerun();
      await settled();
      await queued(sweep);
    } catch (error) {
      if (overtaken.delete(error)) return;

      return logger.error(`${at} changed, and the server's code no longer runs. What it held stays. ${(error as Error).stack}`, { timestamp: true });
    }

    const importers = count > 1 ? ` with ${count - 1} importing it` : "";
    const fresh = over.size ? ` - started over: ${[...over].join(", ")}` : "";

    over.clear();
    logger.info(`${styleText("green", "ran again")} ${at}${importers} in ${Math.round(performance.now() - start)}ms${fresh}`, { timestamp: true });
  };

  return {
    async import(url) {
      await (ready ??= prepare());
      await queue;
      roots.add(url);

      const module = await load(url);

      await settled();
      return module;
    },
    reload(update) {
      reloads++;
      void reload(update).finally(() => reloads--);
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
  return {
    name: SERVER_HOT,
    apply: "serve",
    enforce: "post",
    applyToEnvironment: ({ name, config }) => name === "ssr" && config.server.hmr !== false,
    configResolved({ plugins }) {
      for (const plugin of plugins) if (/^@expressive\/\w+:hot$/.test(plugin.name)) plugin.applyToEnvironment = ({ config }) => config.consumer === "client";
    },
    resolveId: id => (id === ENTRY || id === FALLBACK ? id : undefined),
    load: id => (id === ENTRY || id === FALLBACK ? `import * as mvc from "@expressive/mvc";import * as hot from "@expressive/mvc/hot";export { mvc, hot };` : undefined),
    transform(code, id) {
      if (!/\.[cm]?[jt]sx?$/.test(id.split("?")[0]) || id.includes("/node_modules/") || !code.includes("class")) return;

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
      const enter = (name: string, type: Node, end?: number) => {
        const fields = part(makes(type));

        for (const member of type.body.body) {
          if (!member.computed && member.key) declared.add(member.key.name ?? member.key.value);
          if (carried(member)) add(methods, member.key.name ?? member.key.value, plainly(member.value));
          else if (member.kind === "constructor" || (member.key?.name !== "new" && !FUNCTION.test(member.value?.type))) members(member, fields);
        }

        members(type.superClass, fields);
        supers.set(name, named(type.superClass));
        add(parts, name, fields);
        if (end) classes.push({ name, type, end });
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

              for (const name of named(one.id)) add(parts, name, made);
            }

        const made = plainly(node);

        for (const name of assigned(node)) add(writes, name, made);
        if (!TOP.test(top.type)) for (const name of handed(node)) add(hands, name, made);
      }

      if (!classes.length) return;

      const about = (name: string) => (parts.has(name) || imports.has(name) ? [parts, writes, ...(supers.has(name) ? [] : [hands])].flatMap(each => each.get(name) ?? []) : []);

      const first = /^(#!.*\n)?/.exec(code)![0].length;
      const edits: { start: number; end: number; text: string }[] = [{ start: first, end: first, text: `let ${classes.map(({ name }) => `__kept_${name}`)};` }];

      for (const { name, type, end } of classes) {
        const used = new Set([name]);
        const reached = new Set(about(name));

        for (const { names, members } of reached) {
          for (const each of names) {
            used.add(each);
            about(each).forEach(part => reached.add(part));
          }
          for (const each of members) methods.get(each)?.forEach(part => reached.add(part));
        }

        const calls = new Set([...reached].flatMap(({ calls }) => [...calls]));

        if ([...reached].some(({ own }) => [...own].some(each => !declared.has(each)))) for (const each of used) supers.get(each)?.forEach(name => calls.add(name));

        const text = createHash("sha256").update([...reached].map(({ text }) => text).join("\n")).digest("base64url");
        const reads = (names: Set<string>) => [...names].filter(each => imports.has(each)).map(each => `() => ${each}`);

        edits.push({ start: end, end, text: `;__kept_${name} = ${name} = import.meta.expressive?.("${name}", ${name}, "${text}", [${reads(used)}], [${reads(calls)}]) ?? ${name};` });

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

      let out = code;

      for (const { start, end, text } of edits.sort((a, b) => b.start - a.start || b.end - a.end)) out = out.slice(0, start) + text + out.slice(end);

      return { code: out, map: null };
    },
  };
}
