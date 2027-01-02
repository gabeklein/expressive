import { Context, Model } from '@expressive/mvc';

import { ambient, bound, claim, CLAIMED, Connection, forget, HOOKED, LISTED, NAMED, REGISTERED, VIEW, outside } from './Connection';
import { daily, daylong } from './day';
import { FIELDS, Key, num, PEEK, peek, placeholder, RECENT, write } from './fields';
import { columns, Field, Fixes, fixes, known, match, Omits, Optional, present, row, scoped, underscore, updates } from './Field';
import { thenable } from './query/Builder';
import { Query } from './query/Query';
import { type Expression, type Moment } from './query/Value';
import { given, held, narrow, type Order, type Source } from './list';
import type { Many } from './many';
import { buildConstraints, desc, distinct, equal, ordered, orders, Where, whole, within } from './where';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;

/** Whether `K` can be assigned. Reads no property's type, as one may lead back to a class still being declared. */
type Settable<T, K extends keyof T> = Same<Pick<{ [P in keyof T]-?: 0 }, K>, { -readonly [P in K]-?: 0 }>;

/** Whether `K` may be a column - not a method, a list or a getter. */
export type Stored<T, K extends keyof T> = Settable<T, K> extends true ? Storable<T[K]> : false;

type Storable<V> =
  unknown extends V ? true :
  V extends Type.Class | Many<any, any> | ((...args: any[]) => any) ? false :
  NonNullable<V> extends string | number | bigint | boolean | Date | Type ? true :
  "~object" extends keyof NonNullable<V> ? true : false;

type Own<T extends Type> = {
  [K in Exclude<keyof T, keyof Type>]-?: Stored<T, K> extends true ? K : never
}[Exclude<keyof T, keyof Type>];

type Compat<T extends Type> = {
  [K in Exclude<keyof T, keyof Type> as Stored<T, K> extends true ? K : never]?: T[K];
}

type Update<T extends Type> = {
  [K in Exclude<keyof T, keyof Type> as Settable<T, K> extends true ? K : never]?: Fixes<T[K]> extends true ? never : Inserts<T[K]> | Clears<T[K]>
}

type Fields<T extends Type> = Own<T> | "id";

type Column<T> = T extends Type ? T["id"] : T;

/** A row as statics resolve it - frozen, decoded by property, a relation as its id. */
type Columns<T extends Type> = Pick<T, "id"> & {
  [K in Exclude<keyof T, keyof Type> as Stored<T, K> extends true ? K : never]: Column<T[K]>;
}

type Clears<T> = undefined extends T ? null : never;

type Inserts<T> = T extends Type ? T | T["id"] | Type.Insert<T> : T | Moment<T>;

/**
 * Values for `insert` and `Type.new`.
 *
 * Nullable, defaulted and generated columns are optional. A relation takes an entity, an id, or values to insert as a new related row.
 */
type Insert<T extends Type> = {
  [K in Fields<T> as (Omits<T[K]> extends true ? never : K)]: Inserts<T[K]> | Clears<T[K]>;
} & {
  [K in Fields<T> as (Omits<T[K]> extends true ? K : never)]?: Inserts<T[K]> | Clears<T[K]>;
};

type Matches<T> = (T extends Type ? T | T["id"] | Type.Compat<T> : T | Moment<T>) | Clears<T>;

/** A primary key - the `id`, or for a composite key the tuple of its parts. */
type Id<T extends Type> = T["id"] | (T["id"] extends Key<infer P> ? Readonly<P> : never);

/** What an `insert` does when the row exists. */
interface Conflict<T extends Type> {
  /**
   * What happens to the existing row.
   *
   * `"update"` writes the columns given; `"replace"` every column, omitted ones reset; `"ignore"` leaves the row.
   */
  conflict: "update" | "replace" | "ignore";
  /** Properties identifying the existing row. Defaults to the primary key. */
  on?: Fields<T> | Fields<T>[];
  /** Properties an update or replace leaves as stored. */
  keep?: Fields<T>[];
}

type Fills<F> = {
  [P in keyof F]-?: [Extract<F[P], Where | readonly unknown[] | null | undefined>] extends [never] ? P : never
}[keyof F];

declare namespace Type {
  /** An entity class - a `Type` subclass with its statics. */
  type Class<T extends Type = Type> = (abstract new (...args: any[]) => T) & typeof Type;

  /**
   * An entity still loading - await it for the entity once its row lands.
   *
   * Returned by `Type.get(id)` and `Type.new(values)`. Rejects when the row is missing or the insert fails. Awaiting it removes `then`, so the entity does not resolve again.
   */
  type Async<T> = T & {
    then<A = T, B = never>(
      onfulfilled?: ((value: T) => A | PromiseLike<A>) | null,
      onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null
    ): Promise<A | B>;
  };

  /** The entity of a class; any other type passes through. */
  type Instance<T> = T extends Class<infer U> ? U : T;

  /**
   * A read by filter, held as a value - await it for its rows, iterate it for every batch.
   *
   * From `query(where?, limit?, from?)`. Nothing is selected until it is awaited or iterated, and each time selects again.
   * Awaited, it resolves up to `limit` rows as frozen columns. Iterated, it reads `limit` more after each batch's last row until one comes back short.
   * Each batch continues from the last row's order values, so rows written ahead of the reader do not shift it - one select per order column at most, one more for a nullable one.
   * A missing value sorts last ascending, first descending.
   * Resuming after a row that lacks a required order column, or whose order is a composite key, throws.
   * Without a `limit`, or with `Infinity`, every match is one batch.
   * It is a thenable, not a `Promise` - an `async` function returning one resolves its rows.
   *
   * @example
   * const admins = User.query({ admin: true }, 100);
   *
   * for await (const batch of admins)
   *   batch.forEach(send);
   */
  interface Query<T extends Type> extends Promise<Columns<T>[]>, AsyncIterable<Columns<T>[]> {
    /**
     * A narrower query - this one's filter with `where` merged in. Nothing is selected.
     *
     * On a property both set, a plain value here wins; any other condition here applies beside the new one.
     * `limit` and `from` default to this query's.
     *
     * @example
     * const admins = User.query({ admin: true });
     * const adults = admins.query({ age: greaterThan(17) }, 20);
     */
    query(where?: Filter<T>, limit?: number, from?: Columns<T>): Query<T>;
  }

  /**
   * The entities matching a filter, as an array - from `Class.where`. It loads on first use and follows its members.
   *
   * Nothing is selected until it is awaited or read. Awaited, it loads once and resolves this same list, which then has no `then`.
   * Reading `length` or an index before then loads it and suspends - an effect or component waits; elsewhere it throws the promise.
   * A change to a member updates what read its slot. A deleted member leaves. A row written elsewhere does not join.
   * Methods returning an array return a plain `Array`.
   *
   * @example
   * const admins = await User.where({ admin: true });
   * const names = admins.map(user => user.name);
   */
  interface List<T extends Type, K extends PropertyKey = never> extends Array<T> {
    /**
     * A narrower list - this one's filter with `where` merged in. Nothing is selected.
     *
     * On a property both set, a plain value here wins; any other condition here applies beside the new one.
     * `true` keeps this filter. Throws without a filter. `limit` defaults to this list's.
     *
     * @example
     * const admins = User.where({ admin: true });
     * const adults = await admins.where({ age: greaterThan(17) });
     */
    where<F extends Filter<T> = {}>(where: (F & Filter<T>) | true, limit?: number): Lazy<List<T, K | Fills<F>>>;

