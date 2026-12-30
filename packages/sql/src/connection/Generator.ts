import { Field, now } from '@expressive/orm';
import { Builder, Computed, DataField, DataTable, Parameter, QueryTemplate } from '@expressive/orm/driver';

import { escape } from '../utils';

type Group = Builder["filters"];
type Expression = Builder.ITable["joins"][number];

const OPERATORS = new Set(['=', '<>', '!=', '<', '<=', '>', '>=', 'LIKE', 'IN', 'NOT IN']);

function isValue(input: unknown){
  return (
    input instanceof Field ||
    input instanceof Parameter ||
    input instanceof DataField ||
    input instanceof QueryTemplate ||
    input instanceof Computed
  );
}

function templated(value: unknown): boolean {
  return value instanceof QueryTemplate || value instanceof Computed && (templated(value.left) || templated(value.right));
}

function tablesOf(value: unknown): Builder.ITable[] {
  if (value instanceof Field || value instanceof DataField)
    return [value.table!];

  if (value instanceof Computed)
    return [...tablesOf(value.left), ...tablesOf(value.right)];

  return Array.isArray(value) ? value.flatMap(tablesOf) : [];
}

function named(item: Expression): Builder.ITable[] {
  return "children" in item ? Array.from(item.children).flatMap(named) : tablesOf([item.left, item.right]);
}

/**
 * Renders a `Query` builder as one SQL statement - `String(generator)`.
 *
 * A dialect subclasses it and overrides the protected hooks. Literals render inline, escaped; parameters bind.
 * Throws for a query writing to two tables, and for an update or delete with a limit or order.
 * Rendering puts `query.params` in the order of its `?` placeholders.
 */
export class Generator {
  private joined = new Set<Expression>();
  private bound: Parameter[] = [];

  constructor(public query: Builder){}

  toString() {
    const { deletes, inserts, limit, offset, order, updates } = this.query;

    if (inserts.size + updates.size + deletes.size > 1)
      throw new Error('A query can write to only one table.');

    if (updates.size + deletes.size && (limit || offset || order.size))
      throw new Error("An update or delete can't be limited or ordered.");

    this.bound = [];

    const parts = [
      this.insert() || [
        this.with(),
        this.update() ||
        this.delete() ||
        this.select()
      ],
      this.where(),
      this.order(),
      this.limit(),
      this.upsert(),
      this.returning()
    ];

    if (this.bound.length)
      this.query.params = this.bound;

    return parts.flat(Infinity).filter(Boolean).join(' ');
  }

  /** Quote an identifier, each dotted part on its own. */
  escape(name: unknown){
    return String(name).split('.').map(x => `\`${x}\``).join('.');
  }

  /** `INSERT INTO`, or `false` when the query inserts nothing. */
  protected insert() {
    const { inserts, tables } = this.query;

    if (!inserts.size)
      return false;

    const [[table, data]] = inserts;
    const [source] = tables.values();
    const cte = this.with();

    const keys: string[] = [];
    const values: string[] = [];

    for (const [field, value] of data) {
      keys.push(this.escape(field.column));
      values.push(this.value(value, field));
    }

    if (!keys.length && tables.size > 1)
      throw new Error(`Insert into ${table.name} for each joined row needs at least one value.`);

    const into = ['INSERT INTO', this.escape(table.name)];

    if (!keys.length)
      return [cte, into, 'DEFAULT VALUES'];

    return this.insertWith(cte, [into, `(${keys})`], [
      `SELECT ${values}`,
      tables.size > 1 && [this.from(), this.joins(source)]
    ]);
  }

  /** Order an insert's data CTE, target and select - for a dialect placing `WITH` elsewhere. */
  protected insertWith(cte: string | undefined, into: unknown[], select: unknown[]): unknown[] {
    return [cte, into, select];
  }

  /** `ON CONFLICT` clause of an upsert. */
  protected upsert(){
    const { conflict } = this.query;

    if (!conflict)
      return;

    const on = `ON CONFLICT (${conflict.on.map(field => this.escape(field.column))})`;

    if (!conflict.update)
      return [on, 'DO NOTHING'];

    const set = conflict.update.map(({ column }) => `${this.escape(column)} = excluded.${this.escape(column)}`);

    for (const [field, value] of conflict.set)
      set.push(`${this.escape(field.column)} = ${this.value(value)}`);

    if (!set.length)
      set.push(...conflict.on.map(({ column }) => `${this.escape(column)} = excluded.${this.escape(column)}`));

    return [on, 'DO UPDATE SET', set.join(', ')];
  }

