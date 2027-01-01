
import { Field, now, Query, Type } from '@expressive/orm';
import { Builder } from '@expressive/orm/driver';
import { Connection } from '@expressive/sql';
import { format } from 'sql-formatter';

import { codecs } from './codecs';
import { now as current, PostgresGenerator } from './PostgresGenerator';

const TYPE_SYNONYMS: Record<string, string> = {
  "int": "integer",
  "int2": "smallint",
  "int4": "integer",
  "int8": "bigint",
  "smallserial": "smallint",
  "serial": "integer",
  "bigserial": "bigint",
  "float4": "real",
  "float": "double precision",
  "float8": "double precision",
  "double": "double precision",
  "decimal": "numeric",
  "varchar": "character varying",
  "char": "character",
  "bpchar": "character",
  "timestamp": "timestamp without time zone",
  "timestamptz": "timestamp with time zone",
  "time": "time without time zone",
  "timetz": "time with time zone",
  "bool": "boolean"
}

function base(type: string){
  const name = type.toLowerCase().replace(/\(.*?\)| collate .*/g, "").replace(/\s+/g, " ").trim();

  return TYPE_SYNONYMS[name] || name;
}

const ZONED = "timestamp with time zone";
const UNZONED = "timestamp without time zone";
const FLOAT = /^(real|double)/;
const TIMED = /^(time|date)/;

function convert(value: string, from: string, type: string){
  const to = base(type);
  const pair = [from, to];

  if (pair.includes(ZONED) && pair.includes(UNZONED))
    return `(${value} AT TIME ZONE 'UTC')::${type}`;

  if (FLOAT.test(from) && (FLOAT.test(to) || to == "numeric"))
    return `${value}::text::${type}`;

  return `${value}::${type}`;
}

function zoneless(from: string, type: string){
  const pair = [from, base(type)];
  const zoned = pair.filter(name => name.endsWith("with time zone"));

  return pair.every(name => TIMED.test(name)) && zoned.length == 1 && !pair.includes(UNZONED);
}

function shape(to: string, precision = 6){
  if (to == "date")
    return "^\\d{4}-\\d\\d-\\d\\d$";

  const day = to.startsWith("timestamp") ? "\\d{4}-\\d\\d-\\d\\d[ T]" : "";
  const zone = to.endsWith("with time zone") ? "(Z|[+-]\\d\\d(:?\\d\\d)?)" : "(Z|[+]00(:?00)?)?";

  return `^${day}\\d\\d:\\d\\d(:\\d\\d(\\.\\d{0,${precision}}0*)?)?${zone}$`;
}

function lossy(field: Field, found: string){
  const { column, length, precision } = field as Field & { precision?: number };
  const from = base(found);
  const type = datatype(field);
  const to = base(type);
  const value = `"${column}"`;
  const next = convert(value, from, type);

  const written = /^(text|character|json|array|user)/.test(from);
  const worded = /^(text|character)/.test(to);
  const timed = TIMED.test(to);
  const partial = to.startsWith("time ") || zoneless(from, type);

  const loses =
    worded ? length ? `char_length(${value}::text) > ${length}` : "FALSE" :
    written && timed ? `${value}::text !~ '${shape(to, precision)}'` :
    written && ["boolean", "uuid"].includes(to) ? "FALSE" :
    written ? `${next}::text::numeric <> ${value}::text::numeric` :
    partial ? "TRUE" :
    `${convert(next, to, from)} IS DISTINCT FROM ${value}`;

  return `${value} IS NOT NULL AND (${loses} OR ${next} IS NULL)`;
}

function rows(count: number){
  return `${count} ${count == 1 ? "row is" : "rows are"}`;
}

function past(field: Field, found: string){
  const type = datatype(field);

  return base(type) == "bigint"
    ? `${convert(`"${field.column}"`, base(found), type)} NOT BETWEEN ${Number.MIN_SAFE_INTEGER} AND ${Number.MAX_SAFE_INTEGER}`
    : "FALSE";
}

const CHANNEL = "expressive_orm";
const RESTRICTED = new Set<unknown>(["23001", "23503"]);