    /** The rows this list's filter matches, as `Class.query` - narrowed by `where`. `limit` defaults to this list's. */
    query(where?: Filter<T>, limit?: number, from?: Columns<T>): Query<T>;

    /** The live entity this list's filter matches, as `Class.one` - `undefined` when `expect` is false and none matches. */
    one(where: Filter<T> | undefined, expect: boolean): Promise<T | undefined>;
    /** The first entity this list's filter matches, or `undefined` when none does. */
    one(expect: false): Promise<T | undefined>;
    /** The live entity this list's filter matches, as `Class.one` - narrowed by `where`. The list stays unloaded. */
    one(where?: Filter<T>, expect?: true): Promise<T>;

    /** Count the rows this list's filter matches, as `Class.count` - narrowed by `where`. The list stays unloaded, and its limit does not apply. */
    count(where?: Filter<T>): Promise<number>;

    /**
     * Insert a row this list's filter matches and add its entity to the list - or add an entity as it is.
     *
     * Values fill each property the filter sets to a plain value, an entity, an id or `equal(x)`, and reject when they give a different value for one.
     * Operators, arrays, `null`, orders and a relation matched by an object of its fields fill nothing.
     * The entity goes where the list's order puts it when that order is one property, first otherwise. An unloaded list holds nothing to add to.
     * An entity is added whether or not it matches; one already in the list stays where it is. A rejected insert leaves the list as it was.
     *
     * @example
     * const drafts = await Post.where({ author: user, draft: true });
     * const post = await drafts.insert({ title: "Hello" });
     */
    insert(entry: T | (Omit<Insert<T>, K> & Partial<Insert<T>>)): Promise<T>;
  }

  type Lazy<L> = L & PromiseLike<L>;

  /** A filter value - a plain value (equal), an operator, or an array applying each. */
  type Conds<T> = Where | T | Conds<T>[]

  /**
   * A filter by property - for `query`, `load`, `one`, `count` and writes by query.
   *
   * `null` matches a missing value. `undefined` drops the condition.
   * A relation takes an entity, an id, or an object of the related fields to match.
   */
  type Filter<T extends {}> = {
    [K in Exclude<keyof T, Exclude<keyof Type, "id">> as K extends "id" ? K : Settable<T, K> extends true ? K : never]?: Conds<Matches<T[K]>>;
  };

  /**
   * A condition or ordering at the driver - `[column, op, value?]`.
   *
   * `op` is a comparison, `IS NULL`, `IS NOT NULL`, `asc` or `desc`.
   * Under `OR` the column is empty and the value is lists of conditions - a row matching all of any one list matches.
   */
  type Constraint = [
    field: string,
    op: string,
    value?: any
  ]

  /** A connection once awaited - `Connection` without `then`. */
  type Connection = import('./Connection').Connection.Ready;

  /**
   * What a rule resolves to - `true` for every row, a filter for the rows matching it, a list for the rows any of it allows, falsy for none.
   *
   * A filter with no condition, or holding an `undefined` value, is for none. A relation matched by an object without an id fails the request.
   *
   * @example
   * const rule: Type.Rule<Note> = [{ owner: user }, { shared: true }];
   */
  type Rule<T extends Type = Type> = Allowed<T> | readonly Allowed<T>[];

  type Allowed<T extends Type> = boolean | Filter<T> | null | undefined | 0 | "";

  /** Model's lifecycle stages, with hooks for a class's rows - registered with `on`. */
  interface On<T extends Type = Type> extends Model.On<T> {
    /**
     * Runs before a row is inserted, receiving its values as `query` would resolve them - a throw cancels the insert.
     *
     * Covers `new`, `insert` and an upsert, which may leave or update an existing row - updating one runs `update` hooks too. Values the database fills, such as an incrementing id, are absent.
     * A function it returns runs after the insert - see `delete`.
     */
    insert?: (row: Omit<Columns<T>, "id"> & Partial<Pick<T, "id">>) => unknown;

    /**
     * Runs before a row is updated by id, receiving it as it is and as it will be - a throw cancels the update.
     *
     * Covers instance `set`, static `update(id)` and an upsert onto an existing row; an update by filter skips it. A missing row skips it.
     * A function it returns runs after the update - see `delete`.
     */
    update?: (row: Columns<T>, next: Columns<T>) => unknown;

    /**
     * Runs before a row is deleted by id, receiving it as `query` resolves it - a throw cancels the delete.
     *
     * Covers instance `delete()`, static `delete(id)` and `remove` called directly; a delete by filter skips it.
     * Runs inside the transaction when there is one. A missing row skips it.
     * A throw or rejection propagates to the caller and the row stays. Through `Remote.handle` the client gets `Request failed.`, the throw as its `cause`.
     * A function it returns runs after the delete, awaited before the delete resolves - inside a transaction, after commit and never after a rollback.
     * A throw or rejection from that function is logged with `console.error`, never rejecting the delete.
     * A promise is awaited; any other return value is ignored.
     */
    delete?: (row: Columns<T>) => unknown;
  }

  export {
    Async,
    Class,
    Columns,
    Compat,
    Conflict,
    Connection,
    Id,
    Constraint,
    Insert,
    Instance,
    Filter,
    List,
    On,
    Query,
    Rule,
    Update
  }
}

async function reject(): Promise<never> {
  throw new Error("No database connection. Please set Type.connection to a valid Connection instance.");
}

class NotReady extends Connection {
  select(){
    return reject();
  }

  insert(){
    return reject();
  }

  update(){
    return reject();
  }

  remove(){
    return reject();
  }
}

let DETACHED: Connection | undefined;

const HANDLED = new WeakMap<Type, unknown>();
const AWAITED = new WeakSet<Type>();
const PENDING = new WeakSet<Type>();

let written = 0;

async function decode(type: typeof Type, row: Record<string, any>, partial?: boolean) {
  const values: Record<string, unknown> = {};

  for (const field of type.fields.values())
    if (!partial || field.column in row)
      values[field.key] = await field.get(row[field.column] ?? undefined, row);

  return values;
}

function journal(entity: Type) {
  return (entity.constructor as typeof Type).connection._journal();
}

function track(entity: Type, values: Record<string, unknown>) {
  const record = journal(entity);

  if (!record || PENDING.has(entity))
    return;

  const before: Record<string, unknown> = {};

  PEEK.add(entity.is);

  try {
    for (const key in values)
      before[key] = (entity as any)[key];
  }
  finally {
    PEEK.delete(entity.is);
  }

  record.undo.push(() => {
    const key = slot(entity.id);

    settle(entity, before);
    rekey(entity, key);
  });
}

function settle(entity: Type, values: Record<string, unknown>) {
  const changed = Object.fromEntries(Object.entries(values).filter(([key, next]) => (
    !(next instanceof Date && +next === +(peek(entity, key) as Date))
  )));

  return write(() => (Model.prototype.set as Function).call(entity, changed) as Model.Updated<Type>);
}

async function receive(connection: Type.Connection, { table, op, id, row }: Connection.Change) {
  for (const [type, loaded] of connection._loaded) {
    if (type.ref !== table)
      continue;

    const primary = type.fields.get("id")!;
    const key = slot(await primary.get(id));
    const entity = loaded.get(key);

    if (!entity || op == "insert")
      continue;

    if (op == "delete") {
      evict(loaded, key, entity);
      continue;
    }

    const [current = {}] = row ? [row] : await connection.select(table, match(primary, id), 1);
    settle(entity, await decode(type, current, true));
  }
}

