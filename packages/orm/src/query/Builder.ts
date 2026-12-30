import { INLINE } from '../Connection';
import { Field, omits, row } from '../Field';
import type { Type } from '../Type';
import { buildConstraints, subsetOf } from '../where';
import { Computed } from './Computed';
import { Query } from './Query';
import { Cond, DataField, DataTable, Expression, Group, Parameter, QueryTemplate, render, Value } from './Value';

declare namespace Builder {
  /** A table in a query - an entity class's, or in-memory data. */
  interface ITable {
    toString(): string;
    name: string;
    proxy: {};
    fields: Map<string, Field>;
    alias?: string;
    optional?: boolean;
    joins: Cond[];
    type?: Query.Table;
  }

  /** Column assignments of an insert or update, by field. */
  type Insert = Map<Field, unknown>;

  /** A compiled query. */
  interface Statement {
    /** Run, resolving rows keyed by selection alias. */
    all(params?: unknown[]): Promise<any[]>;
    /** Run, resolving the rows affected - for a query with no selection or write, the count. */
    run(params?: unknown[]): Promise<number>;
    /** The statement as text. */
    toString(): string;
  }
}

/** A View in a query, by its columns - a table to select or scope, never to write. */
interface Viewed {
  type: Query.Table;
  fields: Map<string, Field>;
  tables: Builder.ITable[];
  toString(): string;
}

const { assign, create, defineProperty, freeze, getOwnPropertyNames, getPrototypeOf, values } = Object;

const NESTED = new WeakMap<Builder, Map<string, Builder.ITable>>();
const RELATED = new WeakSet<Builder.ITable>();
const READERS = new WeakSet<object>();
const VIEWS = new WeakMap<Builder, Map<unknown, Viewed>>();
/** What a View's join does to each value its conditions compare to, while it adds them. */
const RESOLVE = new WeakMap<Builder, (value: unknown) => unknown>();
/** What reads a builder's values again, before each run. */
const RUNS = new WeakMap<Builder, (() => void)[]>();
const MISSING = new WeakMap<object, (type: Query.Table, key: string) => never>();

/**
 * What a `Query` function builds - tables, joins, filters, writes and the selection.
 *
 * A driver's `prepare(builder)` compiles it. `String(builder)` outlines it. A `Query` function runs with it as `this`.
 */
class Builder {
  /** Connection of the first table added; every other table must share it. */
  connection?: Type.Connection;

  /** Parameters in binding order. */
  params = [] as Parameter[];

  /** Top-level conditions, joined with AND. */
  filters = new Group();
  /** Work deferred until `commit`. */
  pending = new Set<() => void>();
  order = new Map<Field, "asc" | "desc">();
  /** Tables by the column proxy handed to the query function. */
  tables = new Map<{}, Builder.ITable>();
  templates = new Set<QueryTemplate>();

  deletes = new Set<Builder.ITable>();
  updates = new Map<Builder.ITable, Builder.Insert>();
  inserts = new Map<Builder.ITable, Builder.Insert>();

  /**
   * Upsert target of an insert.
   *
   * `on` identifies the row, `update` copies from the insert, `set` assigns values.
   */
  conflict?: { on: Field[]; update?: Field[]; set: Builder.Insert };
  /** The selection - columns by alias, or one value. Unset for a write or count. */
  returns?: Map<string, unknown> | Field | Value;
  /** The table selected whole, when the function returned a table. */
  entity?: Builder.ITable;
  limit?: number;
  offset?: number;

  /**
   * Compile through the connection into a function of the template's arguments.
   *
   * The function makes a runnable query.
   */
  prepare(): Query.TemplateSelects<any, any> | Query.Template<any> {
    const { connection } = this;
    const statement = connection?.prepare ? connection.prepare(this) : unsupported(this);

    const runner = (...args: unknown[]) => {
      const params = this.accept(args);
      const get = async () => Promise.all((await statement.all(this.accept(args))).map(row => this.parse(row)));
      const query = thenable<unknown, {}>(async () => this.returns ? get() : statement.run(this.accept(args)), {
        params,
        toString: statement.toString
      }) as Query;

      if (this.returns)
        assign(query, {
          get,
          one: async (orFail?: boolean) => {
            const [first] = await get();

            if (first === undefined && orFail)
              throw new Error("Query returned no results.");

            return first;
          }
        });

      return query;
    };

    return assign(runner, {
      connection,
      toString: statement.toString
    });
  }

