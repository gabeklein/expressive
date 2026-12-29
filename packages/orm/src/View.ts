import { FIXED, INLINE, SELECT, VIEW } from './Connection';
import { Field, omits } from './Field';
import { field, FIELDS } from './fields';
import { Builder } from './query/Builder';
import { clause, type Query } from './query/Query';
import { Cond } from './query/Value';
import { type Conflict, type Insert, type Stored, Type } from './Type';

type Leaf<T, V, N> =
  [NonNullable<V>] extends [Type] ? Joined<NonNullable<V>, undefined extends V ? true : N> :
  N extends true ? V | undefined : V;

/** What `join` returns - a class's columns to assign to a View's fields, a relation as its own columns. */
type Joined<T, N = false> = {
  readonly [K in Exclude<keyof T, Exclude<keyof Type, "id">> as Stored<T[K]> extends true ? K : never]: Leaf<T, T[K], N>
};

type On<T> = (self: Query.From<T>, where: Query.Where) => void;

interface Source {
  type: Type.Class;
  on?: On<any>;
  optional: boolean;
}

interface Definition {
  joins: Source[];
  /** A column comes through a relation. */
  deep: boolean;
  /** Its id is the first class's. */
  keyed: boolean;
  name: string;
}

interface Ref {
  within: Definition;
  join: number;
  path: string[];
  field: Field;
  nullable: boolean;
}

interface Recording {
  builder: Builder;
  columns: any[];
}

const DEFINED = new WeakMap<Function, Definition>();
const REFS = new WeakMap<Field, Ref>();
/** What a field may be given of a class's columns - true for the join itself, false for a relation. */
const JOINED = new WeakMap<object, boolean>();

/** Copied where a join is spread, which gives none of its columns. */
const SPREAD = Symbol("spread");

let current: Definition | undefined;
let recording: Recording | undefined;
let tokens = new Map<unknown, Ref>();
let count = 0;

function begin(subject: Type){
  const type = subject.constructor;
  const definition: Definition = { joins: [], deep: false, keyed: true, name: type.name };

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

    return derive("id", type, { within: definition, join: 0, path: ["id"], field, nullable: false });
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
  const { within, field } = ref;

  if (!(INLINE in type))
    throw new Error(`${type.name}.${key} is a join's column - only a View takes one.`);

  if (key == "id") {
    shown(ref);

    if (ref.join || field.key != "id")
      within.keyed = false;
  }

  const alone = writable(within);
  const column: Field = Object.create(field);
  const own: Partial<Field> = { key, column: alone ? field.column : key, nullable: field.nullable || ref.nullable };

  if (key == "id")
    own.primary = true;
  else
    own.primary = own.increment = false;

  if (!alone)
    own.write = own.unique = false;

  for (const name in own)
    Object.defineProperty(column, name, { value: own[name as keyof Field], writable: true, enumerable: true, configurable: true });

  REFS.set(column, ref);

  return column;
}

/** Whether it is one class's own rows - all it takes to be left joined. */
function plain({ joins, deep, keyed }: Definition){
  return joins.length == 1 && !joins[0].on && !deep && keyed;
}

/** Whether a write goes to one class as it is. Its subset would be a condition the write skips. */
function writable(definition: Definition){
  const [first] = definition.joins;

  return plain(definition) && !first.type.subset && !(first.type as any)[FIXED];
}

/** A key is always sent to clients, so it can't be a column kept from them. */
function shown({ field }: Ref){
  if (!field.read && !field.primary && !field.parent!.fields.get("id")!.parts?.includes(field))
    throw new Error(`${field.parent!.name}.${field.key} is kept from clients, and an id is sent to them.`);
}

/** A field which throws as its class is read - thrown sooner, Model reports the instance as never activated. */
function refuse(message: string){
  return field(() => {
    throw new Error(message);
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

      const found = apart(() => type.fields).get(key);

      if (!found)
        return refuse(`${type.name} has no column ${key}.`);

      const at = [...path, key];

      if (path.length)
        within.deep = true;

      if ("entity" in found)
        return pick(found.entity as Type.Class, join, at, nullable || found.nullable);

      if (found.absent)
        return refuse(`${type.name}.${key} is a composite key - assign its parts, and key by them.`);

      const ref: Ref = { within, join, path: at, field: found, nullable };
      const token = field((key, type) => derive(key, type, ref));

      tokens.set(token, ref);

      return token;
    }
  });

  JOINED.set(columns, !path.length);

  return columns;
}