class Identity extends Map<unknown, Type> {
  get(key: unknown) {
    const entity = super.get(key);

    if (entity && entity.get(null)) {
      this.delete(key);
      return;
    }

    return entity;
  }
}

function register(type: typeof Type){
  scoped(type);

  return entities(type);
}

/** The loaded entities of a class by id - of one already in use, where `register` admits it. */
function entities(type: typeof Type){
  const { connection } = type;
  const types = connection._identity();
  let map = types.get(type);

  if (!map) {
    if (!types.size && types === connection._loaded && connection.subscribe && !connection.get(null))
      connection.set(null, connection.subscribe(change => outside(() => receive(connection, change))));

    types.set(type, map = new Identity());
  }

  return map;
}

/** Classes whose fields are all in `FIELDS` - an entity which failed to start leaves only some. */
const READ = new WeakSet<typeof Type>();
const VIEWS = new WeakMap<typeof Type, boolean>();

function adds(type: typeof Type, parent: typeof Type) {
  const base = parent === Type ? ["id"] : [...parent.fields.keys()];

  return [...type.fields.keys()].some(key => !base.includes(key));
}

function view(type: typeof Type): boolean {
  let is = VIEWS.get(type);

  if (is === undefined) {
    const parent = Object.getPrototypeOf(type) as typeof Type;

    VIEWS.set(type, false);

    try {
      is = parent !== Type && !adds(type, parent) && (view(parent) || adds(parent, Object.getPrototypeOf(parent)));
    }
    catch (error) {
      VIEWS.delete(type);
      throw error;
    }

    VIEWS.set(type, is);
  }

  return is;
}

VIEW.of = type => view(type as typeof Type);

const HOOKS = ["insert", "update", "delete"];

/** Set by a dev server, which removes what a module registered before the module runs again. */
const OWN = Symbol.for("@expressive/mvc.own");

function root(type: typeof Type): typeof Type {
  return !LISTED.has(type) && view(type) ? root(Object.getPrototypeOf(type)) : type;
}

function shared(type: typeof Type) {
  for (const [other, loaded] of type.connection._identity())
    if (loaded.size && other.ref === type.ref)
      return true;

  return false;
}

function drop(type: typeof Type, key: unknown) {
  written++;

  for (const [, entity] of siblings(type, key))
    retire(entity, key);
}

function siblings(type: typeof Type, key: unknown) {
  const found: [typeof Type, Type][] = [];

  for (const [other, loaded] of type.connection._identity()) {
    const entity = other.ref === type.ref && loaded.get(key);

    if (entity)
      found.push([other, entity]);
  }

  return found;
}

function slot(id: unknown) {
  return Array.isArray(id) ? JSON.stringify(id) : id;
}

function locate(type: typeof Type, id: unknown): Connection.Key {
  return type.fields.get("id")!.parts && typeof id == "string" ? JSON.parse(id) : id as Connection.Key;
}

function rekey(entity: Type, before: unknown) {
  const loaded = entities(entity.constructor as typeof Type);
  const after = slot(entity.id);

  if (after !== before) {
    loaded.delete(before);
    loaded.set(after, entity);
  }
}

function retire(entity: Type, key: unknown) {
  const loaded = entities(entity.constructor as typeof Type);
  const record = journal(entity);

  if (record)
    record.done.push(() => evict(loaded, key, entity));
  else
    evict(loaded, key, entity);
}

function evict(loaded: Map<unknown, Type>, key: unknown, entity: Type) {
  loaded.delete(key);
  entity.set(null);
}

/** Encode values given by a caller. A tick passes before it can throw, so `await Type.new(values)` has attached to hear it. */
async function encode(type: Type.Class<any>, data: object, partial?: boolean) {
  await null;
  known(type, data);

  return type["prepare"](data, partial);
}

function exists(entity: Type) {
  const { name } = entity.constructor;

  if (entity.get(null))
    throw new Error(`${name} ${entity.id} was deleted.`);

  if (PENDING.has(entity))
    throw new Error(`${name} is not loaded yet.`);
}

function awaitable<T extends Type>(entity: T): Type.Async<T> {
  function then(this: T, resolve?: (value: T) => unknown, reject?: (reason: unknown) => unknown){
    AWAITED.add(entity);

    return entity.get(() => {}).then(() => {
      delete (entity as any).then;
      return this;
    }).then(resolve, reject);
  }

  Object.defineProperty(entity, "then", { configurable: true, value: then });
  const loaded = () => PENDING.delete(entity);

  PENDING.add(entity);
  entity.get(() => {}).then(loaded, loaded);

  return entity as Type.Async<T>;
}

/**
 * Base class of an entity - a Model whose fields are columns and whose statics query its table.
 *
 * Statics resolve plain frozen rows. Instances are read-only references from `get(id)`, `new(values)` or a relation; write with `await entity.set(patch)`.
 * The table is the class name in snake case unless `static table` is set, or the class is bound under a key.
 * A subclass adding no fields shares its parent's table - see `table`.
 *
 * @example
 * class User extends Type {
 *   name = str();
 *   email = str(unique);
 * }
 */
abstract class Type extends Model {
  /** Primary key - an incrementing integer unless redeclared with `key()`. */
  id: Optional<string | number> = num({ primary: true, increment: true });

  static get loaded(){
    return register(this);
  }

  /**
   * This entity's row - frozen, by property, a relation as its id.
   *
   * Reads a relation's id without loading it. Assigning throws.
   */
  get columns(): Type.Columns<this> {
    const columns: Record<string, unknown> = {};
    const { fields } = this.constructor as typeof Type;

    PEEK.add(this.is);

    try {
      for (const key of fields.keys())
        columns[key] = (this as any)[key];
    }
    finally {
      PEEK.delete(this.is);
    }

    return Object.freeze(columns) as Type.Columns<this>;
  }

  set columns(_: unknown) {
    throw new Error(`${this}.columns is read-only.`);
  }

  /**
   * What `JSON.stringify` and a server function's reply send for this entity - its `columns`, less any a client can't read, an empty one as `null`.
   *
   * A calendar day goes as `YYYY-MM-DD`.
   * Leaves out a column marked `internal` or `{ read: false }`; a key is always sent. Override it to send more or less.
   */
  toJSON(): object {
    const { fields } = this.constructor as typeof Type;
    const { parts = [] } = fields.get("id")!;

    return Object.fromEntries(Object.entries(this.columns).filter(([key]) => {
      const field = fields.get(key)!;

      return field.read || key == "id" || parts.includes(field);
    }).map(([key, value]) => [key, (daylong(fields.get(key)!) ? daily(value) : value) ?? null]));
  }

  /** Runs before `delete()` removes the row - a throw cancels it. Not called by the static `delete`. */
  protected async onDelete?(): Promise<void>;

  set(): Model.Updated<this>;
  /**
   * Write a patch to the row, then settle it into this entity.
   *
   * Resolves the columns it wrote that changed while the write ran, whoever changed them - not computed properties.
   * `null` clears a nullable column. Columns with an `update` option are written too.
   * A patch naming no column with a value writes nothing and resolves no keys.
   * Rejects for a fixed column, a deleted entity, or one still loading. Inside a transaction a rollback restores the entity.
   *
   * @example
   * await user.set({ age: 28 });
   */
  set(patch: Type.Update<this>): Model.Updated<this>;
  set(callback: Model.OnEvent<this>): () => boolean;
  set(key: Model.Event<this>): Model.Updated<this>;
  set(status: null): void;
  set<K extends Model.Event<this>>(event: K | null, callback: Model.OnEvent<this>): () => boolean;
  set(arg1?: unknown, arg2?: unknown): unknown {
    if (!arg1 || typeof arg1 != "object")
      return (super.set as Function)(arg1, arg2);

    const updated: Model.Event<this>[] = [];
    const done = persist(this.is, arg1 as Type.Update<Type>);

    return Object.assign(updated, {
      then: done.then.bind(done)
    }) as unknown as Model.Updated<this>;
  }