  /** Run deferred work and record the query function's return value as the selection. */
  commit(returns: unknown){
    this.pending.forEach(fn => fn());

    returns = resolve(returns);

    const entity = whole(this, returns);

    if (entity?.type) {
      const columns = new Map<string, Field>();

      select(columns, entity);

      this.entity = entity;
      this.returns = columns;
    }
    else if (returns instanceof Field || returns instanceof Value)
      this.returns = returns;
    else if (returns) {
      const columns = new Map<string, unknown>();
      const nested = new Map<string, Builder.ITable>();

      const scan = (obj: any, path?: string) => {
        getOwnPropertyNames(obj).forEach(key => {
          const use = path ? `${path}.${key}` : key;
          const selects = resolve(obj[key]) as any;
          const table = whole(this, selects);

          if (table?.type) {
            nested.set(use, table);
            select(columns, table, use + ".");
          }
          else if (selects instanceof Field || selects instanceof Value || typeof selects != 'object')
            columns.set(use, selects);
          else
            scan(selects, use);
        });
      };

      scan(returns);
      NESTED.set(this, nested);

      this.returns = columns;
    }
  }

  /** Create `args` parameter placeholders for a template. */
  inject(args: number){
    return Array.from({ length: args }, (_, i) => {
      const p = new Parameter(i);

      const read = () => {
        if (this.params.includes(p))
          throw new Error(`Parameter ${i} is already defined.`);

        this.params.push(p);

        return p;
      }

      READERS.add(read);

      return assign(read, { toString: () => refuse(read) });
    })
  }

  table(proxy: {}){
    const view = viewed(this, proxy);
    const target = this.tables.get(proxy) || view as unknown as Builder.ITable;

    const write = () => {
      if (view)
        throw readonly(view.type);
    };

    return <Query.Verbs<any>> {
      delete: () => {
        write();
        this.deletes.add(target);
      },
      update: (data: Record<string, unknown>) => {
        write();
        refuse(data);

        const updates: Builder.Insert = new Map();

        for (const key in data)
          if (data[key] !== undefined)
            this.put(updates, target.fields.get(key)!, data[key]);

        this.updates.set(target, updates);
      },
      match: (data: Record<string, unknown>) => {
        refuse(data);

        for (const key in data)
          if (data[key] !== undefined)
            this.where(target.fields.get(key)!, "=", data[key]);
      }
    }
  }

  field(field: Field){
    const use = (op: string) =>
      (right: unknown, orEqual?: boolean) => {
        refuse(orEqual, op == "IN" && right);

        return this.where(field, orEqual ? op + '=' : op, right);
      };

    return {
      equal: use("="),
      in: use("IN"),
      not: use("<>"),
      over: use(">"),
      under: use("<"),
      asc: () => { this.order.set(field, "asc") },
      desc: () => { this.order.set(field, "desc") }
    }
  }

  andOr(...args: Expression[]){
    const local = new Group();

    this.filters.add(local);

    for (const eq of args){
      if (eq instanceof Cond && eq.restricted)
        throw new Error(
          `Cannot use ${eq.left} ${eq.op} ${eq.right} in a group.`
        );

      this.filters.delete(eq)
      local.add(eq);
    }

    return local;
  }

