import { Field } from '@expressive/orm';
import { Builder, Computed, DataTable, Parameter } from '@expressive/orm/driver';
import { Generator } from '@expressive/sql';

export function now(field?: Field){
  const utc = "(now() AT TIME ZONE 'UTC')";
  const { timezone } = (field || {}) as { timezone?: boolean };

  switch (field?.datatype) {
    case "date":
      return `${utc}::date`;
    case "time":
      return timezone ? "now()::timetz" : `${utc}::time`;
    default:
      return timezone ? "now()" : utc;
  }
}

const BITS = new Set(['&', '|', '^', '<<', '>>', '~']);

export class PostgresGenerator extends Generator {
  private self?: string;
  private math?: { whole: boolean, cast: string };
  private casts = false;
  private selecting = false;

  protected now(field?: Field){
    return now(field);
  }

  protected jsonTable(table: DataTable){
    const param = this.param(table);
    const types = Array.from(table.used, field => {
      return `"${field.column}" ${field.storage}`;
    });

    table.toParam = () => table.output;
    
    return `SELECT * FROM json_to_recordset(${param}) AS x(${types})`;
  }

  protected select() {
    this.selecting = true;

    return super.select();
  }

  protected from() {
    this.selecting = false;

    return super.from();
  }

  protected returning() {
    this.selecting = true;

    return super.returning();
  }

  protected param(from: Parameter): string {
    const { cast = '' } = this.math || {};

    this.casts ||= !!cast;

    return '$' + (this.query.params.indexOf(from) + 1) + cast;
  }

  protected computed(from: Computed<unknown>): string {
    const { math } = this;
    const { left, operator, right } = from;

    const whole = math?.whole || BITS.has(operator);
    const inferred = whole && [left, right].some(side => side !== undefined && !(side instanceof Parameter));

    if (!math)
      this.casts = false;

    this.math = { whole, cast: inferred ? '' : whole ? '::integer' : '::numeric' };

    const output = super.computed(from);

    this.math = math;

    return !math && this.selecting && this.casts ? `(${output})::float8` : output;
  }

  protected update() {
    const [main] = this.query.updates.keys();

    return main && ['UPDATE', ...this.write(main, 'FROM', this.set(this.query.updates))];
  }

  protected delete() {
    const [main] = this.query.deletes;

    return main && ['DELETE FROM', ...this.write(main, 'USING')];
  }

  protected where() {
    const where = super.where();

    if (!this.self)
      return where;

    return ['WHERE', this.self, ...where ? [`AND (${where[1]})`] : []];
  }

  /** Target and sources of a write - with a left join, the target reads itself again by key, since `ON` can't name it. */
  private write(main: Builder.ITable, using: string, set?: string) {
    const tables = Array.from(this.query.tables.values());
    const others = tables.filter(table => table !== main);

    if (others.some(table => table.optional)) {
      const target = 'T' + tables.length;
      const key = main.type!.fields.get('id')!;

      this.self = (key.parts || [key])
        .map(({ column }) => `${this.escape(`${target}.${column}`)} = ${this.escape(`${main.alias || main.name}.${column}`)}`)
        .join(' AND ');

      return [this.table({ ...main, alias: target }), set, using, this.table(tables[0]), this.joins(tables[0])];
    }

    return [
      this.table(main),
      set,
      others.length ? `${using} ${others.map(table => this.table(table)).join(', ')}` : undefined
    ];
  }

  escape(name: unknown) {
    return String(name).split('.').map(x => `"${x}"`).join('.');
  }
}
