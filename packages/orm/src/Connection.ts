import { Model } from '@expressive/mvc';

import type { Builder } from './query/Builder';
import type { Query } from './query/Query';
import { Field, match, row, scoped, underscore } from './Field';
import type { Type } from './Type';

declare namespace Connection {
  /** Entity classes to bind - an array, or an object of them keyed by name. A key names the table of a class that sets no `table`. */
  type Types =
    | Query.Table[]
    | { [key: string | number]: Query.Table };

  /** A connection once awaited - without `then`, so it does not resolve again. */
  type Ready<T extends Connection = Connection> = Omit<T, "then">;

  /** A primary key at the driver - the id, or a composite key's parts in `key` order. */
  type Key = string | number | readonly (string | number)[];

  /** How an insert handles an existing row, by column. */
  interface Conflict {
    /** Columns identifying the existing row. */
    on: string[];
    /** Columns to overwrite from the insert. Absent, the existing row is left. */
    update?: string[];
    /** Values written on conflict, whatever the insert holds. */
    set?: Record<string, unknown>;
  }

  /** An open transaction's record on a connection. */
  interface Journal {
    /** Restore entities - run in reverse on rollback. */
    undo: (() => void)[];
    /** Deferred effects - run on commit. The transaction awaits any they return, after releasing the connection. */
    done: (() => unknown)[];
    /** The driver's own handle for the transaction's statements. */
    session?: unknown;
  }

  /**
   * How a driver stores the fields of one helper - chosen by `Field.helper`, keyed by the helper itself.
   *
   * A relation's column uses the codec of the key it references.
   */
  interface Codec<F extends Field = any> {
    /** `Field.datatype` values it can store - binding a class with another throws. */
    readonly datatypes: readonly string[];
    /** Storage type as schema renders it, size and options included. */
    storage(field: F): string;
    /** A plain value, already checked by the field, as stored. Not called for `null` or `undefined`. */
    encode(field: F, value: unknown): unknown;
    /** A stored value as plain. Not called for `null` or `undefined`. */
    decode(field: F, value: unknown): unknown;
  }

  /** A row change reported to `subscribe`'s listener. */
  interface Change {
    /** Table as the connection addresses it, schema included. */
    table: string;
    op: "insert" | "update" | "delete";
    id: Key;
    /** Changed values by column. Absent, a loaded entity selects its row again. */
    row?: Record<string, unknown>;
  }
}

type Scope = Map<object, Connection.Journal>;

type Session = { loaded: Map<Type.Class, Map<unknown, Type>>; client?: unknown; lease?: Lease };
/** A client's stay in the session given it, shared with those nested in it - `open` as `Connection._transactions`. */
type Lease = { ended?: boolean; open: Map<(error: Error) => void, Promise<void>> };
type Sessions = Map<Connection, Session>;
type Holder = { _active?: Promise<void> };

type Codecs = ReadonlyMap<Function, Connection.Codec>;

type Registered = { type: Type.Class; handler: Type.On<any> };
type Hook = "insert" | "update" | "delete";

/** What `hook` keeps of a connection - its hooks around any write, and the driver's own insert. */
interface Hooked {
  around<R>(key: Hook, table: string, act: () => Promise<R>, id?: Connection.Key, data?: Record<string, any>, existing?: Record<string, any>): Promise<R>;
  insert: Connection["insert"];
}

/** What an upsert writes to the row it lands on, by column. */
function merged({ set, update }: Connection.Conflict, data: Record<string, any>): Record<string, any> {
  return { ...set, ...Object.fromEntries(update!.map(column => [column, data[column] ?? null])) };
}

const HOOKED = new WeakMap<object, Hooked>();
const REFERENCED = new WeakSet<Error>();

const synced = new WeakMap<Connection, Promise<unknown>>();
const REGISTERED = new Set<Registered>();
const NAMED = new WeakMap<Query.Table, string>();
const LISTED = new WeakSet<Query.Table>();

/** Classes of each connection, by the table their key or name comes to. */
const CLAIMED = new WeakMap<Connection, Map<string, Query.Table>>();
const PLACE = new WeakMap<Connection, string>();
const PLACES = new Set<string>();
const VIEW = {} as { of(type: Query.Table): boolean };
const COLLECT = Symbol.for("@expressive/orm.collect");
const RETIRE = Symbol.for("@expressive/mvc.retire");
const SESSION = Symbol.for("@expressive/orm.session");
const BOUND = Symbol.for("@expressive/orm.bound");
const FAILED = Symbol.for("@expressive/orm.failed");
const MAX_READ = 256 * 1024;
const HOLDERS = new WeakMap<object, Holder>();
const CLOSED = new WeakSet<Connection.Journal>();
/** Transactions a request failed in, its error already a reply. */
const UNDONE = new WeakSet<Connection.Journal>();
/** Transactions whose function has settled - before the commit, so no statement slips in between. */
const SETTLED = new WeakSet<Connection.Journal>();
const REPLACED = new WeakMap<Connection.Journal, Error>();

