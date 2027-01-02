import { def, Model } from '@expressive/mvc';

import { daily, midnight } from './day';
import { given, held, type Order, type Source } from './list';
import { buildConstraints, orders, Where, whole } from './where';

type Values = Record<string, any>;
type Class = typeof Type & (new (row?: Values) => Type & Values);

interface Link {
  address: string;
  name: string;
}

type Send = (body: unknown) => Promise<any>;

interface Schema {
  name: string;
  key: string[];
  fields: Record<string, { type?: string; to?: string; at?: string; nullable?: true; optional?: true; unique?: true; fixed?: true; update?: true }>;
  related: Record<string, Schema>;
  /** Lists by property - without `by`, one its server filters. */
  many?: Record<string, { to: string; at: string; by?: string; order?: Order[] }>;
  /** How the class orders rows unless told otherwise. */
  order?: Order[];
  at?: string;
}

interface Served {
  send: Send;
  type: Function;
  root?: Served;
  schema?: Schema;
  asked?: Promise<Schema>;
  equipped?: Promise<unknown>;
  query?: { fields: Map<string, unknown>; connection: unknown };
}

/** What an entity's values are from, by `clock`. */
interface Settled {
  /** When the latest row applied was asked for. */
  row: number;
  /** By property saved, when its save was sent and when that settled. */
  saved: Map<string, { sent: number, done: number }>;
}

const SERVED = new WeakMap<object, Served>();
const NAMED = new Map<string, Map<string, Function>>();
const PLACED = new Map<string, Function>();
const REACHED = new Map<string, Function>();
const LOADED = new Map<object, Map<string, Type>>();
const ASKED = new WeakMap<object, Map<string, Promise<void>>>();
const OPEN = new WeakMap<object, { ids: Set<unknown>, sent: Promise<void> }>();
const ARRIVED = new WeakMap<object, Type[]>();
const BESIDE = new WeakMap<object, Type[]>();
const FAILED = new WeakMap<object, Map<string, unknown>>();
const SETTLED = new WeakMap<object, Settled>();
/** When a row was last deleted, by `clock` - by table, or by class where its server names none. Kept while a read is open. */
const DROPPED = new Map<unknown, Map<string, number>>();
const MOST = 1000;

let RAW: object | undefined;
let written = 0;
/** Counts requests sent and saves settled, to order the one by the other. */
let clock = 0;
/** Reads which make entities, still to be answered. */
let reading = 0;

function find(type: object): Served | undefined {
  for (let next: object | null = type; next; next = Object.getPrototypeOf(next)) {
    const found = SERVED.get(next);

    if (found)
      return found;
  }
}

function served(type: object): Served {
  const found = find(type);

  if (found)
    return found;

  throw new Error(`${(type as Class).name} has no class on a server behind it - only a class imported from a server module extends this Type.`);
}

function schema(type: object): Promise<Schema> {
  const from = served(type);

  return from.asked ||= ask(type, { op: "schema" }).then(
    (schema: Schema) => {
      if (schema.at && !from.root)
        PLACED.set(schema.at, from.type);

      return from.schema = schema;
    },
    (error: unknown) => {
      from.asked = undefined;
      throw error;
    }
  );
}

/** Whether a 404 is the host's own, for a class the page doesn't use - the server throws a gate's as a subclass of the plain error that carries it. */
const unserved = (cause: Error & { status?: number }) => cause.status == 404 && Object.getPrototypeOf(Object.getPrototypeOf(cause)) == Error.prototype;

function refused(name: string, cause: Error){
  const { document, reportError } = globalThis as { document?: unknown; reportError?(error: Error): void };
  const unsent = cause instanceof TypeError || cause.name == "AbortError";

  if (document && reportError && !unsent && !unserved(cause))
    reportError(new Error(`${name} was refused by its server as it was imported: ${cause.message}`, { cause }));
}

