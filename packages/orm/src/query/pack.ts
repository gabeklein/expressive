import { Field } from '../Field';
import { type Builder, MISSING, NESTED } from './Builder';
import { Computed } from './Computed';
import type { Expr, Operand, Ref, Selection, Tree } from './unpack';
import { Cond, type Expression, now, Parameter, Value } from './Value';

interface Schema {
  name: string;
  key: string[];
  fields: Record<string, { type?: string; to?: string; nullable?: true; optional?: true; read?: false }>;
  related: Record<string, Schema>;
}

type Ask = (body: {}) => Promise<any>;

interface Sender {
  ask: Ask;
  depth: number;
  stale(): void;
  named(name: string): Table | undefined;
}

type Table = Function & { fields?: Map<string, Field>; table?: string; connection?: unknown };

const VIA = new WeakMap<Builder.ITable, [from: Builder.ITable, key: string]>();
const JOINED = new WeakSet<Cond>();
const SENDERS = new WeakMap<Table, Sender>();
const NAMES = new WeakMap<Table, string>();

const held = <T>(map: WeakMap<Table, T>, type?: Table): T | undefined => type && (map.get(type) ?? held(map, Object.getPrototypeOf(type)));

class Relation extends Field {
  declare to: string;
  declare entity?: Table;
  declare sender: Sender;

  use(query: Builder){
    const from = this.table!;

    const entity = this.entity || this.sender.named(this.to);

    if (!entity) {
      this.sender.stale();
      throw new Error(`${this.to} isn't served to this request, so ${this.key} can't be queried through.`);
    }

    if (!entity.fields!.has("id"))
      throw new Error(`${this.key} can't be followed in a Query on a client - ${this.to} has a composite key.`);

    const table = query.use(entity as never, this.nullable) as Record<string, Field>;

    VIA.set([...query.tables.values()].at(-1)!, [from, this.key]);
    JOINED.add(query.where(table.id, "=", this) as Cond);

    return table;
  }
}

const connection = {
  _encode: (_field: Field, value: unknown) => value,
  prepare(builder: Builder): Builder.Statement {
    if (builder.templates.size || builder.inserts.size || builder.updates.size || builder.deletes.size)
      throw new Error("A Query on a client only reads - writes and raw SQL run on the server.");

    const tree = pack(builder);
    const [first, ...rest] = Array.from(builder.tables.values(), table => held(SENDERS, table.type)!);
    const { ask } = rest.reduce((deepest, next) => next.depth > deepest.depth ? next : deepest, first);
    const send = (args?: unknown[]) => ask({ op: "query", tree, args });

    builder.parse = async row => row;

    return {
      all: async args => (await send(args) as unknown[]).map(settle),
      run: send,
      toString: () => String(builder)
    };
  }
};

function settle(value: unknown): unknown {
  if (value == null)
    return undefined;

  if (typeof value != "object" || value instanceof Date)
    return value;

  Object.values(value).forEach(settle);

  return Object.freeze(value);
}

function ordered(tables: Builder.ITable[]){
  const [root, ...rest] = tables;
  const placed = [root];

  const needs = (table: Builder.ITable) => [
    ...table.joins.map(cond => cond.right instanceof Field && cond.right.table),
    VIA.get(table)?.[0]
  ].filter(other => other && other !== table);

  while (rest.length) {
    const next = rest.findIndex(table => needs(table).every(other => placed.includes(other as Builder.ITable)));

    placed.push(...rest.splice(Math.max(next, 0), 1));
  }

  return placed;
}

function pack(builder: Builder): Tree {
  const tables = ordered([...builder.tables.values()]);
  const ref = (field: Field): Ref => [tables.indexOf(field.table!), field.key];

  const operand = (value: unknown): Operand => {
    if (value instanceof Field)
      return { f: ref(value) };

    if (value instanceof Parameter)
      return { p: builder.params.indexOf(value) };

    if (value === now)
      return { now: true };

    if (value instanceof Computed)
      return { x: value.left === undefined ? [value.operator, operand(value.right)] : [value.operator, operand(value.left), operand(value.right)] };

    if (value instanceof Value)
      throw new Error("A Query on a client can't use in-memory rows as a table.");

    return { v: value };
  };

  const expression = (item: Expression): Expr => item instanceof Cond
    ? { l: ref(item.left), o: item.op, r: Array.isArray(item.right) ? item.right.map(operand) : operand(item.right) }
    : { g: Array.from(item.children, expression) };

  const { returns, entity } = builder;
  const nested = NESTED.get(builder);
  let selection: Selection | undefined;

  if (entity)
    selection = { t: tables.indexOf(entity) };
  else if (returns instanceof Map)
    selection = {
      m: [...returns]
        .filter(([alias]) => ![...nested!.keys()].some(prefix => alias.startsWith(prefix + ".")))
        .map(([alias, value]) => [alias, operand(value)]),
      n: Array.from(nested!, ([alias, table]) => [alias, tables.indexOf(table)])
    };
  else if (returns !== undefined)
    selection = { o: operand(returns) };

  return {
    tables: tables.map(table => {
      const from = VIA.get(table);

      return from ? { from: [tables.indexOf(from[0]), from[1]] } : { type: held(NAMES, table.type)!, optional: table.optional || undefined };
    }),
    where: [
      ...tables.flatMap(table => table.joins.filter(cond => !JOINED.has(cond))),
      ...builder.filters.children
    ].map(expression),
    order: Array.from(builder.order, ([field, direction]) => [ref(field), direction]),
    returns: selection,
    limit: builder.limit,
    offset: builder.offset
  };
}

function missing(type: Function, key: string): never {
  throw new Error(`${type.name}.${key} can't be used in a Query on a client - ${key == "id" ? "its key is composite, so name the parts" : "the server doesn't send it, or it is not a stored property"}.`);
}

function equip(type: Table, schema: Schema, sender: Sender){
  MISSING.set(connection, missing);

  const classes = new Map<string, Table>();
  const schemas: [Table, Schema][] = [[type, schema]];

  for (const [name, other] of Object.entries(schema.related)) {
    const made: Table = { [name]: class {} }[name];

    classes.set(name, made);
    schemas.push([made, other]);
  }

  classes.set(schema.name, type);

  let own!: Map<string, Field>;

  for (const [made, { name, fields }] of schemas) {
    const built = new Map<string, Field>();

    for (const [key, { to, nullable, optional, read }] of Object.entries(fields)) {
      if (read === false)
        continue;

      const options = { column: key, nullable: !!nullable, optional: !!optional };

      built.set(key, to === undefined ? new Field(key, options) : new Relation(key, options, { to, entity: classes.get(to), sender } as {}));
    }

    SENDERS.set(made, sender);
    NAMES.set(made, name);

    if (made === type)
      own = built;
    else
      Object.assign(made, { fields: built, table: name, connection });
  }

  return { fields: own, connection };
}

export { equip };
export type { Schema };