/** On an error refusing a statement, what it was - `@expressive/dev` logs one nobody awaited rather than let it end the server. */
const REFUSED = Symbol.for("@expressive/orm.refused");

const ended = () => refusal("This session has ended, and its client may be in use elsewhere. Await what it starts inside, or run it in a session of its own. A timer or worker first started inside a session belongs to it - start it at module level.");

const refusal = (message: string) => Object.assign(new Error(message), { [REFUSED]: "statement" });

const settled = () => refusal("This transaction has ended, and a statement begun in it would run outside it. Await what it starts inside, or start it outside. A timer or worker first started inside a transaction belongs to it - start it at module level.");

const undone = () => refusal("A request answered in this transaction failed, so it rolls back, and nothing more can run in it. Write what should be kept outside the transaction, or return an error Response instead of throwing one.");

type Storage<T> = import('node:async_hooks').AsyncLocalStorage<T>;

let context: Storage<Scope> | undefined;
let sessions: Storage<Sessions> | undefined;
let shared = false;

type Source = { next(): Promise<{ done: boolean; value?: any }>; stop(reason?: unknown): Promise<void> };
type Reader = (from: Response | ReadableStream) => Source | undefined;

function sessioned(){
  share();
  return sessions ??= local<Sessions>("Sessions");
}

/** Gives `@expressive/rpc` and `/dev`, through a shared symbol, how to read a reply's body in the transaction or session holding a client around it. */
function share(){
  if (shared)
    return;

  const scope = globalThis as { [SESSION]?: () => Reader | undefined };
  const other = scope[SESSION];

  shared = true;
  scope[SESSION] = () => (
    context?.getStore()?.size || Array.from(sessions?.getStore()?.values() || []).some(({ lease }) => lease) ? sourced : other?.()
  );
}

const snapshot = (storage: Storage<any>) => (storage.constructor as typeof import('node:async_hooks').AsyncLocalStorage).snapshot();

function local<T>(what: string): Storage<T> {
  const hooks: typeof import('node:async_hooks') | undefined =
    (globalThis as any).process?.getBuiltinModule?.("node:async_hooks");

  if (!hooks)
    throw new Error(`${what} need AsyncLocalStorage from process.getBuiltinModule, which this runtime does not provide.`);

  return new hooks.AsyncLocalStorage<T>();
}

/** Reads a stream, up to 256 KB at a time where it is one of bytes - some runtimes give 4 KB otherwise. */
function reading(body: ReadableStream): Source {
  let reader: ReadableStreamBYOBReader;

  try {
    reader = body.getReader({ mode: "byob" });
  }
  catch {
    const reader = body.getReader();
    return { next: () => reader.read(), stop: reason => reader.cancel(reason) };
  }

  let size = MAX_READ / 16;
  let finish: (() => void) | undefined;

  // A stream closed without answering the read in progress leaves it waiting.
  reader.closed.then(() => setTimeout(() => finish?.()), () => {});

  return {
    next: () => new Promise((resolve, reject) => {
      finish = () => resolve({ done: true });
      reader.read(new Uint8Array(size)).then(result => {
        const length = result.value?.byteLength;
        const small = length && length < size / 4;

        if (length === size)
          size = Math.min(size * 2, MAX_READ);

        resolve(small ? { done: false, value: result.value!.slice() } : result);
      }, reject);
    }),
    stop: reason => reader.cancel(reason)
  };
}

/**
 * Reads a stream, or the body of a `Response` - unless it has none free to read, or is a fetched one. That has a `url`, and runs none of the app's code.
 *
 * Save a Bun `HTMLRewriter`'s, whose handlers run in no session however its body is read.
 */
function sourced(from: Response | ReadableStream): Source | undefined {
  const reply = from instanceof Response ? from : undefined;

  if (reply && (reply.bodyUsed || reply.url))
    return;

  const body = reply ? reply.body : from as ReadableStream;

  if (body && !body.locked)
    return reading(body);
}