const NOTIFY = `
CREATE OR REPLACE FUNCTION expressive_notify() RETURNS trigger AS $$
DECLARE
  rec jsonb;
  id jsonb;
  payload jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    rec := to_jsonb(OLD);
  ELSE
    rec := to_jsonb(NEW);
  END IF;

  IF TG_NARGS > 1 THEN
    id := '[]'::jsonb;

    FOR i IN 0 .. TG_NARGS - 1 LOOP
      id := id || jsonb_build_array(rec -> TG_ARGV[i]);
    END LOOP;
  ELSE
    id := rec -> TG_ARGV[0];
  END IF;

  payload := jsonb_build_object('table', TG_TABLE_NAME, 'op', lower(TG_OP), 'id', id);

  IF TG_OP <> 'DELETE' AND octet_length((payload || jsonb_build_object('row', rec))::text) < 8000 THEN
    payload := payload || jsonb_build_object('row', rec);
  END IF;

  PERFORM pg_notify('${CHANNEL}', payload::text);
  RETURN NULL;
END
$$ LANGUAGE plpgsql;`;

export declare namespace PostgresConnection {
  /** How a Postgres connection runs alongside the database. */
  interface Options {
    /**
     * Follow row changes over LISTEN/NOTIFY, so loaded entities stay current.
     *
     * Defaults to `true`, holding one client for LISTEN from the first load until `close()`.
     * `false` leaves `subscribe` undefined and never listens. Loaded entities then change only through `entity.set`, `Type.update` and deletes by id on this connection - a `Query` write, or any other client's, leaves them as they were.
     * `sync` installs the triggers either way - their function and one trigger per table, replaced each time it runs - and every write still sends its row through `pg_notify`.
     */
    live?: boolean;
  }
}

export abstract class PostgresConnection extends Connection {
  protected get codecs(){
    return codecs;
  }

  constructor(using: Connection.Types, options: PostgresConnection.Options = {}){
    super(using);

    if (options.live !== false)
      Object.defineProperty(this, "subscribe", { value: this._follow, configurable: true });
  }

  protected engine: unknown;

  _unlisten?: Promise<void>;

  _routes(){
    return true;
  }

  _referenced(error: unknown): error is Error {
    return error instanceof Error && RESTRICTED.has((error as { code?: unknown }).code);
  }

  get schema() {
    return format(this.generateSchema(this.using));
  }

  prepare(from: Builder | string) {
    const sql = typeof from == "string" ? typed(from) : String(new PostgresGenerator(from));

    const send = async (params?: any[]) => {
      await this.idle();

      try {
        return await this.query(sql, params);
      }
      catch (error) {
        if(error instanceof Error && error.message.includes('syntax error'))
          throw new Error(`Syntax error in query: ${sql}`);

        throw error;
      }
    }

    const counts = typeof from != "string" && !from.returns && !from.inserts.size && !from.updates.size && !from.deletes.size;

    return {
      all: async (params?: any[]) => (await send(params)).rows,
      run: counts
        ? async (params?: any[]) => Number(Object.values((await send(params)).rows[0])[0])
        : async (params?: any[]) => (await send(params)).affectedRows || 0,
      toString: () => format(sql, { language: 'postgresql', keywordCase: "upper" })
    };
  }

  get raw(): Connection.Raw {
    const raw = super.raw;
    const { list, sql } = raw;

    return Object.assign(raw, {
      list: (values: unknown[]) => Array.isArray(values) && !values.length
        ? sql`(SELECT NULL /* expressive: empty list */ WHERE FALSE)`
        : list(values)
    });
  }

  protected param(index: number){
    return "$" + (index + 1);
  }

  abstract query(sql: string, params?: any[]): Promise<{ rows: any[], affectedRows?: number }>;

  abstract exec(sql: string): Promise<void>;

  protected abstract listen(channel: string, callback: (payload: string) => void): Promise<() => Promise<void>>;

  _follow(listener: (change: Connection.Change) => void){
    const listening = this.listen(CHANNEL, payload => {
      const change = parse(payload);
      const type = change && Array.from(this.using).find(type => type.table === change.table) as typeof Type | undefined;

      if (!type || !OPS.includes(change.op) || change.id == null)
        return;

      if (change.row)
        for (const field of type.fields.values())
          if (field.column in change.row)
            change.row[field.column] = this._decode(field, change.row[field.column]);

      listener({ ...change, table: type.ref });
    });

    return () => {
      this._unlisten = listening.then(stop => stop());
    };
  }