function equipped(type: object){
  const from = served(type);

  if (from.query)
    return from.query;

  const waiting = from.equipped ||= Promise.all([import('./query/pack'), schema(type)]).then(
    ([{ equip }, schema]) => from.query = equip(from.type, schema, {
      ask: body => ask(type, body),
      stale: () => from.asked = from.equipped = from.query = undefined
    }),
    (error: unknown) => {
      from.equipped = undefined;
      throw error;
    }
  );

  waiting.catch(() => {});

  throw waiting;
}

function key(type: object){
  return served(type).schema!.key;
}

function failed({ message, code }: { message: string, code: string }){
  return Object.assign(new Error(message), { name: "RemoteError", code });
}

async function ask(type: object, body: Values){
  const { data, error } = await served(type).send({ v: 1, ...body });

  if (error)
    throw failed(error);

  return data;
}

function loaded(type: object){
  return LOADED.get(type) || LOADED.set(type, new Map()).get(type)!;
}

function refuse(type: Function, method: string): never {
  throw new Error(`${type.name}.${method} doesn't run on a client yet.`);
}

/** A value as sent for a property of `kind` - an entity as its id, as is any row given for a relation, and a date as its calendar day. */
function plain(value: unknown, kind?: string): unknown {
  if (value instanceof Type)
    return value.id;

  if (Array.isArray(value))
    return value.map(item => plain(item, kind));

  if (kind == "day")
    return daily(value);

  return kind == "one" && (value as Values | null)?.id != null ? (value as Values).id : value;
}

/** Whether a property is a calendar day - `YYYY-MM-DD` to and from the server, local midnight here. */
const daylong = (type: object, key: string) => served(type).schema!.fields[key]?.type == "day";

function sent(type: object, values: Values){
  const { fields } = served(type).schema!;
  const data: Values = {};

  for (const key in values)
    if (values[key] !== undefined)
      data[key] = plain(values[key], fields[key]?.type);

  return data;
}

function read(type: object, row: Values){
  for (const key in row)
    if (row[key] === null)
      row[key] = undefined;
    else if (typeof row[key] == "string" && daylong(type, key))
      row[key] = midnight(row[key]);

  return row;
}

const keyOf = (type: object, id: unknown) => typeof id == "object" ? sent(type, id as Values) : id;

function constraints(type: Class, where: Values = {}){
  const found: [string, string, unknown?][] = [];

  const { fields } = served(type).schema!;

  for (const key in where) {
    if (!Object.hasOwn(fields, key))
      throw failed({ code: "unknown", message: `${type.name}.${key} isn't available to clients - it is internal, or not a stored property.` });

    const kind = fields[key].type;

    for (const item of [where[key]].flat())
      if (item instanceof Where) {
        if (!item.skip)
          found.push([key, item.op!, plain(item.value, kind)]);
      }
      else if (item === null)
        found.push([key, "IS NULL"]);
      else if (item !== undefined)
        found.push([key, "=", plain(item, kind)]);
  }

  return found;
}

async function select(type: Class, where?: Values, limit?: number, offset?: number): Promise<Values[]> {
  if (limit === 0)
    return [];

  await schema(type);

  const rows: Values[] = await ask(type, {
    op: "select",
    where: constraints(type, where),
    limit: limit === Infinity ? undefined : limit,
    offset
  });

  return rows.map(row => read(type, row));
}

async function insert(type: Class, values: Values): Promise<Values | undefined> {
  await schema(type);

  const row: Values | undefined = await ask(type, { op: "insert", data: sent(type, values), returns: true });

  written++;

  return row && read(type, row);
}

function slot(type: Class, row: Values){
  return JSON.stringify(key(type).map(name => row[name]));
}

function at(type: Class, id: unknown){
  return key(type).length > 1 ? slot(type, read(type, { ...id as Values })) : JSON.stringify([id]);
}

async function keyed(type: Class, id: unknown, method: string){
  const { key } = await schema(type);
  const names = Object.keys(Object(id));
  const whole = key.length > 1 && names.length == key.length && key.every(name => names.includes(name));

  if (typeof id == "object" && !whole)
    refuse(type, method);
}