/** What a transaction, or a session given a client, resolves to - a stream in it is read in that, and so a query in it refused once it ended. */
function carried<T>(result: T, within: <R>(run: () => R) => R): T {
  if (Object.prototype.toString.call(result) == "[object AsyncGenerator]") {
    const generator = result as any;

    for (const key of ["next", "return", "throw"]) {
      const call = generator[key].bind(generator);
      generator[key] = (value: unknown) => within(() => call(value));
    }

    return result;
  }

  const reply = result instanceof Response && result;
  const source = (reply ? !(BOUND in reply) : result instanceof ReadableStream) && sourced(result as Response | ReadableStream);

  if (!source)
    return result;

  const stream = new ReadableStream({
    async pull(controller) {
      const { done, value } = await within(source.next);

      if (done)
        controller.close();
      else
        controller.enqueue(value);
    },
    cancel: reason => within(() => source.stop(reason))
  }, { highWaterMark: 0 });

  return (reply ? new Response(stream, reply) : stream) as T;
}

/** Roll back the transactions open here once their function settles - for an error answered rather than thrown. */
export const undo = () => (globalThis as { [FAILED]?: () => void })[FAILED]?.();

/** The transactions' storage - also lets `@expressive/rpc` and `/dev`, through a shared symbol, roll back those open around a throw they answer. */
function scope(){
  share();

  if (!context) {
    const opened = context = local<Scope>("Transactions");
    const shared = globalThis as { [FAILED]?: () => void };
    const other = shared[FAILED];

    shared[FAILED] = () => {
      opened.getStore()?.forEach(journal => UNDONE.add(journal));
      other?.();
    };
  }

  return context;
}

/** Runs `run` in no transaction - a change is heard in the context of whichever began listening or wrote it. */
export function outside<T>(run: () => T): T {
  return context ? context.run(new Map(), run) : run();
}

/**
 * Runs `run` in the transaction and session it was made in, where it is called in none.
 *
 * A query returned from an async function runs as that settles, which Bun does outside both.
 */
export function kept<T>(run: () => Promise<T>): () => Promise<T> {
  const hold = <S>(storage: Storage<S> | undefined, run: () => Promise<T>) => {
    const made = storage?.getStore();
    return made ? () => storage!.getStore() ? run() : storage!.run(made, run) : run;
  };

  return hold(context, hold(sessions, run));
}

function resolve(codecs: Codecs, name: string, field: Field): [Connection.Codec, Field] {
  const target = field.reference || field;
  const codec = codecs.get(target.helper!);

  if (!codec || !codec.datatypes.includes(target.datatype))
    throw new Error(`${name} can't store ${target.helper?.name || "a field of"} type '${target.datatype}' (${field.parent?.name}.${field.key}).`);

  return [codec, target];
}

let latest: Connection | undefined;

/** Settles once every connection retired so far has let go of its handle. */
let retiring: Promise<unknown> | undefined;

function check(target: Function, type: Query.Table){
  const codecs = Reflect.get(target.prototype, "codecs") as Codecs | undefined;

  scoped(type);

  if (type.hasOwnProperty('connection'))
    throw new Error(`Type ${type.name} already has assigned connection.`);

  if (codecs)
    for (const field of type.fields.values())
      if (!field.absent && !("entity" in field))
        resolve(codecs, target.name, field);
}

/** Whether `type` has a `table` set, on it or a class it extends. */
function tabled(type: Query.Table) {
  while (!Object.hasOwn(type, "table"))
    type = Object.getPrototypeOf(type);

  return "table" in Object.getPrototypeOf(type);
}

/**
 * Takes the table `name` comes to for `type`, and throws where another of `claimed` has it. One set with `static table` may be shared.
 *
 * With `using`, the connection's own classes, one of the same name takes it over from a class not among them - assigned, as one a hot reload made anew is.
 */
function claim(claimed: Map<string, Query.Table>, type: Query.Table, name: string, using?: ReadonlySet<Query.Table>) {
  if (!name || tabled(type))
    return;

  const table = (type.schema ? `${type.schema}.` : "") + underscore(name);
  const other = claimed.get(table);

  if (other && other !== type && !(using && !using.has(other) && other.name === type.name))
    throw new Error(other.name === type.name
      ? `Two classes named ${type.name} would share table "${table}", each reading the other's rows. Give each its own connection, or one a \`static table\`.`
      : `${other.name} and ${type.name} would share table "${table}", each reading the other's rows - their names come to the same one. Bind them by different keys: Connection.new({ User, Person }), or give one \`static table\`.`);

  claimed.set(table, type);
}