  /**
   * Add an entity class as a table, returning its column proxy.
   *
   * `arg2` true left joins; an object inserts, the class's subset filled in.
   * Rows are not kept to the subset - a `Query` function's `where(Class)` does that.
   */
  use(type: Query.Table, arg2?: boolean | {}, ...rest: {}[]): {} {
    refuse(type, arg2, ...rest);

    if (!this.connection)
      this.connection = type.connection;
    else if (this.connection !== type.connection)
      throw new Error(
        `Joined entity ${type.name} does not share a connection with other tables in Query.`
      );

    if (INLINE in type) {
      if (typeof arg2 == "object")
        throw readonly(type);

      if (arg2)
        throw new Error(`${type.name} is a View and can't be left joined.`);

      return (type as any)[INLINE](this);
    }

    const { fields, schema } = type;
    const { tables } = this;

    const missing = MISSING.get(this.connection!);
    const proxy = missing ? create(new Proxy({}, {
      get: (on, key) => typeof key == "string" && !(key in on) && key != "then" && key != "toJSON" ? missing(type, key) : Reflect.get(on, key)
    })) : {};
    const table: Builder.ITable = {
      name: type.table,
      type,
      fields: new Map(),
      joins: [],
      proxy,
      optional: arg2 === true,
      toString(){
        return this.alias
          ? this.name + " " + this.alias
          : this.name;
      }
    };

    if (rest.length)
      arg2 = this.with([arg2, ...rest] as {}[]);

    if (schema)
      table.name = schema + '.' + table.name;

    if (schema || typeof arg2 != "object" && Array.from(tables.values()).some(other => other.name === table.name))
      table.alias = 'T' + tables.size;

    tables.set(proxy, table);
    fields.forEach((field, key) => {
      const clone: Field = create(field);

      clone.query = this;
      clone.table = table;
      clone.toString = () => `${table.alias || table.name}.${clone.column}`;

      table.fields.set(key, clone);

      let value: unknown;

      defineProperty(proxy, key, {
        get: () => value || (
          value = clone.use ? clone.use(this) : clone
        )
      });
    });

    if (typeof arg2 == "object")
      this.insert(table, arg2 as Record<string, unknown>);

    return freeze(proxy);
  }

  insert(table: Builder.ITable, input: Record<string, unknown>){
    const inserts: Builder.Insert = new Map();
    const type = table.type as Type.Class;
    const subset = new Map(follow(this, table, () => (
      Object.entries(subsetOf(type, true)).map(([key, value]) => [key, "=", value])
    )).map(([field, , value]) => [field, value]));

    for (const [key, field] of table.fields)
      this.put(inserts, field, subset.has(field) ? subset.get(field) : input[key]);

    this.inserts.set(table, inserts);
  }

  put(into: Builder.Insert, field: Field, value: unknown){
    value = resolve(value, input => {
      const output = fit(this, input, field);

      if (output === undefined)
        throw new Error(`Can't assign an undefined argument to \`${field}\`.`);

      return output;
    });

    if (value instanceof DataField)
      value.field = field;
    else
      value = this.digest(value, field);

    if (value !== undefined)
      into.set(field, value);
  }

  /** Check a value with its field, then encode it through the connection's codec. Throws when it does not fit. */
  encode(field: Field, value: unknown){
    const checked = field.set(value);
    return this.connection ? this.connection._encode(field, checked) : checked;
  }

  /** Decode a stored value through the connection's codec, then read it with its field. */
  decode(field: Field, value: unknown, raw?: Record<string, any>){
    const plain = this.connection ? this.connection._decode(field, value) : value;
    return field.get(plain ?? undefined, raw);
  }

  /** Encode a value for a column, passing columns and expressions through. Throws when it does not fit. */
  digest(value: unknown, field: Field){
    refuseWithin(value);

    return fit(this, value, field);
  }