function identify(entity: Type & Values){
  const names = key(entity.constructor);

  return names.length > 1 ? Object.fromEntries(names.map(name => [name, raw(entity, name)])) : raw(entity, names[0]);
}

/** A property as its row has it - a relation's id, not loaded. */
function raw(entity: Values, name: string){
  const before = RAW;

  RAW = entity.is;

  try {
    return entity[name];
  }
  finally {
    RAW = before;
  }
}

function relation(to: string, at: string | undefined, id: unknown){
  return def((name, self: Type) => ({
    value: plain(id),
    get(_: unknown, read: () => unknown){
      const id = read();

      return RAW == self || id == null ? id : related(self, name, to, at, id);
    },
    set: value => plain(value)
  }));
}

function related(self: Type, name: string, to: string, at: string | undefined, id: unknown){
  const type = target(self.constructor, to, at);

  if (!type)
    throw new Error(`${self.constructor.name}.${name} is one ${to}, which its server doesn't share with this page - no rule of ${to} serves this caller, or it has a static server of its own. Read the id from columns.${name}.`);

  const found = present(type, id);

  if (found)
    return found;

  const failed = failure(self, name, id);

  if (failed)
    throw failed;

  const waiting = bring(self, name, type as Class, id);

  for (const other of BESIDE.get(self) || []) {
    const id = raw(other, name);

    if ((OPEN.get(type)?.ids.size || MOST) == MOST)
      break;

    if (id != null && !other.get(null) && !present(type, id) && !failure(other, name, id))
      bring(other, name, type as Class, id);
  }

  throw waiting;
}

/** What a list reads and writes through - requests to the server of the class `find` gives. */
function source(name: string, find: () => Class | Promise<Class>): Source {
  let type: Class;
  let known: Schema;

  const ready = async () => {
    type ||= await find();
    known = await schema(type);
  };

  const call = (method: "load" | "one" | "count" | "query") =>
    async (...args: any[]) => {
      await ready();
      return (type[method] as Function)(...args);
    };

  return {
    name,
    ready,
    load: call("load"),
    one: call("one"),
    count: call("count"),
    query: call("query"),
    async insert(values){
      await ready();

      const row = await insert(type, values as Values);

      return row && settle(type, row);
    },
    written: () => written,
    related: key => known.fields[key]?.type == "one",
    order(where){
      const given = orders(buildConstraints(where)).map(([key, op]): Order => [key, op]);

      return given.length ? given : known.order!;
    }
  };
}

function collection({ to, at, by, order = [] }: NonNullable<Schema["many"]>[string]){
  return def((name, self: Type) => {
    let list: unknown;

    const find = async () => {
      for (let waiting; waiting = arriving(to);)
        await waiting;

      return target(self.constructor, to, at) as Class;
    };

    return {
      enumerable: false,
      set: false,
      get(){
        if (!by)
          throw new Error(`${self.constructor.name}.${name} has a condition or an order its server keeps, so a page can't read it - use ${to}.where() with your own.`);

        return list ||= held(source(to, find), {
          [by]: self.id,
          ...Object.fromEntries(order.map(([key, op]) => [key, new Where(op)]))
        }, undefined, true);
      }
    };
  });
}

/** The wait for a class named `name` the page imports, its schema still to come. */
function arriving(name: string){
  for (const type of NAMED.get(name)?.values() || []) {
    const { asked, schema } = served(type);

    if (asked && !schema)
      return asked.catch(() => {});
  }
}

/** The class of a relation to `to` - the page's own stand-in, else one asking through the class that leads to it. */
function target(from: object, to: string, at?: string){
  const { root, type, schema } = served(from);

  if (!at || at == schema!.at)
    return at && type;

  const waiting = arriving(to);

  if (waiting)
    throw waiting;

  if (!PLACED.has(at) && !REACHED.has(at) && [schema!.related[to], ...Object.values(schema!.many || {})].some(next => next?.at == at))
    REACHED.set(at, reach(root || served(from), to));

  return PLACED.get(at) || REACHED.get(at);
}

