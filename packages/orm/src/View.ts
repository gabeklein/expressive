import { ALIAS, INLINE, SELECT } from './Connection';
import { Field } from './Field';
import { field, FIELDS } from './fields';
import { Builder, readonly, RESOLVE, viewed, VIEWS, whole } from './query/Builder';
import { Computed } from './query/Computed';
import { clause, type Query } from './query/Query';
import { Cond, Parameter, QueryTemplate, Value } from './query/Value';
import { type Stored, Type } from './Type';

type Leaf<V, N> =
  [NonNullable<V>] extends [Type] ? Joined<NonNullable<V>, undefined extends V ? true : N> :
  N extends true ? V | undefined : V;

/** What `join` returns - a class's columns to assign to a View's fields, a relation as its own columns. */
type Joined<T, N = false> = {
  readonly [K in Exclude<keyof T, Exclude<keyof Type, "id">> as Stored<T[K]> extends true ? K : never]: Leaf<T[K], N>
};

type On<T> = (self: Query.From<T>, where: Query.Where) => void;

interface Source {
  type: Type.Class;
  on?: On<any>;
}

interface Definition {
  joins: Source[];
  name: string;
  /** Stands in for a table's name, which entities are kept by. */
  ref?: string;
}

interface Ref {
  join: number;
  path: string[];
  field: Field;
  nullable: boolean;
}

interface Recording {
  builder: Builder;
  columns: any[];
  /** What a join threw, for after the constructor - thrown in it, Model reports the instance as never activated. */
  failed?: { error: unknown };
  /** What the joins' conditions compare to, in order - replaced before each run. */
  values: unknown[];
  /** Class whose join can repeat a row. */
  repeats?: string;
}

const DEFINED = new WeakMap<Function, Definition>();
const REFS = new WeakMap<Field, Ref>();
const JOINED = new WeakSet<object>();
/** Builders run once, as they are built - a View there needn't read its conditions again. */
const ONCE = new WeakSet<Builder>();

/** Copied where a join is spread, which gives none of its columns. */
const SPREAD = Symbol("spread");

let current: Definition | undefined;
let recording: Recording | undefined;
let tokens = new Map<unknown, Ref>();
let count = 0;

function begin(subject: Type){
  const type = subject.constructor;
  const definition: Definition = { joins: [], name: type.name };

  current = definition;
  tokens = new Map();

  if (!FIELDS.has(type))
    DEFINED.set(type, definition);

  return field<number>((_, type) => {
    const [first] = definition.joins;

    if (!first)
      return Object.assign(new Field("id"), { primary: true, increment: true });

    const field = first.type.fields.get("id")!;

    if (field.parts)
      throw new Error(`${type.name} needs an id of its own - ${first.type.name} has a composite key.`);

    return derive("id", type, { join: 0, path: ["id"], field, nullable: false });
  });
}

function apart<T>(run: () => T): T {
  const held = [current, recording, tokens] as const;

  recording = undefined;

  try {
    return run();
  }
  finally {
    [current, recording, tokens] = held;
  }
}

function derive(key: string, type: Type.Class, ref: Ref): Field {
  const { field } = ref;

  if (!(INLINE in type))
    throw new Error(`${type.name}.${key} is a join's column - only a View takes one.`);

  if (key == "id")
    keyed(ref);

  const column: Field = Object.create(field);
  const own: Partial<Field> = {
    key,
    column: key,
    nullable: field.nullable || ref.nullable,
    primary: key == "id",
    unique: false,
    write: false
  };

  if (key != "id")
    own.increment = false;

  for (const name in own)
    Object.defineProperty(column, name, { value: own[name as keyof Field], writable: true, enumerable: true, configurable: true });

  REFS.set(column, ref);

  return column;
}

/** A key is sent to clients and names its entity, so it can't be a column kept from them, or an empty one. */
function keyed({ field, nullable }: Ref){
  const { read, primary, parent, key } = field;

  if (!read && !primary && !parent!.fields.get("id")!.parts?.includes(field))
    throw new Error(`${parent!.name}.${key} is kept from clients, and an id is sent to them.`);

  if (nullable || field.nullable)
    throw new Error(`${parent!.name}.${key} can be empty here, and an id can't.`);
}

/** A field which throws as its class is read - thrown sooner, Model reports the instance as never activated. */
function refuse(error: unknown){
  return field(() => {
    throw error;
  });
}