function at(columns: any[], { join, path }: Ref): Field {
  return path.reduce((from, key) => from[key], columns[join]);
}

function attach(definition: Definition, { type, on, optional }: Source, { builder, columns }: Recording){
  const index = columns.length;
  const before = new Set(builder.filters.children);
  const { limit, order, updates, deletes } = builder;
  const sizes = () => [order, updates, deletes].map(x => x.size).join();
  const had = sizes();
  const self: any = apart(() => builder.use(type, optional));
  const { fields } = (builder.tables.get(self) || builder._views.get(self))!;
  const tables = builder._views.get(self)?.tables || [builder.tables.get(self)!];
  const joins = () => [...builder.tables.values()].flatMap(table => table.joins);
  const held = new Set(joins());
  const reached = new Set<unknown>();
  const [first] = tables;

  const only = () => new Error(`${definition.name} - a join takes conditions only.`);

  const direct = (value: unknown) => {
    if (optional && value instanceof Field && !("entity" in value) && !tables.includes(value.table!))
      throw new Error(`${definition.name} can't put a condition on a relation of an optional join.`);

    return value;
  };

  columns.push(self);

  if (on) {
    const refs = tokens;
    const { _resolve } = builder;
    const where = clause(builder) as (...args: unknown[]) => unknown;

    builder._resolve = value => {
      const ref = refs.get(value);

      if (!ref)
        return direct(value);

      const column = at(columns, ref);

      reached.add(column);

      return column;
    };

    builder._left = optional ? first : undefined;

    try {
      on(self, ((...args: unknown[]) => {
        if (typeof args[0] == "function" || Symbol.iterator in Object(args[0]))
          throw only();

        direct(args[0]);

        return where(...args);
      }) as Query.Where);
    }
    finally {
      builder._resolve = _resolve;
    }

    if (builder.limit !== limit || sizes() != had)
      throw only();
  }

  for (const [key, value] of Object.entries(type.subset || {}))
    builder.where(fields.get(key)!, "=", value);

  const added = [...builder.filters.children].filter(item => !before.has(item));
  const links = [...joins().filter(cond => !held.has(cond)), ...added].filter((item): item is Cond => (
    item instanceof Cond && reached.has(item.right)
  ));

  if (index && !links.length)
    throw new Error(`${definition.name} joins ${type.name} without a condition to a table before it.`);

  if (optional)
    for (const item of added) {
      if ("children" in item)
        throw new Error(`${definition.name} can't group conditions in an optional join.`);

      builder.filters.delete(item);
      first.joins.push(item);
    }

  const own = new Set(fields.values());
  const matched = [...links, ...added].flatMap(item => (
    "children" in item || item.op != "=" || item.right === null || own.has(item.right as Field) || !own.has(item.left) ? [] : item.left
  ));

  const { parts } = type.fields.get("id")!;

  return !index
    || matched.some(field => field.primary || field.unique)
    || !!parts && parts.every(part => matched.some(field => field.key == part.key));
}

/**
 * A class's columns, for a View's fields to assign.
 *
 * Only a View's field initializer calls it. Mark the field `private`, so it isn't taken for part of the row.
 * `on` adds conditions, as `Type.query`'s callback does; each join after the first needs one naming a join before it.
 * The class's own `read` rule does not apply - the View's does.
 */
function join<T extends Type>(type: Type.Class<T>, on?: On<T>): Joined<T>;
/** A left join - its columns are `undefined` where nothing matches `on`, which takes no grouped conditions. */
function join<T extends Type>(type: Type.Class<T>, on: On<T>, optional: true): Joined<T, true>;
function join(type: Type.Class, on?: On<any>, optional = false): any {
  if (!current)
    throw new Error("join() is for a field of a View.");

  const source = { type, on, optional };
  const index = current.joins.push(source) - 1;
  const definition = current;

  if (!index && optional)
    throw new Error(`${definition.name}'s first join can't be optional.`);

  if (recording) {
    const single = attach(definition, source, recording);

    if (!single)
      (recording as { repeats?: string }).repeats ||= type.name;
  }

  return pick(type, index, [], optional);
}