  /**
   * Add a condition - a join when `right` is a column or a table, by its key, else a filter.
   *
   * A relation joins by its key alone, so a condition whose last table is a relation's is a filter.
   *
   * Throws for `null` against a non-nullable column, and for a table without a single `id`.
   */
  where(left: Field, op: string, right: unknown){
    right = Array.isArray(right) ? right.map(item => resolve(item)) : resolve(right);

    const read = RESOLVE.get(this);

    if (read)
      right = Array.isArray(right) && op == "IN" ? right.map(read) : read(right);

    const table = whole(this, right);

    if (table) {
      right = table.fields.get("id") || (right as Record<string, Field>).id;

      if (!right || (right as Field).parts)
        throw new Error(`Can't compare ${left} to ${table}, which has no single id.`);
    }

    if (right === null && !left.nullable)
      throw new Error(`Column ${left} is not nullable.`);

    if (right instanceof Field || right instanceof DataField){
      const where = new Cond(left, op, right, true);

      const last = Array.from(this.tables.values()).filter(x => x === left.table || x === right.table).pop()!;

      if (right instanceof DataField)
        right.field = left;

      if (RELATED.has(last))
        return this.filters.add(where);

      (right instanceof DataField ? right.table : left.table!).joins.push(where);

      return where;
    }

    refuseWithin(right);

    for (const item of Array.isArray(right) ? right : [right])
      if (item instanceof Parameter)
        item.digest = value => this.encode(left, value);

    return this.filters.add(left, op, right);
  }

  /** Add in-memory rows as a table. */
  with<T extends Record<string, any>>(data: Iterable<T>){
    return new DataTable(this, data).proxy;
  }

  /** Resolve the bound values for a run from the template's arguments, and from each class's subset and View's conditions as they are now. */
  accept(args: unknown[]){
    RUNS.get(this)?.forEach(read => read());

    return this.params.map(p => p.toParam(args));
  }

  /** Decode a raw result row into the selection's shape, frozen. */
  async parse(raw: Record<string, any>): Promise<unknown> {
    const { returns, entity } = this;

    if (returns instanceof Map){
      if (entity)
        return entry(this, entity, raw);

      const nested = NESTED.get(this)!;
      const objects: {}[] = [];
      const values = {} as any;

      function into(path: string[]){
        let target = values;

        for (const step of path) {
          if (!target[step])
            objects.push(target[step] = {});

          target = target[step];
        }

        return target;
      }

      for (const [column, select] of returns) {
        const prefix = column.slice(0, column.lastIndexOf("."));

        if (nested.has(prefix))
          continue;

        const path = column.split('.');
        const property = path.pop()!;
        const target = into(path);
        const value = raw[column];

        if (value !== undefined)
          target[property] = value === null ? undefined : decode(this, select, value, raw);
      }

      for (const [use, table] of nested) {
        const path = use.split('.');
        const property = path.pop()!;
        const target = into(path);

        const { parts } = table.fields.get("id")!;
        const probe = parts ? parts[0].key : "id";

        target[property] = raw[use + "." + probe] == null ? undefined : await entry(this, table, raw, use + ".");
      }

      objects.forEach(freeze);

      return freeze(values);
    }

    return decode(this, returns, values(raw)[0], raw);
  }

  /** An outline of the query, for a connection without SQL. */
  toString(){
    const { tables, inserts, updates, deletes, filters, order, limit, offset, returns, entity } = this;
    const lines: string[] = [];
    let from = "from";

    tables.forEach(table => {
      if (inserts.has(table))
        return;

      let line: string;

      if (table instanceof DataTable)
        line = `with ${table} (${Array.from(table.used, x => x.column).join(", ")}) [${table.output.length}]`;
      else {
        line = `${table.optional ? "left join" : from} ${table}`;
        from = "join";
      }

      if (table.joins.length)
        line += " on " + table.joins.map(condition).join(" and ");

      lines.push(line);
    });

    filters.children.forEach(child => {
      lines.push("where " + expression(child, true));
    });

    inserts.forEach((data, table) => {
      lines.push(`insert ${table}`, ...assigns(data));
    });

    updates.forEach((data, table) => {
      lines.push(`update ${table}`, ...assigns(data));
    });

    deletes.forEach(table => {
      lines.push(`delete ${table}`);
    });

    if (order.size)
      lines.push("order " + Array.from(order, ([field, dir]) => `${field} ${dir}`).join(", "));

    if (limit)
      lines.push(`limit ${limit}`);

    if (offset)
      lines.push(`offset ${offset}`);

    if (entity)
      lines.push(`select ${entity}`);
    else if (returns instanceof Map)
      lines.push("select", ...Array.from(returns, ([key, value]) => `  ${key}: ${render(value)}`));
    else if (returns)
      lines.push(`select ${render(returns)}`);
    else if (!inserts.size && !updates.size && !deletes.size)
      lines.push("select count");

    return lines.join("\n");
  }
}