  async close(){
    await super.close();
    await this._unlisten;
  }

  async verify(fix = false){
    const { tables, columns, messages } = await this.inspect(fix);

    if (messages.length)
      throw new Error("Schema verification failed:\n" + messages.map(({ message }) => message).join('\n'));

    return { tables, columns };
  }

  protected async inspect(fix: boolean){
    const required = new Set(this.using);
    const tables = await getTableInformation.call(this);
    const bound = new Set(Array.from(this.using, type => type.table));
    const added: Field[] = [];
    const messages: { message: string, drift?: Field }[] = [];

    for (const Type of required) {
      const { fields, table } = Type;
      const columns = tables[table];

      const old = renamed(table, Object.keys(tables).filter(name => !bound.has(name)));

      if(old)
        messages.push({ message: old });

      if(!columns)
        continue;

      for(const [_column, field] of fields) {
        if(field.parts)
          continue;

        const info = columns[field.column];

        if(!info){
          const shift = moved(field, Object.keys(columns));
          const reason = unfit(field);

          if(shift){
            messages.push({ message: `Column "${field.column}" in table ${table} ${shift}` });
            continue;
          }

          if(fix && !reason)
            added.push(field);
          else if(field.optional){
            field.absent = true;
            field.get = () => undefined;
          }
          else if(fix)
            messages.push({ message: `Column "${field.column}" in table ${table} ${reason}` });
          else
            messages.push({ message: `Column "${field.column}" does not exist in table ${table}` });

          continue;
        }

        const { reference } = field;
        const parent = field.parent!;

        if ((info.nullable === 'YES') === !field.nullable)
          messages.push({
            message: `Column "${field.column}" in table ${parent.table} ${field.nullable ? "is NOT NULL, but" : "allows NULL, but"} ${parent.name}.${field.key} is ${field.nullable ? "nullable" : "required"}`,
            drift: field
          });

        if (base(info.type) !== base(datatype(field)))
          messages.push({
            message: `Column "${field.column}" in table ${parent.table} has type "${info.type.toLowerCase()}", expected "${datatype(field).toLowerCase()}"`,
            drift: field
          });

        if (!reference) continue;

        const foreignKey = reference.column;
        const {
          table: foreignTable,
          connection: foreignConnection
        } = reference.parent!;

        if (foreignConnection !== this){
          messages.push({ message: `Column "${field.column}" in table ${parent.table} references a foreign connection` });
          continue;
        }

        const foreign = tables[foreignTable];

        if (!foreign){
          if (!fix || !this.using.has(reference.parent!))
            messages.push({ message: `Referenced table ${foreignTable} does not exist` });

          continue;
        }

        if (!foreign[foreignKey])
          messages.push({ message: `Referenced column ${foreignKey} does not exist in table ${foreignTable}` });
      }

      required.delete(Type);
    }

    return { tables: required, columns: added, messages, info: tables };
  }