function reach(root: Served, to: string){
  const type = { [to]: class extends Type {} }[to];

  SERVED.set(type, { root, type, send: body => root.send({ ...body as object, of: to }) });

  return type;
}

function present(type: object, id: unknown){
  const held = loaded(type).get(JSON.stringify([id]));

  return held && !held.get(null) ? held : undefined;
}

function failure(self: Type, name: string, id: unknown){
  return FAILED.get(self)?.get(name + JSON.stringify([id]));
}

/** Load the entity `self`'s relation `name` leads to, keeping why it failed for its next read. */
function bring(self: Type, name: string, type: Class, id: unknown){
  const at = JSON.stringify([id]);

  return request(type, id, at).catch(cause => {
    const failed = FAILED.get(self) || FAILED.set(self, new Map()).get(self)!;

    failed.set(name + at, new Error(`Failed to load ${self.constructor.name}.${name}: ${cause.message}`, { cause }));
  });
}

/** Note `entity` came with every other of its class settled in this turn - a relation read on one loads for all. */
function together(type: object, entity: Type){
  let group = ARRIVED.get(type);

  if (!group) {
    ARRIVED.set(type, group = []);
    queueMicrotask(() => ARRIVED.delete(type));
  }

  group.push(entity);
  BESIDE.set(entity, group);
}

/** Load the entity of `id` - in one request with every other asked for before it is sent. */
function request(type: Class, id: unknown, at: string){
  const asked = ASKED.get(type) || ASKED.set(type, new Map()).get(type)!;
  const waiting = asked.get(at);

  if (waiting)
    return waiting;

  let batch = OPEN.get(type);

  if (!batch || batch.ids.size == MOST) {
    const ids = new Set<unknown>();

    OPEN.set(type, batch = { ids, sent: fetched(type, ids) });
  }

  batch.ids.add(id);

  const loading = batch.sent.then(() => {
    if (!loaded(type).has(at))
      throw new Error(`no ${type.name} with id ${id}, or not one its read rule allows.`);
  }).finally(() => asked.delete(at));

  asked.set(at, loading);

  return loading;
}

async function fetched(type: Class, ids: Set<unknown>){
  try {
    await schema(type);
  }
  finally {
    if (OPEN.get(type)?.ids == ids)
      OPEN.delete(type);
  }

  await reads(async () => {
    const asked = ++clock;
    const rows: Values[] = await ask(type, { op: "select", where: [[key(type)[0], "IN", [...ids]]] });

    for (const row of rows)
      if (!dropped(type, read(type, row), asked))
        settle(type, row, asked);
  });
}

/**
 * Settle a row into `entity` - `asked` is when its request was sent, `values` what that saved.
 *
 * Answers may arrive in any order. A property saved is its latest save's, until a row asked for after that settled;
 * any other is the latest asked-for row's.
 */
function apply<T extends Values>(entity: T, row: Values, asked: number, values: Values = {}){
  const settled = SETTLED.get(entity) || { row: 0, saved: new Map() };
  const { row: latest, saved } = settled;

  SETTLED.set(entity, settled);

  for (const name in row) {
    const last = saved.get(name);
    const own = values[name] !== undefined;
    const newest = own ? last?.sent : Math.max(latest, last?.done || 0);

    if (newest && asked < newest)
      continue;

    if (own)
      saved.set(name, { sent: asked, done: ++clock });
    else
      settled.row = asked;

    if (JSON.stringify(raw(entity, name)) !== JSON.stringify(row[name]))
      (entity as Values)[name] = row[name];
  }

  return entity;
}