function pick(type: Type.Class, join: number, path: string[], nullable: boolean): any {
  const within = current;
  const columns = new Proxy({ [SPREAD]: true }, {
    get(_, key){
      if (typeof key != "string")
        return;

      if (!within || within !== current)
        throw new Error(`A View's join is only read by its own fields - ${type.name}.${key} was read later.`);

      let found: Field | undefined;

      try {
        found = apart(() => type.fields).get(key);
      }
      catch (error) {
        return refuse(error);
      }

      if (!found)
        return refuse(new Error(`${type.name} has no column ${key}.`));

      const at = [...path, key];

      if ("entity" in found)
        return pick(found.entity as Type.Class, join, at, nullable || found.nullable);

      if (found.absent)
        return refuse(new Error(`${type.name}.${key} is a composite key - assign its parts, and key by them.`));

      const ref: Ref = { join, path: at, field: found, nullable };
      const token = field((key, type) => derive(key, type, ref));

      tokens.set(token, ref);

      return token;
    }
  });

  JOINED.add(columns);

  return columns;
}

function at(columns: any[], { join, path }: Ref): Field {
  return path.reduce((from, key) => from[key], columns[join]);
}

function attach(definition: Definition, { type, on }: Source, record: Recording){
  const { builder, columns } = record;
  const index = columns.length;
  const before = new Set(builder.filters.children);
  const { limit, order, updates, deletes } = builder;
  const sizes = () => [order, updates, deletes].map(x => x.size).join();
  const had = sizes();
  const self: any = apart(() => builder.use(type));
  const table = whole(builder, self)!;
  const { fields } = table;
  const joins = () => [...builder.tables.values()].flatMap(table => table.joins);
  const held = new Set(joins());
  const reached = new Set<unknown>();

  const only = () => new Error(`${definition.name} - a join takes conditions only.`);

  columns.push(self);

  if (on) {
    const refs = tokens;
    const where = clause(builder) as (...args: unknown[]) => unknown;

    const read = (value: unknown): unknown => {
      if (JOINED.has(value as object))
        throw new Error(`${definition.name} compares to a whole join - name its id.`);

      if (value instanceof Computed)
        return Object.assign(Object.create(Computed.prototype), value, {
          left: inner(value.left),
          right: inner(value.right)
        });

      const ref = refs.get(value);

      if (!ref)
        return value == null || value instanceof Field || value instanceof Value || whole(builder, value)
          ? value
          : given(record, value);

      const column = at(columns, ref);

      reached.add(column);

      return column;
    };

    const inner = (value: unknown) => (
      value instanceof Computed || refs.has(value) || JOINED.has(value as object) ? read(value) : value
    );

    RESOLVE.set(builder, read);

    try {
      const result: unknown = on(self, ((...args: unknown[]) => {
        if (typeof args[0] == "function" || Symbol.iterator in Object(args[0]))
          throw only();

        return where(...args);
      }) as Query.Where);

      if (result === null)
        throw only();
    }
    finally {
      RESOLVE.delete(builder);
    }

    if (builder.limit !== limit || sizes() != had)
      throw only();
  }

  const added = [...builder.filters.children].filter(item => !before.has(item));
  const links = [...joins().filter(cond => !held.has(cond)), ...added].filter((item): item is Cond => (
    item instanceof Cond && reached.has(item.right)
  ));

  if (index && !links.length)
    throw new Error(`${definition.name} joins ${type.name} without a condition to a table before it.`);

  const own = new Set(fields.values());
  const known = (value: unknown): boolean => (
    value instanceof Computed ? known(value.left) && known(value.right) :
    value instanceof Field ? reached.has(value) : !(value instanceof QueryTemplate)
  );
  const matched = [...links, ...added].flatMap(item => {
    if ("children" in item || item.op != "=" || !own.has(item.left))
      return [];

    return item.right === null || !known(item.right) ? [] : item.left;
  });

  const { parts } = type.fields.get("id")!;

  return !index
    || matched.some(field => field.primary || field.unique)
    || !!parts && parts.every(part => matched.some(field => field.key == part.key));
}

/** A value a join compares to, bound - as `record` has it at each run. */
function given(record: Recording, value: unknown){
  const { builder } = record;
  const index = record.values.push(value) - 1;
  const param: Parameter = Object.assign(new Parameter(), {
    toParam: () => param.digest(record.values[index]),
    toString: () => `?${index}`
  });

  builder.params.push(param);

  return param;
}

