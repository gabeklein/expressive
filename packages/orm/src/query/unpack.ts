import { INLINE, SHARED } from '../Connection';
import { Field } from '../Field';
import { allowed, answered, failed, MOST, RemoteError, type Entity } from '../remote';
import type { Type } from '../Type';
import { Builder, scope, viewed, whole as tableOf } from './Builder';
import { Computed } from './Computed';
import { Cond, type Expression, now, Parameter } from './Value';

type Ref = [table: number, key: string];

type Operand =
  | { f: Ref }
  | { p: number }
  | { now: true }
  | { x: [op: string, left: Operand, right?: Operand] }
  | { v: unknown };

type Expr =
  | { l: Ref; o: string; r: Operand | Operand[] }
  | { g: Expr[] };

type Selection =
  | { t: number }
  | { o: Operand }
  | { m: [alias: string, value: Operand][]; n: [alias: string, table: number][] };

interface Tree {
  tables: ({ type: string; optional?: boolean } | { from: Ref })[];
  where: Expr[];
  order: [Ref, "asc" | "desc"][];
  returns?: Selection;
  limit?: number;
  offset?: number;
}

const TABLES = 8;
const NODES = 500;
const LISTED = 1000;
const COMPARE = new Set(["=", "<>", "<", "<=", ">", ">=", "IN"]);
const BINARY: Record<string, number> = { "+": 4, "-": 4, "*": 5, "/": 5, "%": 5, "<<": 3, ">>": 3, "&": 2, "|": 0, "^": 1 };
const UNARY: Record<string, number> = { "-": 7, "+": 7, "~": 6 };
const NAME = /^[A-Za-z_$][\w$]*$/;

