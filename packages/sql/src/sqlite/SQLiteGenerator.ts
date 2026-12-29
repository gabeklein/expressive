import { Field } from '@expressive/orm';
import { DataTable } from '@expressive/orm/driver';
import { Builder } from '@expressive/orm/driver';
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

export class SQLiteGenerator extends Generator {
  constructor(query: Builder, protected timestamps?: Timestamps){
    super(query);
  }

  protected now(field?: Field){
    return now(field, this.timestamps);
  }

  protected jsonTable(table: DataTable): string {
    const param = this.param(table);
    const fields = Array.from(table.used, (field, i) => {
      return `value ->> ${i} ${this.escape(field.column)}`;
    });
    
    return `SELECT ${fields.join(', ')} FROM json_each(${param})`;
  }

  protected update(){
    const { updates, tables } = this.query;

    const [main] = updates.keys();

    if (!updates.size)
      return

    const output = [
      'UPDATE',
      this.escape(main),
      this.set(updates)
    ]

    const using = Array.from(tables.values()).filter(table => table !== main);

    for (const { name, optional } of using)
      if (optional)
        throw new Error(`Can't update through ${name}, a left-joined table.`);

    if (using.length)
      output.push('FROM', using.map(table => this.table(table)).join(', '));

    return output;
  }

  protected limit(){
    const { limit, offset } = this.query;
    const clauses = super.limit();

    return offset && !limit ? ["LIMIT -1", ...clauses] : clauses;
  }
}