  /** `RETURNING` clause of an insert that selects. */
  protected returning(){
    const { inserts, returns } = this.query;

    if (!inserts.size || !returns)
      return;

    return 'RETURNING ' + (
      returns instanceof Map
        ? Array.from(returns, ([alias, field]) => `${this.value(field)} AS "${alias}"`).join(', ')
        : this.reference(returns)
    );
  }

  /** `WITH` clause over the query's data tables. */
  protected with(){
    const cte = [] as string[];

    this.query.tables.forEach((table) => {
      if (table instanceof DataTable)
        cte.push(`${this.escape(table.name)} AS (${this.jsonTable(table)})`);
    });

    if(cte.length)
      return 'WITH ' + cte.join();
  }

  /** A value - `now`, a reference, or a literal. */
  protected value(input: unknown, field?: Field){
    if(input === now)
      return this.now(field);

    if(isValue(input))
      return this.reference(input);

    return this.literal(input);
  }

  /** A literal - every literal in values, `SET` and `WHERE` passes through it. */
  protected literal(value: unknown){
    return String(escape(value));
  }

  /** A table with its alias - for `FROM`, joins, `UPDATE` and `DELETE`. */
  protected table({ name, alias }: Builder.ITable){
    return this.escape(name) + (alias ? ` ${this.escape(alias)}` : "");
  }

  /** The current time - `CURRENT_TIMESTAMP`; a dialect renders it per `field`'s storage. */
  protected now(_field?: Field){
    return "CURRENT_TIMESTAMP";
  }

  /** Select a data table's rows out of its bound parameter. The base throws - a dialect implements it. */
  protected jsonTable(_table: DataTable): string {
    throw new Error("Not implemented.");
  }

  /** An arithmetic expression, parenthesized by operator rank. */
  protected computed(from: Computed<unknown>): string {
    const { left, operator, right, rank } = from;
    const side = (input: unknown, tight: boolean) => {
      if(!(input instanceof Computed))
        return this.value(input);

      const value = this.computed(input);

      return (tight ? input.rank <= rank : input.rank < rank) ? `(${value})` : value;
    }

    if(left === undefined)
      return operator + side(right, true);

    return `${side(left, false)} ${operator} ${side(right, true)}`;
  }

  /** `JOIN` clauses for every table read but `main`, each condition on the last table it names. */
  protected joins(main: Builder.ITable){
    const { inserts, tables } = this.query;
    const joins = Array.from(tables.values(), table => table.joins).flat();
    const placed = new Set([main]);
    const output: string[] = [];

    for(const table of tables.values()){
      if(table === main || inserts.has(table))
        continue;

      placed.add(table);

      const mode = table.optional ? "LEFT" : "INNER";
      const conds: string[] = [];

      for(const cond of joins){
        const uses = named(cond);

        if(uses.includes(table) && uses.every(other => placed.has(other))){
          this.joined.add(cond);
          conds.push(this.condition(cond));
        }
      }

      output.push(`${mode} JOIN ${this.table(table)} ON ${conds.join(' AND ') || '1 = 1'}`);
    }

    if(output.length)
      return output.join(' ');
  }

  /** `SET` clause of an update. Throws without values. */
  protected set(updates: Map<Builder.ITable, Builder.Insert>){
    const sets: string[] = [];

    for(const [_table, data] of updates)
      for(const [field, value] of data)
        sets.push(`${this.escape(field.column)} = ${
          value === now ? this.now(field) :
          isValue(value) ? this.reference(value) :
          value === null ? 'NULL' :
          this.literal(value)
        }`);

    if(!sets.length)
      throw new Error('Update contains no values.');

    return `SET ${sets}`;
  }

  /** `UPDATE` head. */
  protected update(){
    const { updates } = this.query;

    if(!updates.size)
      return;

    const [ main ] = updates.keys();

    return [
      'UPDATE',
      this.table(main),
      this.joins(main),
      this.set(updates)
    ]
  }

  /** `DELETE FROM` head. */
  protected delete(){
    const { query } = this;
    const [ main ] = query.deletes;

    if(!main)
      return;

    const { alias, name } = main;
    const target = query.tables.size > 1 && (alias || name);

    return ['DELETE', target, 'FROM', this.table(main), this.joins(main)]
  }

  /** A column, parameter, data column, raw template or expression. */
  protected reference(from: unknown): string {
    if(from instanceof DataField)
      return this.escape(from.table.name + '.' + from.column);

    if(from instanceof QueryTemplate)
      return from.from;

    if(from instanceof Computed)
      return this.computed(from);

    if(from instanceof Parameter)
      return this.param(from);

    const { table, column } = from as Field;

    return this.escape(table!.alias || table!.name) + "." + this.escape(column);
  }