  /**
   * Delete this entity's row, then destroy the entity.
   *
   * Calls `onDelete` first. Inside a transaction the entity is destroyed on commit. Rejects when already deleted or still loading.
   * A row others still refer to rejects with an error whose `code` is `referenced`.
   */
  async delete() {
    exists(this);

    const type = this.constructor as typeof Type;
    const { connection, ref } = type;

    if (typeof this.onDelete === "function")
      await this.onDelete();

    await connection.remove(ref, locate(type, this.id));
    drop(type, slot(this.id));
  }

  /** Schema qualifying the table, as `schema.table`. */
  static schema?: string;
  /**
   * The connection this class reads and writes through.
   *
   * Set by `Connection.new([...])`, or assigned: `static connection = Memory.new()`.
   * A class binds to one connection - listing it in a second `new`, or after it joined one, throws.
   * Unset, the class joins the connection created last on first use, while it is open and has no `sync` - a `Memory`.
   * Otherwise every statement rejects with `No database connection`.
   */
  static get connection(): Type.Connection {
    const found = this !== Type && ambient(this);

    if (found)
      return found;

    if (!DETACHED)
      forget(DETACHED = NotReady.new());

    return DETACHED;
  }

  static set connection(value: Type.Connection) {
    Object.defineProperty(this, 'connection', { value, writable: true, configurable: true });
  }

  /**
   * Table name - unless assigned, the key the class is bound under in snake case, else the class name.
   *
   * A key survives bundling where a class name may not - bind with `Connection.new({ User })` to keep the default.
   * Throws for a class with no name of its own, and for a name ending in `$` and a number - a bundler adds them to a name already taken, and may choose another in the next build.
   * Throws too for a class bound without a key to a `Memory` that saves its rows.
   * A subclass that declares no fields of its own is a view - it takes its parent's table, and `get(id)` reuses a row loaded or loading through the parent or another of its views.
   * The parent must declare fields - a base holding only statics is not a table.
   * A class listed in `Connection.new` is never a view - listing one beside a class it would view throws, unless it sets `table`.
   * Under ambient binding, give a fieldless subclass of a base with columns its own `table`.
   */
  static get table(): string {
    if (!LISTED.has(this) && view(this))
      return (Object.getPrototypeOf(this) as typeof Type).table;

    const key = NAMED.get(this);

    if (!key && (!this.name || this.name == "default"))
      throw new Error("A class without a name can't name its table - name it, give it `static table`, or bind it by key: Connection.new({ User }).");

    if (!key && /.\$\d+$/.test(this.name))
      throw new Error(`${this.name} can't name its table - a bundler adds "$" and a number to a class name already taken, and may choose another in the next build. Give it \`static table\`, or bind it by key: Connection.new({ User }). An earlier build may have left rows in "${underscore(this.name)}" - move them to the table you name.`);

    const connection = bound(this);

    if (!key)
      connection?._named(this);

    if (connection)
      claim(CLAIMED.get(connection)!, this, key ?? this.name, connection.using);

    return underscore(key ?? this.name);
  }

  static set table(value: string) {
    Object.defineProperty(this, 'table', { value, writable: true });
  }

  /**
   * Rows a `Remote.handle` request may read - called per request, returning a rule.
   *
   * Your own server code never passes through it.
   * Undeclared, reads are refused; a class with neither `read` nor `write` is not served.
   * A subclass inherits it, and one it declares replaces its parent's, as any static - `super.read()` reaches it.
   * Runs synchronously; a returned promise fails the request, and what it throws reaches the caller as thrown.
   * Return `Type.Rule` of the class for its properties to be checked.
   * To assign one from outside the class, redeclare it there without a body, where no parent gives it one - `static read?(): Type.Rule<Note>`.
   *
   * @example
   * class Note extends Type {
   *   owner = num();
   *
   *   protected static read(): Type.Rule<Note> {
   *     return { owner: session.user };
   *   }
   * }
   */
  protected static read?(): Type.Rule<any>;

  /**
   * Rows a `Remote.handle` request may insert, update or delete - called per request with the operation, returning a rule.
   *
   * Undeclared, writes are refused. Inheritance, timing, typing and assigning are as for `read`.
   * An insert is refused unless the row it would write matches the filter, or one of a list - nothing is filled.
   * An update may write a property the filter names only with a value matching it, and must leave the row inside the rule.
   * An upsert that updates on conflict is asked for `"update"` as well.
   */
  protected static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;

  /** Model's `on` - register a setup handler for every instance of this class and its subclasses. */
  static on<T extends Type>(this: Type.Class<T>, setup: NonNullable<Model.On<T>["setup"]>): () => boolean;

  /**
   * Register hooks for this class and its subclasses, beside Model's lifecycle stages - returns a remover.
   *
   * `insert` runs around an insert, `update` and `delete` around a write by id, on whichever connection binds the class, each registration in order;
   * with `update` or `delete` registered, the write selects its row first.
   *
   * @example
   * User.on({
   *   delete(row){
   *     if (row.id == 1)
   *       throw new Error("The first user stays.");
   *
   *     return () => console.log("deleted", row.id);
   *   }
   * });
   */
  static on<T extends Type>(this: Type.Class<T>, handler: Type.On<T>): () => boolean;

  static on<T extends Type>(this: Type.Class<T>, handler: Type.On<T> | NonNullable<Model.On<T>["setup"]>){
    scoped(this);

    const stop = (Model.on as Function).call(this, handler) as () => boolean;

    if (typeof handler == "function" || !HOOKS.some(key => key in handler))
      return stop;

    const entry = { type: this as Type.Class, handler: handler as Type.On<any> };

    REGISTERED.add(entry);

    const off = () => [stop(), REGISTERED.delete(entry)].includes(true);

    (globalThis as { [OWN]?: (stop: () => boolean) => void })[OWN]?.(off);

    return off;
  }

  static get ref() {
    const { schema, table } = this;
    return schema ? `${schema}.${table}` : table;
  }

  static get fields(): Map<string, Field> {
    if (!READ.has(this)) {
      READ.add(this);

      try {
        (Model.new as Function).call(this).set(null);
      }
      catch (error) {
        READ.delete(this);
        throw error;
      }
    }

    return FIELDS.get(this)!;
  }

  /** Model's context lookup - the instance of this class in context; throws when there is none. */
  static get<T extends Type>(this: Model.Extends<T>): T;
  /** Model's context lookup - `undefined` when there is none. */
  static get<T extends Type>(this: Model.Extends<T>, required: false): T | undefined;
  /**
   * Reference an entity by id - synchronous, through the identity map.
   *
   * Returns the loaded entity, or a placeholder whose columns suspend until its row lands. Concurrent calls share one instance.
   * Await it for the loaded entity. A missing row rejects with `No <Class> found with id <id>`.
   * A failed load rejects too. Unless awaited before it fails, it is also reported to `catch` as `setup`.
   * A composite key takes its tuple or its `id` string.
   *
   * @example
   * const user = User.get(1);
   * user.get(({ name }) => console.log(name));
   * await user;
   */
  static get<T extends Type>(this: Model.Extends<T>, id: Type.Id<T>): Type.Async<T>;
  static get<T extends Type>(this: Model.Extends<T>, id?: Type.Id<T> | false): T | undefined {
    if (typeof id != "number" && typeof id != "string" && !Array.isArray(id))
      return super.get(id as false) as T | undefined;

    return Context.get(this, () => reference(this as unknown as Type.Class<T>, id));
  }