/** Add a View's joins to `builder`, by constructing it. */
function replay(type: Function, builder: Builder){
  const record: Recording = { builder, columns: [], values: [] };

  apart(() => {
    recording = record;
    new (type as new () => View)().set(null);
  });

  if (record.failed)
    throw record.failed.error;

  return record;
}

/** Have each run read what the joins compare to again. It throws when more than values changed. */
function follow(type: Function, record: Recording){
  const read = () => {
    const builder = new Builder();

    ONCE.add(builder);

    const { values } = replay(type, builder);

    return { values, form: String(builder) };
  };

  const { form } = read();
  const { builder } = record;
  const { accept } = builder;

  builder.accept = args => {
    const next = read();

    if (next.form != form)
      throw new Error(`${type.name} joins by other conditions than when this query was built - build it again.`);

    record.values = next.values;

    return accept.call(builder, args);
  };
}

/**
 * A class's columns, for a View's fields to assign.
 *
 * Only a View's field initializer calls it. Hold it in a `#` field, so it isn't part of the row - any other throws.
 * `on` adds conditions, as `Type.query`'s callback does; each join after the first needs one naming a join before it.
 * It runs several times for each query, and again before each run for the values it compares to, so keep it free of side effects.
 * A run throws when more than values changed - a condition, a list's length, a constant in math, or a value becoming or leaving `null`.
 * What it throws reaches a page only as "Request failed." - refuse a caller in `read`.
 * The class's own `read` rule does not apply - the View's does.
 */
function join<T extends Type>(type: Type.Class<T>, on?: On<T>): Joined<T>;
function join(type: Type.Class, on?: On<any>): any {
  if (!current)
    throw new Error("join() is for a field of a View.");

  const source = { type, on };
  const index = current.joins.push(source) - 1;
  const definition = current;

  if (recording && !recording.failed)
    try {
      if (!attach(definition, source, recording))
        recording.repeats ||= type.name;
    }
    catch (error) {
      recording.failed = { error };
    }

  return pick(type, index, [], false);
}

async function refused(this: Function): Promise<never> {
  throw readonly(this);
}

const CHECKED = new WeakSet<Map<string, Field>>();

function defined(type: Function){
  const { fields } = type as typeof View;
  const definition = DEFINED.get(type)!;

  if (!definition.joins.length)
    throw new Error(`${type.name} joins no class.`);

  return { source: definition.joins[0].type as typeof Type, fields, definition };
}

/**
 * Base of a class reading columns of others - some of one table's, or a join's.
 *
 * Its columns are the fields assigned from a `join`; it declares none of its own, has no table, and is left out of a connection.
 * Rules, methods and hooks of the classes it joins are not inherited. Served to clients, its own `read` decides the rows - a joined class's does not.
 * An entity's id is the first joined class's. Where a join can repeat that row, declare `id` - from the repeating join, or as a `key`.
 * It is read-only: write to a class it joins. A loaded entity keeps what it read, whatever is written since.
 *
 * @example
 * class User extends Type {
 *   name = str();
 *   hash = str();
 * }
 *
 * class PublicUser extends View {
 *   #user = join(User);
 *   name = this.#user.name;
 * }
 */
abstract class View extends Type {
  id = begin(this) as Type["id"];

  /** A View is read-only - declaring this throws. */
  protected declare static write?: never;

  /** Not for a View, which is read-only - it rejects. */
  static new = refused as never;
  /** Not for a View, which is read-only - it rejects. */
  static insert = refused as never;
  /** Not for a View, which is read-only - it rejects. */
  static update = refused as never;
  /** Not for a View, which is read-only - it rejects. */
  static delete = refused as never;

  protected static prepare = refused as never;

  static get fields(): Map<string, Field> {
    const fields = apart(() => {
      try {
        return super.fields;
      }
      catch (error) {
        FIELDS.delete(this);
        throw error;
      }
    });

    if (this.write)
      throw new Error(`${this.name} declares write, but a View is read-only.`);

    if (!CHECKED.has(fields)) {
      const { joins: [first] } = DEFINED.get(this)!;

      for (const field of fields.values())
        if (first && !REFS.has(field) && !Object.hasOwn(field, "parts"))
          throw new Error(`${this.name}.${field.key} isn't from a join - a View declares no columns of its own.`);

      CHECKED.add(fields);

      try {
        if (first)
          fields.get("id")!.parts?.forEach(part => keyed(REFS.get(part)!));
      }
      catch (error) {
        CHECKED.delete(fields);
        throw error;
      }
    }

    return fields;
  }