function ambient(type: Query.Table): Connection | undefined {
  const into = latest;

  if (!into || into.sync)
    return;

  if (!tabled(type))
    into._named(type);

  check(into.constructor, type);

  if (!VIEW.of(type))
    claim(CLAIMED.get(into)!, type, type.name);

  (into.using as Set<Query.Table>).add(type);
  type.connection = into;

  return into;
}

/**
 * What tells `connection` from any other in the app, until it is destroyed - a hash of its classes' names.
 *
 * The same on every server, save where several of the same names are made in another order.
 */
function place(connection: Connection, names: string[]){
  const all = names.sort().join();
  let hash = 0;
  let nth = 1;

  for (const char of all)
    hash = hash * 31 + char.charCodeAt(0) | 0;

  const at = () => (hash >>> 0).toString(36) + (nth > 1 ? `.${nth}` : "");

  while (PLACES.has(at()))
    nth++;

  PLACES.add(at());
  PLACE.set(connection, at());
}

function bound(type: Query.Table){
  let own: PropertyDescriptor | undefined;

  while (!(own = Object.getOwnPropertyDescriptor(type, "connection")))
    type = Object.getPrototypeOf(type);

  return own.value as Connection | undefined;
}

function hooked(connection: Connection, table: string, key: Hook){
  const found: [Registered, Query.Table][] = [];
  let types: Set<Query.Table> | undefined;

  for (const entry of REGISTERED) {
    const { type, handler } = entry;

    if (!handler[key])
      continue;

    const covers = (used: Query.Table) => (
      (used === type || type.isPrototypeOf(used)) && bound(used) === connection && (used as Type.Class).ref === table
    );

    const used = [type, ...types ||= connection._types()].find(covers);

    if (used)
      found.push([entry, used]);
  }

  return found;
}

function removal(connection: Connection, { deletes }: Builder, statement: Builder.Statement): Builder.Statement {
  const refuse = (error: unknown) => {
    if (!connection._referenced(error))
      throw error;

    const [{ type }] = deletes;
    const refused = Object.assign(new Error(`${type!.name} is still referenced by other rows.`, { cause: error }), {
      code: "referenced"
    });

    REFERENCED.add(refused);
    throw refused;
  };

  return Object.assign(Object.create(statement), {
    all: (params?: unknown[]) => statement.all(params).catch(refuse),
    run: (params?: unknown[]) => statement.run(params).catch(refuse)
  });
}

/** `statement` naming its class and kind on an error that refuses it. */
function naming({ deletes, inserts, tables, updates }: Builder, statement: Builder.Statement): Builder.Statement {
  const name = (error: any) => {
    if (error?.[REFUSED]) {
      const [table] = [...inserts.keys(), ...updates.keys(), ...deletes, ...tables.values()];
      const kind = inserts.size ? "insert" : updates.size ? "update" : deletes.size ? "delete" : "query";

      error[REFUSED] = [table?.type?.name, kind].filter(Boolean).join(" ");
    }

    throw error;
  };

  return Object.assign(Object.create(statement), {
    all: (params?: unknown[]) => statement.all(params).catch(name),
    run: (params?: unknown[]) => statement.run(params).catch(name)
  });
}