function viewed(builder: Builder, proxy: unknown){
  return VIEWS.get(builder)?.get(proxy);
}

/** The table or View `value` stands for, if one. */
function whole(builder: Builder, value: unknown){
  return builder.tables.get(value as {}) || viewed(builder, value) as Builder.ITable | undefined;
}

function rerun(builder: Builder, read: () => void){
  RUNS.set(builder, [...RUNS.get(builder) || [], read]);
}

function readonly({ name }: { name: string }){
  return new Error(`${name} is a View and read-only - write to a class it joins.`);
}

function fit(builder: Builder, value: unknown, field: Field){
  if (value instanceof Field || value instanceof Value)
    return value;

  if (value === null){
    if (field.nullable)
      return null;

    throw new Error(`Column ${field} is not nullable.`);
  }

  if (value === undefined){
    if (!field.nullable && !omits(field))
      throw new Error(`Can't assign to \`${field}\`. A value is required but got undefined.`);

    return;
  }

  try {
    return builder.encode(field, value);
  }
  catch (err: unknown){
    throw new Error(`Provided value for ${field} is not acceptable.\n${err instanceof Error ? err.message : err}`);
  }
}

function resolve(value: unknown, digest?: Parameter["digest"]): unknown {
  if (typeof value == "function") {
    value = value();

    if (digest && value instanceof Parameter)
      value.digest = digest;
  }
  else if (value instanceof Computed) {
    const sides = value as { left?: unknown; right: unknown };

    sides.left = resolve(sides.left, numeric);
    sides.right = resolve(sides.right, numeric);
  }

  return value;
}

function numeric(input: unknown){
  if (input !== null && !Number.isFinite(input))
    throw new Error(`Got '${input}' but an argument in math must be a number.`);

  return input;
}

function refuse(...values: unknown[]){
  if (values.some(value => READERS.has(value as object)))
    throw new Error("A Query argument stands for one value - it can't be a list, row, limit, option or text, or part of one.");
}

function refuseWithin(value: unknown, seen = new Set<unknown>()){
  refuse(value);

  if (!value || seen.has(value))
    return;

  if (Array.isArray(value) || value instanceof Computed || getPrototypeOf(value) === Object.prototype) {
    seen.add(value);
    values(value).forEach(item => refuseWithin(item, seen));
  }
}

/** Join a relation's table right after the one it is read from - ahead of any later one, whose conditions may name it. */
function relate(query: Builder, relation: Field, entity: Query.Table){
  const from = relation.table!;
  const proxy = query.use(entity, relation.nullable || !!from.optional) as Record<string, Field>;
  const entries = Array.from(query.tables);
  const added = entries.pop()!;
  const table = added[1];
  let at = entries.findIndex(([, other]) => other === from) + 1;

  while (at < entries.length && RELATED.has(entries[at][1]))
    at++;

  entries.splice(at, 0, added);
  query.tables.clear();
  entries.forEach(([key, value]) => query.tables.set(key, value));

  RELATED.add(table);
  table.joins.push(new Cond(proxy.id, "=", relation, true));
  scope(query, table);

  return table;
}