  /** `SELECT` head with joins - `COUNT(*)` when the query selects nothing. */
  protected select(){
    const { returns, tables } = this.query;
    const [ main ] = tables.values();

    const selection =
      returns instanceof Map ?
        Array.from(returns, ([alias, field]) => this.value(field) + ` AS "${alias}"`).join(', ') :
      returns ?
        this.reference(returns) :
        'COUNT(*)';

    return [
      "SELECT",
      selection,
      this.from(),
      main && this.joins(main)
    ]
  }

  /** `FROM` clause of the main table. */
  protected from(){
    const [ main ] = this.query.tables.values();

    if(main)
      return ["FROM", this.table(main)]
  }

  /**
   * A parameter placeholder - `?`, bound in the order rendered.
   *
   * A hook must render its parameters in the order they appear in the statement.
   * An override without `super` binds in the order of `query.params`.
   */
  protected param(from: Parameter){
    this.bound.push(from);

    return "?";
  }

  /** One condition, in parentheses when it holds raw SQL outside a list. `null` renders `IS` / `IS NOT`; an empty list a constant. */
  protected filter(left: Field, op: string, right: unknown){
    if (!OPERATORS.has(op))
      throw new Error(`Unsupported operator: ${op}`);

    const column = this.reference(left);
    const loose = templated(right);
    const raw = (value: unknown) => (
      value === now ? this.now(left) :
      isValue(value) ? this.reference(value) :
      this.literal(op.includes("LIKE") ? value : this.query.encode(left, value))
    );

    if (right === null){
      if(op == '=')
        op = 'IS';
      else if(op == '<>' || op == '!=')
        op = 'IS NOT';
      else
        throw new Error('Cannot compare NULL with ' + op);

      right = 'NULL';
    }
    else if(right instanceof Array){
      if(!right.length)
        return op == 'NOT IN' ? '1 = 1' : '1 = 0';

      right = `(${right.map(raw)})`;
    }
    else
      right = raw(right);

    const condition = `${column} ${op} ${right}`;

    return loose ? `(${condition})` : condition;
  }

  private condition(item: Expression){
    return "children" in item ? `(${this.combine(item, true)})` : this.filter(item.left, item.op, item.right);
  }

  private combine(group: Group, or?: boolean, alone?: boolean): string {
    return Array
      .from(group.children, (cond, i) => {
        if ("children" in cond) {
          const inner = this.combine(cond, !or);
          const bare = cond.size === 1 || (or === undefined ? alone : or && i === 0);
          return bare ? inner : `(${inner})`;
        }

        return this.condition(cond);
      })
      .join(or ? ' OR ' : ' AND ');
  }

  /**
   * `WHERE` clause - top level joined with AND, alternating with OR by depth.
   *
   * Includes every condition between columns `joins` did not render. Throws for a table none of them ties to the main one.
   */
  protected where() {
    const { deletes, filters, inserts, tables, updates } = this.query;
    const [main] = [...updates.keys(), ...deletes, ...tables.values()];
    const joins = Array.from(tables.values(), table => table.joins).flat();

    const links = [...joins, ...filters.children].flatMap(item => "children" in item ? [] : [tablesOf([item.left, item.right])]);
    const linked = new Set([main]);

    for (const table of linked)
      links.forEach(uses => uses.includes(table) && uses.forEach(other => linked.add(other)));

    for (const table of tables.values())
      if (!linked.has(table) && !inserts.has(table))
        throw new Error(`Table ${table.name} has no joins.`);

    const output = joins
      .filter(cond => !this.joined.has(cond))
      .map(cond => this.condition(cond));

    const alone = !output.length && filters.size === 1;

    if (filters.size)
      output.push(this.combine(filters, undefined, alone));

    if (output.length)
      return ['WHERE', output.join(' AND ')];
  }

  /** `ORDER BY` clause - a missing value sorts last ascending, first descending. */
  protected order(){
    const { order } = this.query;

    if(order.size)
      return 'ORDER BY ' +
        Array.from(order, ([x, y]) => {
          if (y !== "asc" && y !== "desc")
            throw new Error(`Unsupported order: ${y}`);

          const blank = !(x instanceof Field) || x.nullable || x.optional || x.table?.optional;
          const nulls = y == "asc" ? " NULLS LAST" : " NULLS FIRST";

          return `${this.reference(x)} ${y}${blank ? nulls : ""}`;
        });
  }

  /** `LIMIT` and `OFFSET` clauses. */
  protected limit(){
    const { limit, offset } = this.query;

    for (const value of [limit, offset])
      if (value != null && !(Number.isSafeInteger(value) && value >= 0))
        throw new Error(`Limit and offset must be whole numbers, not ${value}.`);

    return [
      limit && `LIMIT ${limit}`,
      offset && `OFFSET ${offset}`
    ];
  }
}