function hook(connection: Connection){
  const { insert, update, remove, prepare } = connection;

  function around<R>(key: Hook, table: string, act: () => Promise<R>, id?: Connection.Key, data?: Record<string, any>, existing?: Record<string, any>){
    const found = hooked(connection, table, key);

    return found.length ? run(found, key, table, act, id, data, existing) : act();
  }

  async function run<R>(found: [Registered, Query.Table][], key: Hook, table: string, act: () => Promise<R>, id?: Connection.Key, data?: Record<string, any>, existing?: Record<string, any>){
    const after: (() => unknown)[] = [];
    const raw = existing || (id === undefined ? data : (await connection.select(table, match(found[0][1].fields.get("id")!, id), 1))[0]);

    if (raw)
      for (const [{ handler }, { fields }] of found) {
        const args: Record<string, any>[] = [await row(fields, raw)];

        if (key == "update")
          args.push(await row(fields, { ...raw, ...data }));

        const done = await Promise.resolve((handler[key] as Function)(...args)).catch(error => {
          REFERENCED.delete(error);
          throw error;
        });

        if (typeof done == "function")
          after.push(done);
      }

    const journal = connection._journal();
    const result = await act();

    if (after.length) {
      const settle = () => Promise.all(after.map(async done => {
        try {
          await done();
        }
        catch (error) {
          console.error(error);
        }
      }));

      if (journal)
        journal.done.push(settle);
      else
        await settle();
    }

    return result;
  }

  /** The driver's insert, with `update` hooks around an upsert that lands on a row. */
  async function write(table: string, data: Record<string, any>, returns?: boolean, conflict?: Connection.Conflict, again?: boolean): Promise<any> {
    const act = () => insert.call(connection, table, data, returns, conflict);

    if (!conflict?.update || !hooked(connection, table, "update").length)
      return act();

    const { on } = conflict;
    const stored = await insert.call(connection, table, data, true, { on });

    if (stored)
      return returns ? stored : undefined;

    const [existing] = await connection.select(table, on.map(column => [column, "=", data[column]]), 1);

    if (existing)
      return around("update", table, act, undefined, merged(conflict, data), existing);

    if (again)
      throw new Error(`An upsert can't find the row of ${table} it conflicts with.`);

    return write(table, data, returns, conflict, true);
  }

  if (prepare)
    Object.defineProperty(connection, "prepare", {
      configurable: true,
      writable: true,
      value: (from: Builder) => {
        const made = prepare.call(connection, from);
        const statement = typeof from == "object" ? naming(from, made) : made;

        return typeof from == "object" && from.deletes.size ? removal(connection, from, statement) : statement;
      }
    });

  HOOKED.set(connection, { around, insert: (...args) => insert.apply(connection, args) });

  Object.defineProperties(connection, {
    insert: {
      configurable: true,
      writable: true,
      value: (table: string, data: Record<string, any>, returns?: boolean, conflict?: Connection.Conflict) => (
        around("insert", table, () => write(table, data, returns, conflict), undefined, data)
      )
    },
    update: {
      configurable: true,
      writable: true,
      value: (table: string, id: Connection.Key, data: Record<string, any>) => (
        around("update", table, () => update.call(connection, table, id, data), id, data)
      )
    },
    remove: {
      configurable: true,
      writable: true,
      value: (table: string, id: Connection.Key) => (
        around("delete", table, () => remove.call(connection, table, id), id)
      )
    }
  });
}

function forget(connection: Connection){
  if (latest === connection)
    latest = undefined;
}

/**
 * Base class of a driver - a Model binding entity classes to a store.
 *
 * Implement `select`, `insert`, `update` and `remove`. `prepare`, `subscribe`, `sync` and `transact` are optional capabilities.
 * Create with `Connection.new(types)` and await it. Holds the identity map of entities loaded through it.
 */
abstract class Connection extends Model {
  /** Entity classes bound at construction. */
  readonly using: ReadonlySet<Query.Table>;
  /** Set by a driver's `sync` once the schema is in place. */
  readonly ready: boolean = false;

  _active?: Promise<void>;
  _client?: object;
  _loaded = new Map<Type.Class, Map<unknown, Type>>();
  _after = retiring;
  _retired?: Error;
  _transactions = new Map<(error: Error) => void, Promise<void>>();

  /**
   * Binds each class to this connection.
   *
   * Throws when a class already has one. Construct with `Connection.new`.
   */
  constructor(using: Connection.Types = []){
    const entries = Object.entries(using);
    const seen = new Set<Query.Table>();

    for (const [, type] of entries) {
      if (seen.has(type))
        throw new Error(`Type ${type.name} is bound twice.`);

      seen.add(type);
      check(new.target, type);
    }

    const claimed = new Map<string, Query.Table>();

    for (const [key, type] of entries)
      claim(claimed, type, Array.isArray(using) ? type.name : key);

    for (const type of seen)
      for (let of = type; !of.hasOwnProperty("table") && VIEW.of(of);) {
        of = Object.getPrototypeOf(of);

        if (seen.has(of))
          throw new Error(`${type.name} is a view of ${of.name} - leave it out of the connection, or give it a static table.`);
      }

    super();
    CLAIMED.set(this, claimed);

    this.using = new Set(entries.map(([key, type]) => {
      if (!Array.isArray(using))
        NAMED.set(type, key);

      LISTED.add(type);

      type.connection = this;
      return type;
    }));

    place(this, [...this.using].map(type => NAMED.get(type) ?? type.name));
    hook(this);

    this.get(() => {
      latest = this;
    });

    this.set(null, () => {
      forget(this);
      PLACES.delete(PLACE.get(this)!);

      for (const type of this.using)
        if (type.connection === this) {
          delete type.connection;
          NAMED.delete(type);
          LISTED.delete(type);
        }

      for (const loaded of this._loaded.values())
        for (const entity of loaded.values())
          entity.set(null);

      this._loaded.clear();
    });
  }