const object = (value: unknown): value is Record<string, any> => !!value && typeof value == "object" && !Array.isArray(value);
const index = (value: unknown, below: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < below;

/** Run a client's query. Only a rule's own throw reaches the caller as thrown. */
async function query(root: Entity, input: unknown, args: unknown): Promise<unknown> {
  const thrown = new Set<unknown>();

  try {
    return await run(root, input, args, type => {
      try {
        return allowed(type, "select");
      }
      catch (error) {
        thrown.add(error);
        throw error;
      }
    });
  }
  catch (error) {
    throw thrown.has(error) ? error : failed(error);
  }
}

async function run(root: Entity, input: unknown, args: unknown, rule: (type: Entity) => Type.Constraint[]): Promise<unknown> {
  let nodes = 0;
  let listed = 0;

  const fail = (): never => {
    throw new RemoteError("malformed", "Malformed request.");
  };

  const count = () => ++nodes > NODES && fail();
  const list = (value: unknown, most: number): any[] => Array.isArray(value) && value.length <= most ? value : fail();

  if (!object(input) || !Array.isArray(args))
    return fail();

  const tree = input as Tree;
  const builder = new Builder();
  const types: Entity[] = [];
  const proxies: Record<string, unknown>[] = [];
  const values: unknown[] = [];
  const scopes = new Map<Entity, Type.Constraint[]>();
  const slots: { fields: Map<string, Field>, tables: Builder.ITable[], own: Set<Cond> }[] = [];

  const inside = (type: Entity) => {
    const primary = type.fields.get("id")!;
    return (field: Field) => field === primary || !!primary.parts?.includes(field) || field.read;
  };

  const column = (ref: unknown, relation?: boolean) => {
    if (!Array.isArray(ref) || !index(ref[0], types.length) || typeof ref[1] != "string")
      return fail();

    const type = types[ref[0]];
    const field = type.fields.get(ref[1]);

    if (!field || field.absent || !inside(type)(field) && !field.write || !relation == "entity" in field)
      throw new RemoteError("unknown", `${type.name}.${ref[1]} isn't available to clients - it is internal, or not a stored property.`);

    if (!inside(type)(field))
      throw new RemoteError("denied", `${type.name}.${ref[1]} can't be read.`);

    return slots[ref[0]].fields.get(ref[1])!;
  };

  const bound = (value: unknown, check: (value: unknown) => unknown) => {
    const param = new Checked(values.length, check);

    values.push(value);
    builder.params.push(param);

    return param;
  };

  const operand = (input: unknown, left?: Field, listed?: boolean): unknown => {
    listed || count();

    if (!object(input))
      return fail();

    if ("f" in input)
      return column(input.f);

    if ("now" in input)
      return left?.kind === Date ? now : fail();

    if ("x" in input) {
      const [op, a, b] = list(input.x, 3);
      const ranks = b === undefined ? UNARY : BINARY;
      const rank = typeof op == "string" && Object.hasOwn(ranks, op) ? ranks[op] : undefined;

      return rank === undefined ? fail() : new Computed(op, operand(a), b === undefined ? undefined : operand(b), rank);
    }

    const value = "p" in input ? index(input.p, args.length) ? args[input.p] : fail() : "v" in input ? input.v : fail();
    const scalar = value === null || typeof value == "string" || typeof value == "boolean" || value instanceof Date
      || typeof value == "number" && Number.isFinite(value);

    if (!scalar || !left && typeof value != "number")
      return fail();

    return value === null ? null : bound(value, left ? value => builder.encode(left, value) : value => value);
  };

  const condition = (input: Record<string, any>): Expression => {
    const left = column(input.l);
    const many = input.o == "IN";

    if (!COMPARE.has(input.o))
      return fail();

    if (many && (listed += list(input.r, LISTED).length) > LISTED)
      return fail();

    const right = many ? (input.r as unknown[]).map(item => operand(item, left, true)) : operand(input.r, left);
    const invalid = right === null && (!left.nullable || input.o != "=" && input.o != "<>") || many && (right as unknown[]).includes(null);

    if (invalid)
      throw new RemoteError("invalid", `${types[input.l[0]].name}.${left.key} can't be compared that way.`);

    return builder.where(left, input.o, right);
  };

  const expression = (input: unknown, depth: number): Expression => {
    count();

    if (!object(input) || depth > TABLES)
      return fail();

    if (!("g" in input))
      return condition(input);

    const children = list(input.g, NODES).map(item => expression(item, depth + 1));

    if (!children.length)
      return fail();

    if (children.some(child => child instanceof Cond && child.restricted))
      throw new RemoteError("invalid", "A condition between two columns can't be in a group.");

    return builder.andOr(...children);
  };

  const admit = (type: Entity) => {
    if (scopes.has(type))
      return;

    if (type !== root && (!answered(type) || type.connection !== root.connection))
      throw new RemoteError("unknown", `Type ${type.name} is not served by this connection.`);

    scopes.set(type, rule(type));
  };

  list(tree.tables, TABLES).length || fail();

  for (const [i, table] of tree.tables.entries()) {
    const { size } = builder.tables;

    if (!object(table))
      return fail();

    if ("from" in table) {
      const { entity } = column(table.from, true) as Field & { entity: Entity };

      admit(entity);
      types.push(entity);
      proxies.push(proxies[table.from[0]][table.from[1]] as Record<string, unknown>);
    }
    else {
      const named = ([...new Set([...root.connection.using, ...SHARED.values()])] as Entity[]).filter(type => (
        type.name === table.type && type.connection === root.connection && (type["read"] || type["write"])
      ));
      const found = named.includes(root) ? root : named.length == 1 ? named[0] : undefined;

      if (named.length > 1 && !found)
        throw new RemoteError("invalid", `More than one class served here is named ${table.type}.`);

      if (!found)
        throw new RemoteError("unknown", `Type ${String(table.type)} is not served by this connection.`);

      admit(found);
      types.push(found);

      if (table.optional && INLINE in found)
        throw new RemoteError("invalid", `${found.name} is a View and can't be left joined.`);

      const proxy = builder.use(found, !!i && table.optional === true) as Record<string, unknown>;

      scope(builder, tableOf(builder, proxy)!);
      proxies.push(proxy);
    }

    if (builder.tables.size == size)
      return fail();

    const proxy = proxies[i];
    const view = viewed(builder, proxy);
    const tables = view ? view.tables : [builder.tables.get(proxy)!];

    slots.push({
      fields: (view || tables[0]).fields,
      tables,
      own: new Set("from" in table ? [] : tables.flatMap(table => table.joins))
    });
  }

  for (const input of list(tree.where, NODES))
    expression(input, 0);

  for (const input of list(tree.order, NODES)) {
    const [ref, direction] = list(input, 2);

    if (direction != "asc" && direction != "desc")
      return fail();

    builder.order.set(column(ref), direction);
  }

  const masks: [path: string[], type: Entity][] = [];
  const whole = (at: unknown, path: string[]) => {
    if (!index(at, types.length))
      return fail();

    masks.push([path, types[at as number]]);

    return proxies[at as number];
  };

  let returns: unknown;

  if (object(tree.returns)) {
    const { t, o, m, n } = tree.returns as Record<string, any>;

    if (t !== undefined)
      returns = whole(t, []);
    else if (o !== undefined)
      returns = operand(o);
    else {
      const shaped: Record<string, any> = {};
      const made = new Set<unknown>();

      const place = (alias: unknown, value: unknown) => {
        const path = typeof alias == "string" ? alias.split(".") : fail();
        const last = path.pop()!;
        let target = shaped;

        for (const step of [...path, last])
          if (!NAME.test(step) || step in {})
            return fail();

        for (const step of path)
          target = made.has(target[step]) ? target[step] : step in target ? fail() : made.add(target[step] = {}) && target[step];

        if (last in target)
          return fail();

        target[last] = value;
      };

      for (const [alias, value] of list(m, NODES).map(item => list(item, 2)))
        place(alias, operand(value));

      for (const [alias, at] of list(n, TABLES).map(item => list(item, 2)))
        place(alias, whole(at, String(alias).split(".")));

      returns = Object.keys(shaped).length ? shaped : fail();
    }
  }
  else if (tree.returns !== undefined)
    return fail();

  for (const [i, { fields, tables, own }] of slots.entries()) {
    const earlier = slots.slice(0, i).flatMap(slot => slot.tables);
    const [table] = tables;
    const joins = tables.flatMap(table => table.joins).filter(cond => !own.has(cond));
    const filters = tables.length > 1 ? [...builder.filters.children].filter((item): item is Cond => (
      item instanceof Cond && tables.includes(item.left.table!)
    )) : [];
    const reaches = (right: unknown) => right instanceof Field && earlier.includes(right.table!);
    const joined = [...joins, ...filters].some(({ op, right }) => op == "=" && reaches(right));
    const ahead = joins.some(({ right }) => right instanceof Field && !tables.includes(right.table!) && !reaches(right));

    const type = types[i];

    if (ahead || i && !joined)
      throw new RemoteError("invalid", i
        ? `${type.name} needs its own column equal to a column of a table before it.`
        : `A condition between two columns starts with the joined table's.`);

    for (const [name, op, value] of scopes.get(type)!) {
      const left = fields.get(name)!;
      const nothing = op == "IS NULL" || op == "IS NOT NULL";
      const cond = new Cond(left, nothing ? op == "IS NULL" ? "=" : "<>" : op, nothing ? null : stored(left, value));

      if (table.optional)
        table.joins.push(cond);
      else
        builder.filters.add(cond);
    }
  }

  const limit = tree.limit === undefined ? undefined : index(tree.limit, Infinity) ? tree.limit : fail();
  const offset = tree.offset === undefined ? undefined : index(tree.offset, Infinity) ? tree.offset : fail();

  if (returns === undefined && (limit || offset))
    throw new RemoteError("invalid", "A count takes no limit or offset.");

  builder.offset = offset;
  builder.limit = returns === undefined ? undefined : Math.min(limit || Infinity, MOST + 1);
  builder.commit(returns);

  const result = await builder.prepare()(...values);

  if (returns === undefined)
    return result;

  if (result.length > MOST)
    throw new RemoteError("invalid", `${root.name} sends ${MOST} rows at most - ask for fewer.`);

  return (result as unknown[]).map(row => strip(row, masks));
}

class Checked extends Parameter {
  constructor(index: number, private check: (value: unknown) => unknown){
    super(index);
  }

  toParam(from: Record<string, any>){
    try {
      return this.check(from[this.index]);
    }
    catch (error) {
      throw new RemoteError("invalid", (error as Error).message);
    }
  }
}

function stored(field: Field, value: unknown): unknown {
  return Array.isArray(value) ? value.map(item => stored(field, item))
    : "entity" in field && object(value) ? value.id
    : value;
}

function strip(row: unknown, masks: [path: string[], type: Entity][]){
  const copy = (value: unknown): unknown => (
    object(value) && !(value instanceof Date) ? Object.fromEntries(Object.entries(value).map(([key, value]) => [key, copy(value)])) : value
  );

  const out = copy(row);

  for (const [path, type] of masks) {
    const target = path.reduce((at: any, step) => at?.[step], out);
    const { parts } = type.fields.get("id")!;

    if (object(target))
      for (const field of type.fields.values())
        if (!field.read && !field.primary && !parts?.includes(field))
          delete target[field.key];
  }

  return out;
}

export { query };
export type { Tree, Ref, Operand, Expr, Selection };