  async plan(force = false): Promise<Connection.Plan> {
    const steps: Connection.Step[] = [];
    const problems: string[] = [];

    for (const type of this.using)
      if (type.schema)
        problems.push(`static schema is not supported by ${this.constructor.name}.`);

    if (problems.length)
      return { steps, problems };

    const { tables: required, columns, messages, info } = await this.inspect(true);
    const drift = new Map<Field, string[]>();

    for (const { message, drift: field } of messages)
      if (force && field)
        drift.set(field, [...drift.get(field) || [], message]);
      else
        problems.push(message);

    const created = Array.from(required, type => ({ type, ...this.generateTableSchema(type) }));

    for (const { type, table } of created)
      steps.push({ table: type.table, action: `create table ${type.table}`, reason: `Table ${type.table} does not exist.`, sql: [table] });

    if (created.length)
      steps[steps.length - 1].sql.push(...created.map(({ constraints }) => constraints).filter(Boolean));

    for (const field of columns) {
      const { table } = field.parent!;

      steps.push({
        table,
        column: field.column,
        action: `add column ${field.column} to ${table}`,
        reason: `Column "${field.column}" does not exist in table ${table}`,
        sql: [generateColumns([field])]
      });
    }

    const unenforced = await getUnenforced.call(this, info);
    const open = new Set(unenforced.map(field => `${field.parent!.table}.${field.column}`));

    const converts = (field: Field) => drift.has(field) && base(info[field.parent!.table][field.column].type) !== base(datatype(field));

    const converted = new Set<string>();
    const misfits = new Set<string>();

    const misfit = async (field: Field) => {
      const { table } = field.parent!;
      const { type: found } = info[table][field.column];
      const type = datatype(field).toUpperCase();
      const message = `Column "${field.column}" in table ${table} cannot be rebuilt:`;

      try {
        const [{ count, over }] = await this.fetch<{ count: number, over: number }>(`
          SELECT COUNT(*) FILTER (WHERE ${lossy(field, found)})::int AS count, COUNT(*) FILTER (WHERE ${past(field, found)})::int AS over
          FROM "${table}"
        `, []);

        if (count && zoneless(base(found), type))
          return `${message} ${count} ${count == 1 ? "row needs" : "rows need"} a time zone to become ${type}.`;

        if (count)
          return `${message} ${rows(count)} not ${type}.`;

        if (over)
          return `${message} ${rows(over)} past what JavaScript can hold as ${type}.`;
      }
      catch (error) {
        const { code, message: reason } = error as Error & { code?: string };

        if (!/^(22|42846|0A000)/.test(String(code)))
          throw error;

        return `${message} ${reason}.`;
      }
    };

    const repeated = async (field: Field) => {
      const { table } = field.parent!;
      const column = `"${field.column}"`;
      const value = converts(field) ? convert(column, base(info[table][field.column].type), datatype(field)) : column;
      const [{ count }] = await this.fetch<{ count: number }>(`SELECT (COUNT(${value}) - COUNT(DISTINCT ${value}))::int AS count FROM "${table}"`, []);

      if (count)
        return `Column "${field.column}" in table ${table} cannot be made unique: ${count} ${count == 1 ? "extra row repeats" : "extra rows repeat"} a value.`;
    };

    for (const [field, reasons] of drift) {
      const { table } = field.parent!;
      const { column, nullable } = field;
      const type = datatype(field).toUpperCase();
      const current = info[table][column];
      const sql: string[] = [];

      if (converts(field) && !converted.has(`${table}.${column}`)) {
        const problem = await misfit(field);

        if (problem) {
          misfits.add(`${table}.${column}`);
          problems.push(problem);
        }

        converted.add(`${table}.${column}`);
        sql.push(
          `DO $$ BEGIN
            LOCK TABLE "${table}" IN ACCESS EXCLUSIVE MODE;

            IF EXISTS (SELECT FROM "${table}" WHERE ${lossy(field, current.type)} OR ${past(field, current.type)}) THEN
              RAISE EXCEPTION ${text(`Column "${column}" in table ${table} cannot be rebuilt: a row does not fit ${type}.`.replace(/%/g, "%%"))};
            END IF;
          END $$;`,
          `ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE ${type} USING ${convert(`"${column}"`, base(current.type), type)};`
        );
      }

      if ((current.nullable === 'YES') === !nullable)
        if (nullable)
          sql.push(`ALTER TABLE "${table}" ALTER COLUMN "${column}" DROP NOT NULL;`);
        else {
          const [{ count }] = await this.fetch<{ count: number }>(`SELECT COUNT(*)::int AS count FROM "${table}" WHERE "${column}" IS NULL`, []);

          if (count) {
            problems.push(`Column "${column}" in table ${table} cannot be rebuilt: ${rows(count)} NULL.`);
            continue;
          }

          sql.push(`ALTER TABLE "${table}" ALTER COLUMN "${column}" SET NOT NULL;`);
        }

      if (misfits.has(`${table}.${column}`))
        continue;

      const repeats = converts(field) && (field.unique || field.primary) && !open.has(`${table}.${column}`) && await repeated(field);

      if (repeats) {
        problems.push(repeats);
        continue;
      }

      steps.push({ table, column, action: `alter column ${column} on ${table}`, reason: reasons.join("; "), sql });
    }

    for (const field of unenforced) {
      const { name, table } = field.parent!;
      const { column, key } = field;

      if (misfits.has(`${table}.${column}`))
        continue;

      const [{ barred, partial }] = await this.fetch<{ barred: boolean, partial: string | null }>(`
        SELECT (
          SELECT c.relkind = 'f' OR EXISTS (SELECT FROM unnest(p.partattrs::int2[]) part WHERE part <> a.attnum)
          FROM pg_class c
          JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = ${text(column)}
          LEFT JOIN pg_partitioned_table p ON p.partrelid = c.oid
          WHERE c.oid = ${text(`"${table}"`)}::regclass
        ) AS barred, (
          SELECT c.relname
          FROM pg_index i
          JOIN pg_class c ON c.oid = i.indexrelid
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
          WHERE i.indrelid = ${text(`"${table}"`)}::regclass AND a.attname = ${text(column)} AND ${ALONE} AND i.indpred IS NOT NULL
          LIMIT 1
        ) AS partial
      `, []);

      if (barred)
        problems.push(`Column "${column}" in table ${table} cannot be made unique: Postgres allows no unique index on it alone, as the table is foreign or partitioned by another column. Remove unique from ${name}.${key}.`);
      else if (partial)
        problems.push(`Column "${column}" in table ${table} is unique only where index ${partial} applies. Remove unique from ${name}.${key} to keep that rule, or create a full unique index on the column.`);
      else {
        const repeats = await repeated(field);

        if (repeats)
          problems.push(repeats);
        else
          steps.push(uniqueStep(field));
      }
    }

    for (const field of await this.unindexed())
      steps.push(indexStep(field));

    return { steps, problems: [...new Set(problems)] };
  }