  /** Construct and activate a connection. Await the result to run `sync`. */
  static new<T extends Model, A extends unknown[]>(this: new (...args: A) => T, ...args: A): T {
    return Model.new.apply(this as any, args as any) as T;
  }

  /**
   * Lets the connection be awaited - runs `sync` once, then resolves the connection.
   *
   * `sync` runs only when the driver has one.
   * Inside a session with a client it rejects instead of starting `sync`, which belongs to the connection's own handle - await it outside, or sync from a deploy step.
   * Inside a transaction on its handle it rejects too, even while a sync started outside runs, or from a session on another client - a rollback would undo the schema, and that sync waits for the transaction.
   * A promise of the connection taken outside the transaction and awaited inside still waits on that sync and hangs - await the connection before opening a transaction on its handle.
   */
  async then(
    onfulfilled?: (value: Connection.Ready<this>) => any,
    onrejected?: (reason: any) => any) {

    const collect = (globalThis as { [COLLECT]?: Set<Connection> })[COLLECT];
    let sync = synced.get(this);

    if (collect)
      collect.add(this);

    if (this.ready || !this.sync || collect)
      sync = Promise.resolve();
    else if (!sync && this._foreign())
      sync = Promise.reject(new Error(`${this.constructor.name} can't sync inside a session - await it outside one, or sync from a deploy step.`));
    else if (this._journal() || this._foreign() && this._journal(this._client ? this._holder(this._client) : this))
      sync = Promise.reject(new Error(`${this.constructor.name} can't sync inside a transaction - await it before one, or sync from a deploy step.`));
    else if (!sync)
      synced.set(this, sync = this.sync());

    return sync
      .then(() => {
        Object.defineProperty(this, 'then', { value: undefined });

        if (onfulfilled)
          onfulfilled(this);
      })
      .catch(onrejected);
  }

  /** Release the connection - unbinds its classes and destroys every entity loaded through it. */
  async close(){
    this.set(null);
  }

  /**
   * A dev server's call when an edit replaces this connection - unbinds its classes now, and closes the handle after.
   *
   * An open transaction fails and rolls back; what its function goes on to run, on any connection, throws.
   * Returns what gives this one's data to the connection taking its place, if the driver can.
   */
  [RETIRE](): ((next: any) => void) | undefined {
    const give = this._hand();
    const error = this._retired = new Error(`${this.constructor.name} was replaced by an edit while this ran.`);
    const open = Array.from(this._transactions, ([abort, ended]) => {
      abort(error);
      return ended;
    });

    const closing = retiring = Promise
      .all([retiring, Promise.all(open).then(() => this.close())])
      .catch(error => console.error(error))
      .then(() => {
        if (retiring === closing)
          retiring = undefined;
      });

    this.set(null);

    return give;
  }

  _hand(): ((next: any) => void) | undefined {
    return undefined;
  }

  /** Rows of `table` matching every constraint, keyed by column - `["", "OR", lists]` by all of any one list. Throw for an op it doesn't know. `asc` and `desc` constraints order them, a `null` last ascending and first descending. */
  abstract select(table: string, constraints: Type.Constraint[], limit?: number, offset?: number): Promise<any[]>;

  /**
   * Insert `data`, keyed by column.
   *
   * Resolves the stored row when `returns` is set. With `conflict`, resolves nothing when an existing row is left.
   */
  abstract insert(table: string, data: Record<string, any>, returns?: boolean, conflict?: Connection.Conflict): Promise<any>;

  /** Update the row with primary key `id`. A missing row is not an error. */
  abstract update(table: string, id: Connection.Key, data: Record<string, any>): Promise<void>;

  /** Delete the row with primary key `id`. A missing row is not an error. */
  abstract remove(table: string, id: Connection.Key): Promise<void>;

  _journal(holder: Holder = this._holder()){
    const journal = context?.getStore()?.get(holder);

    return journal && !CLOSED.has(journal) ? journal : undefined;
  }

  _session(){
    return sessions?.getStore()?.get(this);
  }

  /** The current session's client, for a statement about to start - call again right before sending one, as the session or transaction may end, or a request in it fail, meanwhile. */
  _lent(){
    const { client, lease } = this._session() || {};

    if (lease?.ended)
      throw ended();

    const journal = context?.getStore()?.get(this._holder());

    if (journal && SETTLED.has(journal))
      throw settled();

    if (journal && UNDONE.has(journal))
      throw undone();

    return client;
  }

  _identity(){
    return this._session()?.loaded || this._loaded;
  }