/** Bind each value of a table's subset, for every run to read again. A run throws when more than values changed. */
function follow(query: Builder, table: Builder.ITable, read: () => Type.Constraint[]){
  const listed = (op: string) => op.endsWith("IN");
  const fixed = (value: unknown) => value == null || value instanceof Value;
  const form = (from: Type.Constraint[]) => from.flatMap(([key, op, value]) => {
    const items = listed(op) ? value : [value];
    return [key, op, items.length, ...items.map((item: unknown) => fixed(item) && item)];
  });

  const built = read();
  const expected = form(built);
  let current = built;

  rerun(query, () => {
    current = read();

    const found = form(current);

    if (found.length != expected.length || found.some((part, i) => part !== expected[i]))
      throw new Error(`${table.type!.name}.subset has other conditions than when this query was built - build it again.`);
  });

  return built.map(([key, op, value], i): [Field, string, unknown] => {
    const field = table.fields.get(key)!;

    const bind = (value: unknown, now: () => unknown) => {
      if (fixed(value))
        return value ?? null;

      const param = assign(new Parameter(), {
        toParam: () => op == "LIKE" ? now() : query.digest(now(), field),
        toString: () => `${table.type!.name}.subset.${key}`
      });

      query.params.push(param);

      return param;
    };

    return [field, op, listed(op)
      ? value.map((item: unknown, n: number) => bind(item, () => current[i][2][n]))
      : bind(value, () => current[i][2])];
  });
}

/** Keep a table to its class's subset - in its join when left joined, else as filters. */
function scope(query: Builder, table: Builder.ITable){
  if (query.inserts.has(table))
    return;

  const type = table.type as Type.Class;
  const read = () => buildConstraints(subsetOf(type)).filter(([, op]) => op != "asc" && op != "desc");

  for (const [field, op, value] of follow(query, table, read)) {
    const not = op == "!=" || op == "IS NOT NULL";
    const cond = new Cond(field, not ? "<>" : op == "IS NULL" ? "=" : op, value);

    if (table.optional)
      table.joins.push(cond);
    else
      query.filters.add(cond);
  }
}

function select(columns: Map<string, unknown>, table: Builder.ITable, prefix = ""){
  table.fields.forEach((field, key) => {
    if (!field.absent)
      columns.set(prefix + key, field);
  });
}

function entry(builder: Builder, table: Builder.ITable, raw: Record<string, any>, prefix = ""){
  const { connection } = builder;
  const { fields } = table.type as Type.Class;
  const columns: Record<string, unknown> = {};

  table.fields.forEach((field, key) => {
    const value = raw[prefix + key];
    columns[fields.get(key)!.column] = connection && !field.absent ? connection._decode(field, value) : value;
  });

  return row(fields, columns);
}

function decode(builder: Builder, select: unknown, value: unknown, raw: Record<string, any>){
  return select instanceof Field ? builder.decode(select, value, raw) :
    select instanceof Parameter ? select.digest(value) :
    value;
}

function condition({ left, op, right }: Cond){
  return `${left} ${op} ${render(right)}`;
}

function expression(item: Expression, or: boolean): string {
  if (item instanceof Cond)
    return condition(item);

  return Array.from(item.children, child => (
    child instanceof Group && child.size > 1
      ? `(${expression(child, !or)})`
      : expression(child, !or)
  )).join(or ? " or " : " and ");
}

function assigns(data: Builder.Insert){
  return Array.from(data, ([field, value]) => `  ${field.key}: ${render(value)}`);
}

function thenable<T, X extends {}>(run: () => Promise<T>, members: X): Promise<T> & X {
  const query = create(Query.prototype) as Promise<T>;

  return assign(query, {
    then: (resolve, reject) => run().then(resolve, reject),
    catch: reject => query.then(undefined, reject),
    finally: done => query.then(
      value => Promise.resolve(done?.()).then(() => value),
      error => Promise.resolve(done?.()).then(() => { throw error; })
    ),
    [Symbol.toStringTag]: "Query"
  } as Promise<T>, members);
}

function unsupported(builder: Builder): Builder.Statement {
  async function fail(): Promise<never> {
    throw new Error("Query needs a connection with prepare() to run.");
  }

  return {
    all: fail,
    run: fail,
    toString: () => String(builder)
  };
}

export {
  Builder,
  MISSING,
  NESTED,
  readonly,
  relate,
  rerun,
  RESOLVE,
  scope,
  thenable,
  viewed,
  VIEWS,
  whole
};