const CHECKED = new WeakSet<Map<string, Field>>();

function defined(type: Function, write?: boolean){
  const { fields } = type as typeof View;
  const definition = DEFINED.get(type)!;

  if (!definition.joins.length)
    throw new Error(`${type.name} joins no class.`);

  if (write && !writable(definition))
    throw new Error(`${type.name} is read-only - write to a class it joins.`);

  return { source: definition.joins[0].type as typeof Type, fields, definition };
}

function translate(type: Function, values: object, filters?: boolean): any {
  const { fields } = defined(type, true);
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(values)) {
    const ref = fields.has(key) && REFS.get(fields.get(key)!);

    if (ref)
      out[ref.path[0]] = value;
    else if (fields.get(key)?.parts)
      out.id = value;
    else if (filters)
      throw new Error(`${type.name} has no column ${key}.`);
  }

  return out;
}

/** Throw unless a row can do without the columns a View leaves out - not saying which, as a client may be told. */
function complete(type: Function){
  const { source, fields } = defined(type, true);
  const listed = new Set([...fields.values()].map(field => REFS.get(field)?.path[0]));

  for (const field of source.fields.values())
    if (!listed.has(field.key) && !field.nullable && !field.parts && !omits(field))
      throw new Error(`${type.name} can't insert - it leaves out a column the row needs.`);
}

const filter = (value: unknown): value is object => typeof value == "object" && value !== null && !Array.isArray(value);

/**
 * Base of a class reading columns of others - some of one table's, or a join's.
 *
 * Its columns are the fields assigned from a `join`; it declares none of its own, has no table, and is left out of a connection.
 * Rules, methods and hooks of the classes it joins are not inherited. Served to clients, its own `read` decides the rows - a joined class's does not.
 * An entity's id is the first joined class's. Where a join can repeat that row, declare `id` - from the repeating join, or as a `key`.
 * Joining one class without a condition, a `subset` or a relation's column, it writes to that class. Otherwise it is read-only.
 *
 * @example
 * class User extends Type {
 *   name = str();
 *   hash = str();
 * }
 *
 * class PublicUser extends View {
 *   private user = join(User);
 *   name = this.user.name;
 * }
 */
abstract class View extends Type {
  id = begin(this) as Type["id"];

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

    if (!CHECKED.has(fields)) {
      const definition = DEFINED.get(this)!;
      const { joins: [first] } = definition;

      for (const field of fields.values())
        if (first && !REFS.has(field) && !Object.hasOwn(field, "parts"))
          throw new Error(`${this.name}.${field.key} isn't from a join - a View declares no columns of its own.`);

      CHECKED.add(fields);

      try {
        const parts = first && fields.get("id")!.parts?.map(part => REFS.get(part)!);

        parts?.forEach(shown);

        if (parts && writable(definition) && String(parts.map(ref => ref.field.key)) != String(first.type.fields.get("id")!.parts?.map(part => part.key)))
          throw new Error(`${this.name}.id isn't the key of ${first.type.name}, which it writes to - name the same parts in the same order.`);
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
    const { source, definition } = defined(this);

    if (writable(definition))
      return source.table;

    if (VIEW.of(this))
      return (Object.getPrototypeOf(this) as typeof View).table;

    return (definition as { ref?: string }).ref ||= `${this.name}~${++count}`;
  }

  static set table(_: string){
    throw new Error(`${this.name} is a View - it has no table.`);
  }

  static get ref(){
    const { source, definition } = defined(this);
    return writable(definition) ? source.ref : this.table;
  }

  static get [FIXED](){
    return !writable(defined(this).definition);
  }

  static [INLINE](builder: Builder, optional: boolean): {} {
    const { fields, definition } = defined(this);
    const record: Recording & { repeats?: string } = { builder, columns: [] };
    const before = new Set(builder.tables.keys());

    if (optional && !plain(definition))
      throw new Error(`${this.name} joins conditions or relations of its own and can't be left joined.`);

    if (optional)
      attach(definition, { ...definition.joins[0], optional }, record);
    else
      apart(() => {
        recording = record;
        new (this as unknown as new () => View)().set(null);
      });

    const own = fields.get("id")!;
    const ref = REFS.get(own);

    if (record.repeats && ref?.join === 0 && ref.path.join() == "id")
      throw new Error(`${this.name} can repeat a row for each ${record.repeats} - give it an id of its own, from that join or a key().`);

    const columns = new Map<string, Field>();
    const proxy = {};

    for (const [key, field] of fields) {
      const ref = REFS.get(field);
      const column: Field = Object.create(ref ? at(record.columns, ref) : field);

      for (const name of ["key", "nullable", "primary"] as const)
        Object.defineProperty(column, name, { value: field[name], writable: true, enumerable: true, configurable: true });

      columns.set(key, column);
      Object.defineProperty(proxy, key, { enumerable: true, value: column });
    }

    builder._views.set(proxy, { type: this, fields: columns, tables: [...builder.tables].flatMap(([key, table]) => before.has(key) ? [] : table) });

    return Object.freeze(proxy);
  }

  static async [SELECT](constraints: Type.Constraint[], limit?: number, offset?: number){
    const builder = new Builder();
    const self = builder.use(this);
    const { fields } = builder._views.get(self)!;
    const selected: Record<string, Field> = {};

    for (const [key, op, value] of constraints) {
      const field = fields.get(key)!;

      if (op == "asc" || op == "desc")
        builder.order.has(field) || builder.order.set(field, op);
      else if (op != "IS NULL" && op != "IS NOT NULL")
        builder.where(field, op == "!=" ? "<>" : op, value);
      else if (field.nullable)
        builder.where(field, op == "IS NULL" ? "=" : "<>", null);
      else if (op == "IS NULL")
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
        out[this.fields.get(key)!.column] = connection._decode(selected[key], row[key]);

      return out;
    });
  }