  protected async unindexed(){
    const covered = await getIndexedColumns.call(this);

    return Array.from(this.using).flatMap(type => (
      indexed(type).filter(field => !covered.has(`${type.table}.${field.column}`))
    ));
  }

  async sync(fix = true, force = false) {
    if (this._foreign())
      throw new Error(`${this.constructor.name} can't sync inside a session - sync outside one, or from a deploy step.`);

    if (this._journal())
      throw new Error(`${this.constructor.name} can't sync inside a transaction - sync before one, or from a deploy step.`);

    if (this.ready)
      throw new Error("Connection is already active.");

    for (const type of this.using)
      if (type.schema)
        throw new Error(`static schema is not supported by ${this.constructor.name}.`);

    const release = await this.lock();

    try {
      if (fix) {
        const { steps, problems } = await this.plan(force);

        if (problems.length)
          throw new Error("Schema verification failed:\n" + problems.join('\n'));

        await this.exec([...steps.flatMap(step => step.sql), this.generateTriggers(this.using)].join('\n'));
      }
      else {
        const { tables: required } = await this.verify(false);

        if (required.size) {
          const missing = Array.from(required).map(t => t.table);
          const message = missing.length > 1
            ? `Tables ${missing.join(', ')} are expected but do not exist.`
            : `Table ${missing[0]} is expected but does not exist.`;

          throw new Error(message);
        }

        const missing = [
          ...(await getUnenforced.call(this, await getTableInformation.call(this))).map(uniqueStep),
          ...(await this.unindexed()).map(indexStep)
        ];

        if (missing.length)
          throw new Error(missing.map(step => step.reason).join('\n'));

        await this.exec(this.generateTriggers(this.using));
      }

      await this._restore();
    }
    finally {
      release();
    }

    (this as Connection).set({ ready: true });

    return this;
  }

  async _restore(): Promise<void> {}

  protected fetch<T>(query: string, params: unknown[]) {
    return this.query(query, params).then(x => x.rows) as Promise<T[]>;
  }

  protected generateSchema(types: Iterable<Query.Table>): string {
    const schemas = Array.from(types).map(type => this.generateTableSchema(type));
    const statements = [
      ...schemas.map(s => s.table),
      ...schemas.map(s => s.constraints)
    ]

    return statements.join('\n');
  }

  protected generateTriggers(types: Iterable<Query.Table>): string {
    const triggers = Array.from(types, ({ table, fields }) => {
      const { column, parts = [{ column }] } = fields.get("id")!;

      return (
        `CREATE OR REPLACE TRIGGER "${table}_notify" AFTER INSERT OR UPDATE OR DELETE ON "${table}" ` +
        `FOR EACH ROW EXECUTE FUNCTION expressive_notify(${parts.map(part => `'${part.column}'`).join(", ")});`
      );
    });

    return [NOTIFY, ...triggers].join('\n');
  }