  /**
   * Encode property values as a row keyed by column.
   *
   * Validates and fills fallbacks. `partial` encodes only the keys given plus `update` values, for an update.
   */
  protected static async prepare<T extends Type>(
    this: Type.Class<T>,
    data: Update<T>,
    partial?: boolean
  ){
    const row: Record<string, any> = {};

    for (const field of this.fields.values())
      await field.apply(row, data, partial);

    return row;
  }

  /**
   * Insert a row and return its entity at once.
   *
   * Columns suspend until the row lands; await it for the entity with `id` and defaults. A failed insert destroys it and rejects.
   * Rejects for a key that isn't a column.
   * Inside a transaction a rollback destroys it. For the row alone use `insert`.
   *
   * @example
   * const ann = await User.new({ name: "Ann" });
   * await ann.set({ age: 28 });
   */
  static new<T extends Model>(this: Model.Type<T>, values: T extends Type ? Type.Insert<T> : never): Type.Async<T> {
    const type = this as unknown as typeof Type;

    scoped(type);

    return awaitable(placeholder(() => (Model.new as Function).call(type, async (entity: Type) => {
      const { loaded } = type;

      try {
        const row = await encode(type, values);
        const inserted = await type.connection.insert(type.ref, row, true);

        settle(entity, await decode(type, inserted));
        loaded.set(slot(entity.id), entity);
        journal(entity)?.undo.push(() => evict(loaded, slot(entity.id), entity));
      }
      catch (error) {
        if (AWAITED.has(entity))
          HANDLED.set(entity, error);

        throw error;
      }
    }) as T & Type));
  }

  /**
   * Update one row by id.
   *
   * Settles the change into every loaded entity of the row, views included. Columns with an `update` option are written too. Throws for a fixed column, or a key that isn't a column.
   * A missing row is not an error.
   */
  static async update<T extends Type>(this: Type.Class<T>, id: Type.Id<T>, data: Type.Update<T>): Promise<void>;
  /**
   * Update every row matching a filter, resolving how many changed.
   *
   * Throws on an empty filter, a fixed column, or a key that isn't a column. Loaded entities among them settle the change.
   */
  static async update<T extends Type>(this: Type.Class<T>, where: Type.Filter<T>, data: Type.Update<T>): Promise<number>;
  static async update<T extends Type>(this: Type.Class<T>, id: Type.Id<T> | Type.Filter<T>, data: Type.Update<T>): Promise<void | number> {
    if (isQuery(id))
      return updateWhere(this, id, data);

    const { connection, ref } = this;
    const row = await encode(this, data, true);

    register(this);
    await connection.update(ref, locate(this, id), row);
    written++;
    await spread(this, slot(id), row);
  }

  /** Insert a row unless one exists - resolves the stored row, `undefined` when the existing one is left. */
  static async insert<T extends Type>(this: Type.Class<T>, data: Type.Insert<T>, options: Type.Conflict<T> & { conflict: "ignore" }): Promise<Type.Columns<T> | undefined>;
  /**
   * Insert a row, resolving it as stored - `id`, defaults and generated values included.
   *
   * With `conflict: "update"` an existing row takes the columns given; with `"replace"` every column, omitted ones reset.
   * Fixed and `keep` columns stay; columns with an `update` option take that value. `on` names the properties identifying the row.
   * The change settles into a loaded entity.
   * Throws for a key that isn't a column.
   *
   * @example
   * await User.insert({ name: "Ann", email: "ann@example.com" });
   * await User.insert(row, { conflict: "update", on: "email" });
   */
  static async insert<T extends Type>(this: Type.Class<T>, data: Type.Insert<T>, options?: Type.Conflict<T> & { conflict: "update" | "replace" }): Promise<Type.Columns<T>>;
  /** Insert with a conflict mode chosen at runtime - `undefined` when `"ignore"` leaves an existing row. */
  static async insert<T extends Type>(this: Type.Class<T>, data: Type.Insert<T>, options: Type.Conflict<T>): Promise<Type.Columns<T> | undefined>;
  static async insert<T extends Type>(this: Type.Class<T>, data: Type.Insert<T>, options?: Type.Conflict<T>){
    const { connection, fields, ref } = this;
    const given = data as Type.Update<T>;
    const input = await encode(this, given);
    const set = options && options.conflict != "ignore" ? await this.prepare({}, true) : {};

    register(this);

    const inserted = await connection.insert(ref, input, true, options && conflict(this, given, set, options));

    written++;

    if (!inserted)
      return;

    const columns = await row(fields, inserted) as Type.Columns<T>;

    await spread(this, slot(columns.id), inserted);

    return columns;
  }

  /**
   * Delete one row by id, destroying its loaded entity.
   *
   * A missing row is not an error; `onDelete` does not run.
   * A row others still refer to rejects with an error whose `code` is `referenced`.
   */
  static async delete<T extends Type>(this: Type.Class<T>, id: Type.Id<T>): Promise<void>;
  /**
   * Delete every row matching a filter, resolving how many.
   *
   * Throws on an empty filter. Loaded entities among them are destroyed; `onDelete` does not run.
   * One others still refer to rejects with an error whose `code` is `referenced`, and none are deleted.
   */
  static async delete<T extends Type>(this: Type.Class<T>, where: Type.Filter<T>): Promise<number>;
  static async delete<T extends Type>(this: Type.Class<T>, id: Type.Id<T> | Type.Filter<T>): Promise<void | number> {
    if (isQuery(id))
      return deleteWhere(this, id);

    const { connection, ref } = this;

    register(this);
    await connection.remove(ref, locate(this, id));
    drop(this, slot(id));
  }

  /**
   * The live entities matching a filter, as a list that loads on first use - nothing is selected here.
   *
   * Await it for the loaded list, or read it in an effect or component, where it suspends.
   * `true` matches every row. Throws without a filter. Filters and orders as `query` does.
   * `limit` caps what it loads - `0` loads nothing, `Infinity` every match.
   *
   * @example
   * const admins = await User.where({ admin: true });
   * const everyone = await User.where(true);
   * const count = await User.where({ admin: true }).count();
   */
  static where<T extends Type, F extends Type.Filter<T> = {}>(
    this: Type.Class<T>,
    where: (F & Type.Filter<T>) | true,
    limit?: number
  ): Type.List<T, Fills<F>> & PromiseLike<Type.List<T, Fills<F>>> {
    return held(source(this), given(this, where), limit);
  }

  /** Count rows matching a filter - the whole table when omitted. */
  static async count<T extends Type>(this: Type.Class<T>, where: Type.Filter<T> = {}): Promise<number> {
    return await tally(this, within(this, where));
  }