  _types(){
    return new Set([...this.using, ...this._loaded.keys(), ...this._identity().keys()]);
  }

  _admit(_client: object){}

  /** Runs before a class takes its table's name here from its own. */
  _named(_type: Query.Table){}

  _routes(){
    return false;
  }

  _referenced(_error: unknown): _error is Error {
    return false;
  }

  _foreign(){
    const client = this._session()?.client;

    return this._routes() && client && client !== this._client ? client : undefined;
  }

  _holder(client = this._routes() ? (this._session()?.client ?? this._client) as object | undefined : undefined): Holder {
    let holder: Holder | undefined;

    if (!client)
      return this;

    if (!(holder = HOLDERS.get(client)))
      HOLDERS.set(client, holder = {});

    return holder;
  }

  /**
   * Run `fn` in a session - its own identity map and, on a driver that takes one, its own client.
   *
   * Entities loaded inside are kept apart from those loaded outside or in another session - `get` inside loads afresh, never returning an entity loaded elsewhere.
   * Entities loaded inside do not follow live rows, and stay usable once `fn` settles.
   * `client` is the driver's own handle, as the driver documents it; a driver that takes none ignores it, and its transactions run one at a time.
   * On a driver that takes one, every statement inside runs on `client`, a transaction included; statements on one client - from any connection on it - join or wait out its open transaction, while other clients run alongside. The handle a connection was built on counts as a client. The connection never closes it.
   * A nested call starts a fresh identity map and keeps the outer client unless given one - an entity the inner call deletes or changes stays as it was in the outer map.
   * Once `fn` settles a session given a client has ended, and a statement begun in it after that throws - the client may be serving someone else. Keep `fn` open until such work settles, or run it in a session of its own.
   * So does one from a stream `fn` returns - a `ReadableStream`, an async generator, or a `Response` with either kind of body - as it is read.
   * A transaction still open then rolls back before this resolves. A statement already sent finishes - closing the client under it leaves its outcome unknown.
   * Without a client, that work keeps the session's map.
   * Outside any session the connection keeps one identity map for the process. `close()` destroys only the entities in that map.
   * Throws where the runtime has no `AsyncLocalStorage`, for a `client` that isn't an object, or for one the driver can't run statements on - before `fn` runs.
   *
   * @example
   * const response = await db.session(() => handle(request), client);
   */
  async session<T>(fn: () => T | Promise<T>, client?: unknown): Promise<T> {
    if (client != null && typeof client != "object" && typeof client != "function")
      throw new TypeError(`A session client is the driver's handle, an object - not ${typeof client}.`);

    if (client != null)
      this._admit(client);

    const storage = sessioned();
    const outer = storage.getStore();
    const given = outer?.get(this);
    const lease: Lease | undefined = client == null ? given?.lease : { open: new Map() };
    const session: Session = { loaded: new Map(), client: client ?? given?.client, lease };

    try {
      return await storage.run(new Map(outer).set(this, session), async () => {
        const within = snapshot(storage);
        const result = await fn();

        return client == null ? result : carried(result, within);
      });
    }
    finally {
      if (lease && lease !== given?.lease) {
        lease.ended = true;

        await Promise.all(Array.from(lease.open, ([abort, closed]) => {
          abort(ended());
          return closed;
        }));
      }
    }
  }

  /**
   * Codecs by base helper - how this driver stores each helper's fields.
   *
   * Unset, values pass through as they are, like `Memory.new()` or a connection forwarding to another.
   * Set, `Connection.new` throws for a field none of them can store.
   */
  protected get codecs(): Codecs | undefined {
    return undefined;
  }

  _codec(field: Field){
    const { codecs } = this;
    return codecs && resolve(codecs, this.constructor.name, field);
  }

  _encode(field: Field, value: unknown){
    const codec = value == null ? undefined : this._codec(field);
    return codec ? codec[0].encode(codec[1], value) : value;
  }

  _decode(field: Field, value: unknown){
    const codec = value == null ? undefined : this._codec(field);
    return codec ? codec[0].decode(codec[1], value) : value;
  }

  _storage(field: Field){
    const codec = this._codec(field);
    return codec ? codec[0].storage(codec[1]) : field.datatype;
  }