  protected generateTableSchema(type: Query.Table) {
    const { table, fields } = type;
    const { parts } = fields.get("id")!;
    const values = Array.from(fields.values()).filter(field => !field.parts);
    const columns = values.map(definition);

    if (parts)
      columns.push(`PRIMARY KEY (${parts.map(part => `"${part.column}"`).join(", ")})`);

    return {
      table: `CREATE TABLE "${table}" (${columns.join(", ")});`,
      constraints: values.flatMap(field => foreignKey(table, field)).join('\n')
    };
  }
}

function connection(field: Field){
  return (field.parent as Type.Class).connection;
}

function datatype(field: Field){
  return connection(field)._storage(field);
}

function typed(sql: string){
  return sql.replace(
    /\b(NOT\s+)?IN\s*\(SELECT NULL \/\* expressive: empty list \*\/ WHERE FALSE\)/gi,
    (_, not) => not ? "OPERATOR(<>) ALL('{}')" : "OPERATOR(=) ANY('{}')"
  );
}

function definition(field: Field){
  const {
    column,
    fallback,
    increment,
    nullable,
    primary,
    unique,
  } = field;

  let parts = `"${column}" ${datatype(field).toUpperCase()}`;

  if (!nullable) parts += ' NOT NULL';
  if (increment) parts += ' GENERATED BY DEFAULT AS IDENTITY';
  if (primary)   parts += ' PRIMARY KEY';
  if (unique)    parts += ' UNIQUE';

  if (fallback !== undefined)
    parts += ' DEFAULT ' + literal(field, fallback);

  return parts;
}

function foreignKey(table: string, field: Field){
  const { column, reference } = field;
  const { onDelete, onUpdate } = field as Field & { onDelete?: string, onUpdate?: string };

  if (!reference)
    return [];

  let constraint =
    `ALTER TABLE "${table}" ADD CONSTRAINT "${table}_${column}_fk" ` +
    `FOREIGN KEY ("${column}") REFERENCES "${reference.parent!.table}"("${reference.column}")`;

  if (onDelete) constraint += ` ON DELETE ${onDelete}`;
  if (onUpdate) constraint += ` ON UPDATE ${onUpdate}`;

  return [constraint + ";"];
}

function indexed({ fields }: Query.Table){
  return Array.from(fields.values()).filter(field => field.index && !field.primary && !field.unique);
}

function indexName(field: Field){
  return typeof field.index == "string" ? field.index : `${field.parent!.table}_${field.column}`;
}

function indexStep(field: Field): Connection.Step {
  const { table } = field.parent!;

  return {
    table,
    column: field.column,
    action: `create index ${indexName(field)} on ${table}`,
    reason: `Index ${indexName(field)} does not exist on ${table}`,
    sql: [generateIndex(field)]
  };
}

const ALONE = "i.indnkeyatts = 1 AND i.indisunique AND i.indisvalid";
const UNIQUE = `${ALONE} AND i.indpred IS NULL`;

function uniqueStep(field: Field): Connection.Step {
  const { column, key } = field;
  const { name, table } = field.parent!;

  return {
    table,
    column,
    action: `add unique to ${column} on ${table}`,
    reason: `Column "${column}" in table ${table} is not UNIQUE, but ${name}.${key} is unique`,
    sql: [`
      DO $$ BEGIN
        LOCK TABLE "${table}" IN ACCESS EXCLUSIVE MODE;

        IF NOT EXISTS (
          SELECT FROM pg_index i
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
          WHERE i.indrelid = ${text(`"${table}"`)}::regclass AND a.attname = ${text(column)} AND ${UNIQUE}
        ) THEN
          ALTER TABLE "${table}" ADD UNIQUE ("${column}");
        END IF;
      END $$;`
    ]
  };
}

function generateIndex(field: Field){
  return `CREATE INDEX IF NOT EXISTS "${indexName(field)}" ON "${field.parent!.table}" ("${field.column}");`;
}

function generateColumns(fields: Field[]){
  const columns = fields.map(field => `ALTER TABLE "${field.parent!.table}" ADD COLUMN ${definition(field)};`);
  const constraints = fields.flatMap(field => foreignKey(field.parent!.table, field));

  return [...columns, ...constraints].join('\n');
}