function settle(type: Class, row: Values, asked = ++clock){
  const entities = loaded(type);
  const at = slot(type, row);
  const held = entities.get(at);

  if (held && !held.get(null)) {
    FAILED.delete(held);
    together(type, held);

    return apply(held, row, asked);
  }

  const entity: Type = (Model.new as Function).call(type, row);

  entities.set(at, entity);
  SETTLED.set(entity, { row: asked, saved: new Map() });
  together(type, entity);

  return entity;
}

/** What a class shares with every other standing in for the same table. */
const table = (type: object) => served(type).schema!.at || type;

/** Run a read which makes entities. With none left open, no answer can bring back a deleted row. */
async function reads<T>(run: () => Promise<T>){
  reading++;

  try {
    return await run();
  }
  finally {
    if (!--reading)
      DROPPED.clear();
  }
}

/** Whether a row was deleted since it was asked for. */
function dropped(type: Class, row: Values, asked: number){
  return asked < (DROPPED.get(table(type))?.get(slot(type, row)) || 0);
}

function drop(type: Class, at: string){
  const { schema } = served(type);

  if (reading) {
    const gone = DROPPED.get(table(type)) || new Map<string, number>();

    DROPPED.set(table(type), gone.set(at, ++clock));
  }

  written++;

  for (const [other, entities] of [...LOADED])
    if (other == type || schema!.at && served(other).schema?.at == schema!.at) {
      const entity = entities.get(at);

      entities.delete(at);
      entity?.set(null);
    }
}

async function update(type: Class, id: unknown, values: Values){
  await schema(type);

  const data = sent(type, values);
  const at = ++clock;
  const row = await ask(type, { op: "update", id: keyOf(type, id), data });

  written++;

  return [read(type, row || data), at] as const;
}

/** Throw for an entity already deleted, naming it as a server does - a composite key by its parts as JSON. */
function exists(type: Class, entity: Type){
  const id = identify(entity);

  if (entity.get(null))
    throw new Error(`${type.name} ${typeof id == "object" ? slot(type, id) : id} was deleted.`);
}

async function write(type: Class, entity: Type, values: Values){
  const { fields } = await schema(type);

  exists(type, entity);

  const events = new Set<unknown>();
  const stop = (entity as Model).set(event => void events.add(event));

  try {
    const [patch, at] = await update(type, identify(entity), values);

    if (entity.get(null))
      return [];

    await (Model.prototype.set as Function).call(apply(entity, patch, at, values));

    return Object.keys(patch).filter(key => (
      events.has(key) && (values[key] !== undefined || fields[key].update)
    ));
  }
  finally {
    stop();
  }
}

/**
 * Base of the class standing in, in a client build, for an entity class a server module exports.
 *
 * `@expressive/rpc` calls `client` for each; its statics send to the function that class's `server` returns.
 * The class asks its server for its schema - key and properties - once, before its first request.
 * Rows load as entities - one per primary key per class, their values managed properties.
 */
class Type extends Model {
  declare id: string | number;

  constructor(row?: Values){
    super(row);
    Object.assign(this, row);

    const { fields = {}, many } = find(this.constructor)?.schema || {};

    for (const name in fields)
      if (fields[name].type == "one")
        (this as Values)[name] = relation(fields[name].to!, fields[name].at, (this as Values)[name]);

    for (const name in many)
      (this as Values)[name] = collection(many[name]);
  }

  /** This entity's row as the page has it - frozen, by property, a relation as its id. */
  get columns(): Values {
    const known = served(this.constructor).schema;

    if (!known)
      throw schema(this.constructor);

    return Object.freeze(Object.fromEntries(Object.keys(known.fields).map(name => [name, raw(this, name)])));
  }

  set columns(_: unknown){
    throw new Error(`${this}.columns is read-only.`);
  }

  /** What a server function gets for this entity - its `columns`, a calendar day as `YYYY-MM-DD`. */
  toJSON(): object {
    return sent(this.constructor, this.columns);
  }

  protected static client(this: typeof Type, { address, name }: Link, send: Send): typeof Type {
    const type = { [name]: class extends (this as new (row?: Values) => Type) {} }[name];

    SERVED.set(type, { send, type });
    NAMED.set(name, (NAMED.get(name) || new Map()).set(address, type));
    schema(type).catch(cause => refused(name, cause));

    return type as typeof Type;
  }