  static get connection(): Type.Connection {
    return defined(this).source.connection;
  }

  static set connection(_: Type.Connection){
    throw new Error(`${this.name} is a View - it uses the connection of the class it joins.`);
  }

  static get table(): string {
    const { definition } = defined(this);

    if (ALIAS.of(this))
      return (Object.getPrototypeOf(this) as typeof View).table;

    return definition.ref ||= `${this.name}~${++count}`;
  }

  static set table(_: string){
    throw new Error(`${this.name} is a View - it has no table.`);
  }

  static [INLINE](builder: Builder): {} {
    const { fields } = defined(this);
    const before = new Set(builder.tables.keys());
    const record = replay(this, builder);

    const own = fields.get("id")!;
    const ref = REFS.get(own);

    if (record.repeats && ref?.join === 0 && ref.path.join() == "id")
      throw new Error(`${this.name} can repeat a row for each ${record.repeats} - give it an id of its own, from that join or a key().`);

    const columns = new Map<string, Field>();
    const proxy = {};

    for (const [key, field] of fields) {
      const ref = REFS.get(field);
      const column: Field = Object.create(ref ? at(record.columns, ref) : field);

      for (const name of ["key", "nullable", "primary", "unique"] as const)
        Object.defineProperty(column, name, { value: field[name], writable: true, enumerable: true, configurable: true });

      columns.set(key, column);
      Object.defineProperty(proxy, key, { enumerable: true, value: column });
    }

    if (!ONCE.has(builder))
      follow(this, record);

    VIEWS.set(builder, new Map(VIEWS.get(builder)).set(proxy, {
      type: this,
      fields: columns,
      tables: [...builder.tables].flatMap(([key, table]) => before.has(key) ? [] : table),
      toString: () => this.name
    }));

    return Object.freeze(proxy);
  }

  static async [SELECT](constraints: Type.Constraint[], limit?: number, offset?: number){
    const builder = new Builder();

    ONCE.add(builder);

    const { fields } = viewed(builder, builder.use(this))!;
    const selected: Record<string, Field> = {};

    const bind = (field: Field, value: unknown, op: string) => {
      const bound = op.includes("LIKE") ? value : builder.encode(field, value);
      const param = Object.assign(new Parameter(), { toParam: () => bound });

      builder.params.push(param);

      return param;
    };

    for (const [key, op, value = null] of constraints) {
      const field = fields.get(key)!;
      const not = op == "!=" || op == "<>" || op == "IS NOT NULL";

      if (op == "asc" || op == "desc")
        builder.order.has(field) || builder.order.set(field, op);
      else if (value !== null || field.nullable)
        builder.where(field, not ? "<>" : op == "IS NULL" ? "=" : op, value === null ? null :
          Array.isArray(value) ? value.map(item => bind(field, item, op)) : bind(field, value, op));
      else if (!not)
        builder.where(field, "IN", []);
    }

    for (const [key, field] of fields)
      if (!field.absent)
        selected[key] = field;

    builder.limit = limit;
    builder.offset = offset;
    builder.commit(selected);

    const connection = builder.connection!;

    if (!connection.prepare)
      throw new Error(`${this.name} needs a connection with prepare().`);

    const rows = await connection.prepare(builder).all(builder.accept([]));

    return rows.map(row => {
      const out: Record<string, unknown> = {};

      for (const key in selected)
        out[key] = connection._decode(selected[key], row[key]);

      return out;
    });
  }

  /** Not for a View, which is read-only - it rejects. */
  async delete(): Promise<never> {
    throw readonly(this.constructor);
  }
}

/** Whether a field holds more than one column - a join, a relation, or an object or array of what one gives. */
function nests(value: unknown, seen = new Set<unknown>()): boolean {
  if (JOINED.has(value as object))
    return true;

  const held = Object(value);

  if (seen.has(value) || !Array.isArray(held) && ![Object.prototype, null].includes(Object.getPrototypeOf(held)))
    return false;

  seen.add(value);

  return SPREAD in held || Object.values(held).some(item => tokens.has(item) || nests(item, seen));
}

View.on({
  setup(self){
    current = undefined;

    for (const key of Object.keys(self))
      if (nests(Object.getOwnPropertyDescriptor(self, key)!.value))
        throw new Error(`${self.constructor.name}.${key} holds more than one column - keep a join in a # field, and take its columns one by one.`);
  }
});

export { join, View };