  /**
   * Run `fn` in a transaction - commit when it resolves, roll back and rethrow when it throws.
   *
   * Every statement inside joins without a handle - statics, `Query`, instance writes. A nested call joins the open one.
   * A statement begun in it after it ends throws - await everything inside `fn`, or start that work outside. So does one in a stream, or a `Response` with a stream as its body, that `fn` resolves to.
   * A transaction belongs to the client it opened on - inside it, a nested `session` with another client runs on that client, outside the transaction.
   * Rollback restores entities changed inside and destroys those created; entities deleted inside are destroyed on commit.
   * Other statements on the connection wait until it ends, unless the driver pools. `fn` waiting for one of those, as by a `fetch` of the app itself, hangs them all.
   * Around a request `@expressive/rpc` or `/dev` answers, a throw in its gate, route or call rolls back too, save a `Redirect`. Any later statement inside throws; otherwise this still resolves to what `fn` did - the error reply. An error status returned commits.
   * Throws when the driver has no `transact`, or the runtime no `AsyncLocalStorage`.
   *
   * @example
   * await db.transaction(async () => {
   *   await Account.update(from, { balance: 0 });
   *   await Account.update(to, { balance: 100 });
   * });
   */
  async transaction<T>(fn: () => T | Promise<T>): Promise<T> {
    if (!this.transact)
      throw new Error(`${this.constructor.name} does not support transactions.`);

    const storage = scope();
    const outer = storage.getStore();

    if (this._journal())
      return fn();

    const release = await this.lock();
    const journal: Connection.Journal = { undo: [], done: [] };
    let abort!: (error: Error) => void;
    let end!: () => void;

    const replaced = new Promise<never>((_, reject) => {
      abort = error => {
        REPLACED.set(journal, error);
        setTimeout(() => reject(error));
      };
    });

    replaced.catch(() => {});

    const closed = new Promise<void>(resolve => end = resolve);
    const open = this._session()?.lease?.open;

    this._transactions.set(abort, closed);
    open?.set(abort, closed);

    let result!: T;
    let effects: unknown[] = [];

    try {
      this._check();
      await storage.run(new Map(outer).set(this._holder(), journal), () => {
        const within = snapshot(storage);

        return this.transact!(() => Promise.race([replaced, (async () => {
          try {
            result = carried(await fn(), within);

            if (UNDONE.has(journal))
              throw journal;

            this._check();
          }
          finally {
            SETTLED.add(journal);
          }
        })()]));
      });
      effects = journal.done.map(apply => apply());
    }
    catch (error) {
      journal.undo.reverse().forEach(apply => apply());

      if (error !== journal)
        throw error;
    }
    finally {
      CLOSED.add(journal);
      this._transactions.delete(abort);
      open?.delete(abort);
      release();
      end();
    }

    await Promise.all(effects);

    return result;
  }

  /**
   * Driver hook - run `fn` inside one transaction: begin, `fn`, then commit or roll back.
   *
   * Defining it enables `transaction`.
   */
  protected transact?<T>(fn: () => Promise<T>): Promise<T>;

  /**
   * Take the connection for a transaction, resolving a release function.
   *
   * Waits out the open one. A pooled driver overrides it.
   */
  protected async lock(){
    const holder = this._holder();

    while (holder._active)
      await holder._active;

    let release!: () => void;

    holder._active = new Promise(resolve => release = resolve);

    return () => {
      holder._active = undefined;
      release();
    };
  }

  /**
   * Wait until no other transaction holds the connection - call before each statement.
   *
   * Returns at once inside the open one.
   */
  protected async idle(){
    const holder = this._holder();

    while (holder._active && !this._journal())
      await holder._active;

    this._check();
  }

  /** Throws where an edit replaced this connection or one whose transaction this runs in, the session's client was given back, or the transaction ended. */
  _check(){
    const journals = Array.from(context?.getStore()?.values() || []);
    const error = this._retired || journals.map(journal => REPLACED.get(journal)).find(Boolean);

    if (error)
      throw error;

    this._lent();
  }

  /**
   * Compile a `Query` builder into a statement. Without it a `Query` rejects when run.
   *
   * An order sorts a `null` as `select` does.
   */
  prepare?(builder: Builder): Builder.Statement;

  /**
   * Report row changes so loaded entities follow them. Returns a stop function.
   *
   * Called when the first class loads.
   */
  subscribe?(listener: (change: Connection.Change) => void): () => void;

  /**
   * Check the schema against the bound classes, creating what is missing unless `fix` is false.
   *
   * Runs when first awaited.
   */
  sync?(fix?: boolean): Promise<unknown>;
}

export { ambient, bound, claim, CLAIMED, Connection, forget, HOOKED, LISTED, merged, NAMED, PLACE, REFERENCED, REGISTERED, RETIRE, tabled, VIEW };