  protected static async prepare<T extends Type>(this: Type.Class<T>, data: Type.Update<T>, partial?: boolean){
    await null;

    const { source } = defined(this, true);
    const values = translate(this, data);

    if (partial)
      return source["prepare"](values, true);

    complete(this);

    return source["prepare"](values);
  }

  static async insert(this: Type.Class, data: Insert<any>, options?: Conflict<any>): Promise<any> {
    const { source, fields } = defined(this, true);
    const keys = (from: any) => from && Object.keys(translate(this, Object.fromEntries([from].flat().map((key: string) => [key, 1]))));

    complete(this);

    const row: any = await (source.insert as Function)(translate(this, { ...data, ...this.subset }), options && {
      ...options, on: keys(options.on), keep: keys(options.keep)
    });

    return row && Object.freeze(Object.fromEntries([...fields].map(([key, field]) => [key, row[REFS.get(field)?.path[0] ?? "id"]])));
  }

  static async update(this: Type.Class, id: any, data: any): Promise<any> {
    const { source } = defined(this, true);

    return source.update(filter(id) ? translate(this, { ...id, ...this.subset }, true) : id, translate(this, data));
  }

  static async delete(this: Type.Class, id: any): Promise<any> {
    const { source } = defined(this, true);

    return source.delete(filter(id) ? translate(this, { ...id, ...this.subset }, true) : id);
  }

  async delete(){
    defined(this.constructor, true);
    await super.delete();
  }
}

/** Whether a field holds more than one column - a relation, or an object or array of what a join gives. */
function nests(value: unknown, seen = new Set<unknown>()): boolean {
  if (JOINED.has(value as object))
    return !!seen.size || !JOINED.get(value as object);

  const held = Object(value);

  if (seen.has(value) || !Array.isArray(held) && Object.getPrototypeOf(held) !== Object.prototype)
    return false;

  seen.add(value);

  return SPREAD in held || Object.values(held).some(item => tokens.has(item) || nests(item, seen));
}

View.on({
  setup(self){
    current = undefined;

    const held = new Set<unknown>();

    if (SPREAD in self)
      throw new Error(`${self.constructor.name} can't spread a join - a View takes a class's columns one by one.`);

    for (const key of Object.keys(self)) {
      const { value } = Object.getOwnPropertyDescriptor(self, key)!;

      if (held.has(value) || nests(value))
        throw new Error(`${self.constructor.name}.${key} isn't one column - a View takes a class's columns one by one.`);

      if (JOINED.has(value)) {
        held.add(value);
        delete (self as any)[key];
      }
    }
  }
});

export { join, View };
export type { Joined };