  /** The live entity matching a filter - `undefined` when `expect` is false and none matches. */
  static async one<T extends Type>(this: Type.Class<T>, where: Type.Filter<T> | undefined, expect: boolean): Promise<T | undefined>;
  /** The newest entity by the class's default order, or `undefined` when the table is empty. */
  static async one<T extends Type>(this: Type.Class<T>, expect: false): Promise<T | undefined>;
  /**
   * The live entity matching a filter; rejects when none matches.
   *
   * Loads as `load(where, 1)` does - a loaded entity settles the fetched row and is returned as is.
   * Without a filter, the newest by the class's default order; a class without one throws. Use `get(id)` for an id.
   * A filter holding `undefined` throws, where `where` and `query` would drop the condition.
   *
   * @example
   * const admin = await User.one({ role: "admin" });
   */
  static async one<T extends Type>(this: Type.Class<T>, where?: Type.Filter<T>, expect?: true): Promise<T>;
  static async one<T extends Type>(this: Type.Class<T>, where?: Type.Filter<T> | false, expect?: boolean){
    if (where === false) {
      where = undefined;
      expect = false;
    }

    if (where !== undefined && !isQuery(where))
      throw new Error(`${this.name}.one() takes a filter - use get(id) for an id.`);

    within(this, where);
    whole(this.name, where);

    if (!(where = newest(this, where)))
      throw new Error(`${this.name}.one() needs a filter - it has no created() column or incrementing id to order by.`);

    const [entity] = await this.load(where, 1);

    if (!entity && expect !== false)
      throw new Error(`No ${this.name} found with: \n${JSON.stringify(where, null, 2)}\n`);

    return entity;
  }

  /**
   * A `Query` over this table selecting what the callback returns.
   *
   * `self` is the table's columns; `where` is the `Query` function. Needs a connection with `prepare`.
   *
   * @example
   * const names = await User.query((user, where) => {
   *   where(user.admin).equal(true);
   *   return user.name;
   * });
   */
  static query<T extends Type, R extends {}>(
    this: Type.Class<T>,
    where: (self: Query.From<T>, where: Query.Where) => R
  ): Query.Selects<R>;
  /** A `Query` over this table selecting its rows - the callback only adds conditions. */
  static query<T extends Type>(
    this: Type.Class<T>,
    where: (self: Query.From<T>, where: Query.Where) => void
  ): Query.Selects<Query.From<T>>;
  /**
   * A read of rows matching a filter, as frozen columns - no entities. Selects when awaited or iterated.
   *
   * Newest first unless the filter orders with `asc()` / `desc()`: by a `created()` column then id - by id within a millisecond when ids are not incrementing - else an incrementing id, else unordered.
   * With a `limit`, ties break by id.
   * `from` as a row of this read resumes after it - a row passed through JSON works. Resuming rejects when that row has no value in an order column, or the order is a composite key.
   * Runs on any connection - it needs only `select`.
   *
   * @example
   * await User.query({ name: [isLike("G%"), asc()], age: greaterThan(17) });
   * const latest = await User.query({ admin: true }, 20);
   * for await (const batch of User.query({ admin: true }, 100))
   *   batch.forEach(send);
   */
  static query<T extends Type>(
    this: Type.Class<T>,
    where?: Type.Filter<T>,
    limit?: number,
    from?: Type.Columns<T>
  ): Type.Query<T>;
  static query(this: Type.Class, where?: Type.Filter<any> | ((self: any, where: Query.Where) => unknown), limit?: number, from?: Type.Columns<any>){
    if (typeof where != "function")
      return scope(this, where, limit, from ? { after: from } : {});

    return Query(from => {
      const self = from(this);
      return where(self, from) || self;
    });
  }

  /**
   * Returns the function answering each request from this class's stand-in in a client build, on the class's own connection.
   *
   * Called once by `@expressive/rpc`, in no request, for a class a client module imports from a server module. The function runs in the request.
   * Runs as `Remote.handle` does - validation, rules, hooks. A class with neither `read` nor `write` is refused; any other shares every stored property its column doesn't keep back.
   * Rows answer by property - a relation as its id, a missing value as `null`.
   * `{ op: "schema" }` answers the class's key and properties, where a rule serves the caller anything.
   * `{ op: "count" }` answers how many rows a filter matches, where `read` covers them.
   * `{ op: "query" }` runs a `Query` a client built - reads only, each table scoped by its class's `read` rule.
   * A query names any class of the connection and a relation leads to its own, each by that class's `read` and `write` alone - no gate runs for it, and no client need import it.
   * Neither reaches one with its own `server` - requests to that class go only to the function it returned.
   * An update answers the stored row where `read` covers it.
   * Resolves `{ data }`, or `{ error: { code, message } }` for a refusal. A failure past validation throws, its cause kept here, as does a rule.
   */
  protected static server(this: Type.Class, _served: { address: string }): (body: unknown) => Promise<unknown> {
    return async body => (await import('./remote')).serve(this as unknown as typeof Type, body);
  }

  /** Select and decode rows - the path under `query`. */
  protected static async fetch<T extends Type>(
    this: Type.Class<T>,
    from?: Type.Constraint[] | Type.Filter<T>,
    limit?: number,
    offset?: number
  ){
    const rows = await select(this, from, limit, offset);
    return Promise.all(rows.map(raw => row(this.fields, raw) as Promise<Type.Columns<T>>));
  }

  /**
   * Find live entities matching a filter - one select for the whole call.
   *
   * Filters and orders as `query` does. A loaded entity settles its fetched row and is returned as is; others are created and loaded.
   * Omit `limit`, or pass `Infinity`, for every match. A `limit` of `0` loads nothing, without a select.
   *
   * @deprecated Use `where` - `await Class.where(filter, limit)` resolves the same entities, as a list.
   *
   * @example
   * const posts = await Post.load({ author: user }, 20);
   * await posts[0].set({ title: "Hello" });
   */
  static async load<T extends Type>(
    this: Type.Class<T>,
    where?: Type.Filter<T>,
    limit?: number,
    offset?: number
  ): Promise<T[]> {
    if (limit === 0)
      return [];

    const rows = await select(this, where, limit === Infinity ? undefined : limit, offset);

    return Promise.all(rows.map(async raw => {
      const values = await decode(this, raw);
      const { loaded } = this;
      const key = slot(values.id);
      let entity = loaded.get(key) as T | undefined;

      if (entity) {
        track(entity, values);
        settle(entity, values);
      }
      else
        loaded.set(key, entity = write(() => (Model.new as Function).call(this, values) as T));

      await spread(this, key, raw, entity);

      return entity;
    }));
  }
}

async function select(
  type: typeof Type,
  from?: Type.Constraint[] | Type.Filter<any>,
  limit?: number,
  offset: number = 0
){
  const { connection, ref } = type;
  const constraints = Array.isArray(from) ? distinct(type, from) : within(type, from);
  const query = [] as Type.Constraint[];

  if (limit)
    constraints.push(...settled(type, constraints));
  else if (!Array.isArray(from))
    constraints.push(...ordering(type, constraints));

  for (const constraint of constraints)
    query.push(...await stored(type, constraint));

  register(type);

  const sorted = new Set<string>();

  return connection.select(ref, query.filter(item => (
    !ordered(item) || !sorted.has(item[0]) && sorted.add(item[0])
  )), limit, offset);
}

/** A constraint by column, its values stored - a composite key as one per part. */
async function stored(type: typeof Type, [key, op, value]: Type.Constraint): Promise<Type.Constraint[]> {
  if (op == "OR")
    return [["", op, await Promise.all((value as Type.Constraint[][]).map(async list => (
      (await Promise.all(list.map(item => stored(type, item)))).flat()
    )))]];

  const field = type.fields.get(key)!;

  if (field.parts) {
    if (op != "=" && op != "asc" && op != "desc")
      throw new Error(`${type.name}.${key} is a composite key and can only be matched or ordered.`);

    const parts = locate(type, value) as unknown[];

    return Promise.all(field.parts.map(async (part, i): Promise<Type.Constraint> => (
      [part.column, op, op == "=" ? await part.set(parts[i], true) : undefined]
    )));
  }

  if (BARE.has(op))
    value = undefined;
  else if (!op.includes("LIKE"))
    [op, value] = await resolved(field, op, value);

  return [[field.column, op, value]];
}