  /** The entity for a row a call returned - what was sent if it lacks a key. Throws a promise of the schema until it arrives. */
  protected static fromServer(this: Class, sent: any){
    const { schema: known } = served(this);

    if (!known)
      throw schema(this);

    if (!known.key.every(name => sent?.[name] != null))
      return sent;

    const row = Object.entries(sent).filter(([name]) => Object.hasOwn(known.fields, name) || name != "is" && !(name in this.prototype));

    return settle(this, read(this, Object.fromEntries(row)));
  }

  /**
   * The properties a `Query` builds on, from the class's schema.
   *
   * Until the schema arrives, reading it throws a promise of it - `Query` waits and builds again.
   */
  static get fields(){
    return equipped(this).fields;
  }

  /** The name a `Query` prints for the class. */
  static get table(){
    return this.name;
  }

  /**
   * What sends a `Query` to the class's server.
   *
   * Until the schema arrives, reading it throws a promise of it.
   */
  static get connection(){
    return equipped(this).connection;
  }

  static get(this: Class, id?: unknown): any {
    if (id !== undefined && id !== false)
      refuse(this, "get(id)");

    return (super.get as Function)(id);
  }

  static new(..._args: any[]): any {
    refuse(this, "new()");
  }

  static where(this: Class, where: unknown, limit?: number): any {
    return held(source(this.name, () => this), given(this, where), limit);
  }

  static async count(this: Class, where?: Values): Promise<number> {
    await schema(this);

    return ask(this, { op: "count", where: constraints(this, where) });
  }

  static async query(this: Class, where?: Values, limit?: number, from?: unknown){
    if (typeof where == "function")
      refuse(this, "query(callback)");

    if (from)
      refuse(this, "query(where, limit, from)");

    return (await select(this, where, limit)).map(row => Object.freeze(row));
  }

  static async load(this: Class, where?: Values, limit?: number, offset?: number){
    return reads(async () => {
      let asked: number;
      let rows: Values[];

      do {
        asked = ++clock;
        rows = await select(this, where, limit, offset);
      }
      while (rows.some(row => dropped(this, row, asked)));

      return rows.map(row => settle(this, row, asked));
    });
  }

  static async one(this: Class, where?: Values | false, expect?: boolean): Promise<any>{
    await schema(this);
    constraints(this, where || undefined);
    whole(this.name, where || undefined);

    const [entity] = await this.load(where || undefined, 1);

    if (!entity && where !== false && expect !== false)
      throw new Error(`No ${this.name} found with: \n${JSON.stringify(where, null, 2)}\n`);

    return entity;
  }

  static async insert(this: Class, values: Values, options?: unknown){
    if (options)
      refuse(this, "insert(values, options)");

    return Object.freeze(await insert(this, values));
  }

  static async update(this: Class, id: unknown, values: Values){
    await keyed(this, id, "update(filter, values)");

    const [patch, asked] = await update(this, id, values);
    const entity = loaded(this).get(at(this, id));

    if (entity)
      apply(entity, patch, asked, values);
  }

  static async delete(this: Class, id: unknown){
    await keyed(this, id, "delete(filter)");
    await ask(this, { op: "remove", id: keyOf(this, id) });
    drop(this, at(this, id));
  }

  set(arg1?: unknown, arg2?: unknown): any {
    if (!arg1 || typeof arg1 != "object")
      return (super.set as Function)(arg1, arg2);

    const self = this.is;
    const type = self.constructor as Class;

    return write(type, self, arg1);
  }

  async delete(){
    const self = this.is;
    const type = self.constructor as Class;

    await schema(type);
    exists(type, self);
    await ask(type, { op: "remove", id: keyOf(type, identify(self)) });
    drop(type, slot(type, self.columns));
  }
}

export { Type };