function renamed(table: string, existing: string[]){
  const old = existing.find(name => name.startsWith(`${table}$`) && /^\d+$/.test(name.slice(table.length + 1)));

  if (old)
    return `Table ${old} may hold rows of ${table}, left by a build that changed the class's name. Move them, then drop it - or rename it to ${table}.`;
}

function moved(field: Field, existing: string[]){
  const { entity } = field as Field & { entity?: Query.Table };
  const old = entity && `${entity.table}_id`;
  const taken = Array.from(field.parent!.fields.values()).some(other => other.column === old);

  if (old && !taken && existing.includes(old))
    return `is missing but ${old} exists; add { column: "${old}" } to ${field.parent!.name}.${field.key} to keep it.`;
}

function unfit({ primary, unique, nullable, fallback }: Field){
  if (primary)
    return "is a primary key and cannot be added to an existing table.";

  if (!nullable && fallback === undefined)
    return "is NOT NULL without a default and cannot be added to existing rows.";

  if (unique && fallback != null)
    return "is UNIQUE with a default and cannot be added to existing rows.";
}

const OPS = ["insert", "update", "delete"];

function parse(payload: string): Connection.Change | undefined {
  try {
    return JSON.parse(payload);
  }
  catch {
    return;
  }
}

function text(value: string){
  return `'${value.replace(/'/g, "''")}'`;
}

function literal(field: Field, value: unknown){
  if (value === "NOW" || value === now)
    return current(field);

  if (value === null)
    return "NULL";

  const encoded = connection(field)._encode(field, field.set(value));

  return typeof encoded == "string"
    ? text(encoded)
    : String(encoded);
}

interface ColumnInfo {
  schema: string;
  table: string;
  column: string;
  type: string;
  nullable: string;
  default: string;
  constraint: string;
  fk_column_name: string;
  referenced_table: string;
  referenced_column: string;
}

async function getUnenforced(this: PostgresConnection, info: Record<string, Record<string, ColumnInfo>>){
  const covered = await getIndexedColumns.call(this, true);
  const missing: Field[] = [];

  for (const { fields, table } of this.using)
    for (const field of fields.values()) {
      const name = `${table}.${field.column}`;

      if (field.unique && !field.primary && info[table]?.[field.column] && !covered.has(name)) {
        covered.add(name);
        missing.push(field);
      }
    }

  return missing;
}

async function getIndexedColumns(this: PostgresConnection, unique?: boolean){
  const rows = await this.fetch<{ table: string, column: string }>(`
    SELECT t.relname AS "table", a.attname AS "column"
    FROM pg_index i
    JOIN pg_class t ON t.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = i.indkey[0]
    WHERE ${unique ? UNIQUE : "i.indnatts = 1"} AND n.nspname = 'public'
  `, []);

  return new Set(rows.map(({ table, column }) => `${table}.${column}`));
}

async function getTableInformation(this: PostgresConnection){
  const info = await this.fetch(`
    SELECT 
        c.table_schema as "schema",
        c.table_name as "table",
        c.column_name as "column",
        c.data_type as "type",
        c.is_nullable as "nullable",
        c.column_default as "default",
        tc.constraint_type as "constraint",
        kcu.column_name AS fk_column_name,
        ccu.table_name AS referenced_table,
        ccu.column_name AS referenced_column
    FROM 
        information_schema.columns c
    LEFT JOIN 
        information_schema.constraint_column_usage ccu 
        ON c.table_schema = ccu.table_schema 
        AND c.table_name = ccu.table_name 
        AND c.column_name = ccu.column_name
    LEFT JOIN 
        information_schema.key_column_usage kcu 
        ON ccu.constraint_name = kcu.constraint_name 
        AND ccu.table_schema = kcu.table_schema
    LEFT JOIN 
        information_schema.table_constraints tc 
        ON kcu.constraint_name = tc.constraint_name 
        AND kcu.table_schema = tc.table_schema
    WHERE 
        c.table_schema IN ('public')
    ORDER BY 
        c.table_schema, c.table_name, c.column_name;
  `, []);

  const tables: Record<string, Record<string, ColumnInfo>> = {};
  
  for (const row of info as ColumnInfo[]) {
    let { table } = row;
    let columns = tables[table];

    if (!columns)
      tables[table] = columns = {};
    
    columns[row.column] = row;
  }

  return tables;
}