/** A condition with its values stored - one naming a related row that doesn't exist matches nothing. */
async function resolved(field: Field, op: string, value: unknown): Promise<[op: string, value: unknown]> {
  const given = [value].flat();
  const found = await Promise.all(given.map(value => field.set(present(value), true)));

  if ("entity" in field) {
    const known = found.filter((id, i) => id != null || given[i] == null);

    if (known.length < found.length)
      return ["IN", op == "IN" ? known : []];
  }

  return [op, Array.isArray(value) ? found : found[0]];
}

const BARE = new Set(["asc", "desc", "IS NULL", "IS NOT NULL"]);

/** The class's own order, unless the constraints give one. */
function ordering(type: typeof Type, constraints: Type.Constraint[]): Type.Constraint[] {
  return orders(constraints).length ? [] : buildConstraints(newest(type) || {});
}

function settled(type: typeof Type, constraints: Type.Constraint[]): Type.Constraint[] {
  const added = ordering(type, constraints);
  const order = [...constraints, ...added].filter(ordered);

  if (!order.some(([key]) => key == "id"))
    added.push(["id", order.length ? order[0][1] : "desc", undefined]);

  return added;
}

interface Cursor {
  after?: Record<string, any>;
  done?: boolean;
}

interface Batch<T extends Type> {
  rows: Type.Columns<T>[];
  next: Cursor;
}

function scope<T extends Type>(type: Type.Class<T>, where: Type.Filter<T> | undefined, limit: number | undefined, from: Cursor): Type.Query<T> {
  if (limit === Infinity)
    limit = undefined;

  const step = async (cursor: Cursor): Promise<Batch<T>> => {
    const rows = cursor.done || limit === 0 ? [] : await page(type, where, limit, cursor);

    return {
      rows,
      next: {
        after: rows[rows.length - 1],
        done: !limit || rows.length < limit
      }
    };
  };

  const members = {
    query: (more?: Type.Filter<T>, max = limit, start?: Type.Columns<T>): Type.Query<T> =>
      scope(type, narrow(where, more) as Type.Filter<T>, max, start === undefined ? from : { after: start }),
    async *[Symbol.asyncIterator](){
      for (let batch = await step(from); batch.rows.length; batch = await step(batch.next))
        yield batch.rows;
    }
  };

  return thenable(() => step(from).then(batch => batch.rows), members);
}

/** An order by property, a composite key as each of its parts. */
function stepped(type: typeof Type, order: Type.Constraint[]){
  return order.flatMap(([key, op]) => (type.fields.get(key)!.parts || [{ key }]).map(({ key }): Order => [key, op]));
}

const SOURCES = new WeakMap<typeof Type, Source>();

function source<T extends Type>(type: Type.Class<T>): Source<T> {
  let found = SOURCES.get(type) as Source<T> | undefined;

  if (!found)
    SOURCES.set(type, found = {
      name: type.name,
      load: (where, limit) => type.load(where, limit),
      one: (where, expect) => type.one(where, expect as true),
      count: where => type.count(where),
      query: (where, limit, from) => scope(type, where, limit, from ? { after: from } : {}),
      insert: values => (type.new as Function).call(type, values),
      written: () => written,
      related(key){
        within(type, { [key]: undefined });
        return "entity" in type.fields.get(key)!;
      },
      order(where, limit){
        const constraints = within(type, where);

        return stepped(type, orders([...constraints, ...(limit ? settled : ordering)(type, constraints)]));
      }
    });

  return found;
}
async function page<T extends Type>(type: Type.Class<T>, where: Type.Filter<T> | undefined, limit: number | undefined, { after }: Cursor){
  if (!after)
    return type["fetch"](where, limit);

  const filter = within(type, where);
  const base = [...filter, ...settled(type, filter)];
  const order = orders(base);

  const blank = (key: string) => {
    const { nullable, optional } = type.fields.get(key)!;
    return nullable || optional;
  };

  if (order.some(([key]) => after[key] == null && !blank(key) || type.fields.get(key)!.parts))
    throw new Error(`${type.name}.query() cannot resume after a row without ${order.map(([key]) => key).join(", ")}.`);

  const rows: Type.Columns<T>[] = [];

  for (let level = order.length; level--;) {
    const [key, op] = order[level];
    const value = after[key];
    const pivot = order.slice(0, level).map(([key]): Type.Constraint => [key, after[key] == null ? "IS NULL" : "=", after[key]]);
    const next: Type.Constraint[] = [];

    if (value != null)
      next.push([key, op == "asc" ? ">" : "<", value]);

    if (blank(key) && (value == null) == (op == "desc"))
      next.push([key, value == null ? "IS NOT NULL" : "IS NULL"]);

    for (const item of next)
      if (!limit || rows.length < limit)
        rows.push(...await type["fetch"]([...base, ...pivot, item], limit && limit - rows.length));
  }

  return rows;
}

function newest(type: typeof Type, where: Type.Filter<any> = {}): Type.Filter<any> | undefined {
  if (Object.keys(where).length)
    return where;

  const recent = Array.from(type.fields.values()).find(field => RECENT in field);
  const order = recent && { [recent.key]: desc(), id: desc() } || type.fields.get("id")!.increment && { id: desc() };

  return order || undefined;
}

function reference<T extends Type>(type: Type.Class<T>, id: Type.Id<T>): T {
  const { loaded } = type;
  const key = slot(id);
  const cached = loaded.get(key);

  if (cached)
    return cached as T;

  let kin: Type | undefined;

  for (const [other, sibling] of siblings(type, key))
    if (root(other) === root(type) && !sibling.get(null)) {
      if (PENDING.has(sibling)) {
        kin ??= sibling;
        continue;
      }

      const entity = write(() => (Model.new as Function).call(type, sibling.columns) as T);

      loaded.set(key, entity);
      return entity;
    }

  const { parts } = type.fields.get("id")!;
  const values = parts ? Object.fromEntries(parts.map((part, i) => [part.key, (locate(type, id) as unknown[])[i]])) : { id };
  const entity = placeholder(() => (Model.new as Function).call(type, values, load) as T);

  async function load(){
    try {
      if (kin && await kin.get(() => {}).then(() => !kin!.get(null), () => false)) {
        settle(entity, kin.columns);
        return;
      }

      const [row] = await select(type, { id: equal(id) }, 1);

      if (!row) {
        const error = new Error(`No ${type.name} found with id ${id}`);

        HANDLED.set(entity, error);
        throw error;
      }

      settle(entity, await decode(type, row));
    }
    catch (error) {
      if (loaded.get(key) === entity)
        loaded.delete(key);

      if (AWAITED.has(entity))
        HANDLED.set(entity, error);

      throw error;
    }
  }

  loaded.set(key, entity);

  return awaitable(entity);
}

