import { Field } from '@expressive/orm';
import { Builder, Computed, DataTable, Parameter } from '@expressive/orm/driver';
import { Generator } from '../connection/Generator';

export type Timestamps = "ms" | "seconds" | "iso";

export function now(field?: Field, timestamps: Timestamps = "ms"){
  switch (field?.datatype) {
    case "date":
      return "date('now')";
    case "time":
      return "time('now')";
  }

  switch (timestamps) {
    case "iso":
      return "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
    case "seconds":
      return "CAST(strftime('%s', 'now') AS INTEGER)";
    default:
      return "CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER)";
  }
}

function keys(table: Builder.ITable){
  const key = table.type!.fields.get('id')!;
  return (key.parts || [key]).map(part => part.column);
}

export class SQLiteGenerator extends Generator {
  private math?: 'NUMERIC' | 'REAL';
  private nested?: boolean;
  private self?: string;

  constructor(query: Builder, protected timestamps?: Timestamps){
    super(query);
  }

  protected now(field?: Field){
    return now(field, this.timestamps);
  }

  protected param(from: Parameter){
    const param = super.param(from);
    const { math } = this;

    if (!math)
      return param;

    const read = from.toParam.bind(from);

    from.toParam = args => {
      const value = read(args);
      return typeof value == "number" ? String(value) : value;
    };

    return `CAST(${param} AS ${math})`;
  }

  protected computed(from: Computed<unknown>): string {
    const { math } = this;

    this.math = math == 'REAL' || from.operator == '/' ? 'REAL' : 'NUMERIC';

    const output = super.computed(from);

    this.math = math;

    return output;
  }

  protected jsonTable(table: DataTable): string {
    const param = this.param(table);
    const fields = Array.from(table.used, (field, i) => {
      return `value ->> ${i} ${this.escape(field.column)}`;
    });
    
    return `SELECT ${fields.join(', ')} FROM json_each(${param})`;
  }

  protected update(){
    const { updates } = this.query;
    const [main] = updates.keys();

    if (!main)
      return;

    const tables = Array.from(this.query.tables.values());
    const others = tables.filter(table => table !== main);
    const set = this.set(updates);

    if (others.some(table => table.optional)) {
      const alias = 'T' + tables.length;

      this.self = keys(main)
        .map(column => `${this.escape(`${alias}.${column}`)} = ${this.column(main, column)}`)
        .join(' AND ');

      return ['UPDATE', this.target(main.name, alias), set, 'FROM', this.table(tables[0]), this.joins(tables[0])];
    }

    return [
      'UPDATE',
      this.target(main.name, main.alias),
      set,
      others.length ? `FROM ${others.map(table => this.table(table)).join(', ')}` : undefined
    ];
  }

  protected delete(){
    const { deletes, tables } = this.query;
    const [main] = deletes;

    if (!main || tables.size == 1)
      return super.delete();

    const [first] = tables.values();

    this.nested = true;

    return [
      'DELETE FROM',
      this.escape(main.name),
      `WHERE (${keys(main).map(column => this.escape(column))}) IN (SELECT`,
      keys(main).map(column => this.column(main, column)).join(', '),
      'FROM',
      this.table(first),
      this.joins(first)
    ];
  }

  protected where(){
    const where = super.where();

    if (this.nested)
      return [...where || [], ')'];

    if (!this.self)
      return where;

    return ['WHERE', this.self, ...where ? [`AND (${where[1]})`] : []];
  }

  private target(name: string, alias?: string){
    return this.escape(name) + (alias ? ` AS ${this.escape(alias)}` : '');
  }

  private column({ alias, name }: Builder.ITable, column: string){
    return this.escape(`${alias || name}.${column}`);
  }

  protected limit(){
    const { limit, offset } = this.query;
    const clauses = super.limit();

    return offset && !limit ? ["LIMIT -1", ...clauses] : clauses;
  }
}