async function persist(entity: Type, patch: Type.Update<Type>) {
  exists(entity);

  const type = entity.constructor as typeof Type;

  if (!Object.entries(patch).some(([key, value]) => value !== undefined && type.fields.has(key)))
    return [];

  const row = await type["prepare"](patch, true);
  const key = slot(entity.id);
  const events = new Set<unknown>();
  const stop = (entity as Model).set(event => void events.add(event));

  try {
    await type.connection.update(type.ref, locate(type, entity.id), row);
    written++;

    const values = await decode(type, row, true);

    track(entity, values);

    const updated = settle(entity, values);

    rekey(entity, key);
    await spread(type, key, row, entity);
    await updated;

    return Object.keys(values).filter(key => events.has(key));
  }
  finally {
    stop();
  }
}

async function spread(type: typeof Type, key: unknown, row: Record<string, unknown>, except?: Type) {
  for (const [other, entity] of siblings(type, key))
    if (entity !== except) {
      const values = await decode(other, row, true);

      track(entity, values);
      settle(entity, values);
      rekey(entity, key);
    }
}

function conflict<T extends Type>(type: typeof Type, given: Record<string, unknown>, set: Record<string, unknown>, options: Type.Conflict<T>) {
  const { fields } = type;
  const column = (key: unknown) => fields.get(key as string)!.column;
  const on = options.on ? [options.on].flat().map(column) : columns(fields.get("id")!);
  const keep = (options.keep || []).map(column);

  if (options.conflict == "ignore")
    return { on };

  const writable = Array.from(fields.values()).filter(field => (
    !field.absent && !field.parts && !field.fixed && !on.includes(field.column) && !keep.includes(field.column)
  ));

  const named = (field: Field) => given[field.key] !== undefined;
  const touched = (field: Field) => !named(field) && field.column in set;
  const replaced = (field: Field) => options.conflict == "replace" && !field.primary;

  return {
    on,
    update: writable.filter(field => !touched(field) && (named(field) || replaced(field))).map(field => field.column),
    set: Object.fromEntries(writable.filter(touched).map(field => [field.column, set[field.column]]))
  };
}

async function adopt<T extends Type>(type: Type.Class<T>, id: T["id"]): Promise<T | undefined> {
  const { loaded } = type;
  let entity = loaded.get(id) as T | undefined;

  if (entity)
    return entity;

  const [raw] = await select(type, { id: equal(id) }, 1);

  if (!raw)
    return;

  const values = await decode(type, raw);

  entity = loaded.get(values.id) as T | undefined;

  if (!entity)
    loaded.set(values.id, entity = write(() => (Model.new as Function).call(type, values) as T));

  settle(entity, values);

  return entity;
}

Type.on({
  catch(error) {
    if (HANDLED.get(this) !== error)
      return error;
  }
});

function isQuery(where: unknown): where is Type.Filter<any> {
  return typeof where == "object" && where !== null && !Array.isArray(where);
}

async function conditions(type: typeof Type, where: Type.Filter<any>){
  const constraints = await found(type, within(type, where));

  if (!constraints.length)
    throw new Error(`${type.name} needs a condition to write by query.`);

  return constraints;
}

/** Conditions with each relation matched by fields as the ids it finds. */
function found(type: typeof Type, constraints: Type.Constraint[]): Promise<Type.Constraint[]> {
  return Promise.all(constraints.filter(item => !ordered(item)).map(async ([key, op, value]): Promise<Type.Constraint> => {
    if (op == "OR")
      return [key, op, await Promise.all((value as Type.Constraint[][]).map(list => found(type, list)))];

    const field = type.fields.get(key)!;

    if ("entity" in field && value != null && !op.includes("LIKE"))
      [op, value] = await resolved(field, op, value);

    return [key, op, value];
  }));
}

async function tally(type: typeof Type, constraints: Type.Constraint[]): Promise<number> {
  return matching(type, await found(type, constraints)) as unknown as Promise<number>;
}

function matching(type: typeof Type, constraints: Type.Constraint[], act?: (verbs: Query.Verbs<any>) => void){
  return Query(function(from){
    const self = from(type);
    const { fields } = this.tables.get(self)!;

    const where = ([key, op, value]: Type.Constraint): Expression[] => {
      if (op == "OR")
        return [this.andOr(...(value as Type.Constraint[][]).map(list => this.andOr(...list.flatMap(where))))];

      const field = fields.get(key)!;

      if (field.parts) {
        if (op != "=")
          throw new Error(`${type.name}.${key} is a composite key and can only be matched or ordered.`);

        const parts = locate(type, value) as unknown[];

        return field.parts.map((part, i) => this.where(fields.get(part.key)!, "=", parts[i]));
      }

      return [op == "IS NULL" || op == "IS NOT NULL"
        ? this.where(field, op == "IS NULL" ? "=" : "<>", null)
        : this.where(field, op == "!=" ? "<>" : op, Array.isArray(value) ? value.map(present) : present(value))];
    };

    constraints.forEach(where);

    if (act)
      act(from(self));
  });
}

function assigned(type: typeof Type, data: Type.Update<any>){
  const values: Record<string, unknown> = {};

  known(type, data);

  for (const [key, field] of type.fields) {
    const given = (data as Record<string, unknown>)[key];
    const value = given === undefined ? updates(field) : given;

    if (field.fixed)
      fixes(field, given);
    else if (value !== undefined)
      values[key] = present(value);
  }

  return values;
}

/** Update every row matching, or delete it without `data`, in one statement - resolving how many. */
async function rewrite(type: typeof Type, constraints: Type.Constraint[], data?: Type.Update<any>){
  const values = data && assigned(type, data);

  return matching(type, await found(type, constraints), verbs => values ? verbs.update(values) : verbs.delete());
}

/** Update the row of `id`, or delete it without `data`, only while it matches `scope` as it is written - resolving whether it did. */
async function guarded(type: typeof Type, id: Connection.Key, scope: Type.Constraint[], data?: Type.Update<any>){
  const { connection, ref } = type;
  const { around } = HOOKED.get(connection)!;
  const missed = new Error();
  const act = async () => {
    if (!await rewrite(type, [["id", "=", id], ...scope], data))
      throw missed;
  };

  register(type);

  try {
    if (data) {
      const row = await type["prepare"](data, true);

      await around("update", ref, act, id, row);
      written++;
      await spread(type, slot(id), row);
    }
    else {
      await around("delete", ref, act, id);
      drop(type, slot(id));
    }

    return true;
  }
  catch (error) {
    if (error !== missed)
      throw error;

    return false;
  }
}

async function updateWhere(type: typeof Type, where: Type.Filter<any>, data: Type.Update<any>){
  const { fields } = type;
  const constraints = await conditions(type, where);

  register(type);

  const values = assigned(type, data);
  const affected = shared(type) ? await select(type, constraints) : [];
  const count = await matching(type, constraints, verbs => verbs.update(values));

  if (affected.length) {
    const changed = await type["prepare"](values as Type.Update<Type>, true);

    for (const raw of affected)
      await spread(type, slot((await row(fields, raw)).id), changed);
  }

  return count;
}

async function deleteWhere(type: typeof Type, where: Type.Filter<any>){
  const { fields } = type;
  const constraints = await conditions(type, where);

  register(type);
  const affected = shared(type) ? await select(type, constraints) : [];
  const count = await matching(type, constraints, verbs => verbs.delete());

  for (const raw of affected)
    drop(type, slot((await row(fields, raw)).id));

  return count;
}

export {
  adopt,
  guarded,
  rewrite,
  ordering,
  root,
  newest,
  select,
  source,
  stepped,
  tally,
  Type,
  Type as default,
  type Columns,
  type Compat,
  type Fills,
  type Insert,
};