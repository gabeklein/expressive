import { date, Field, now, num, Query, Type } from '@expressive/orm';
import { Builder } from '@expressive/orm/driver';
import { codecs } from '../codecs';
import { Connection } from '../connection/Connection';
import { format } from 'sql-formatter';

import { checks, collation, foreign, lost, parse, type Part } from './ddl';
import { createEngine, Engine, host } from './engine';
import { missing } from './load';
import { now as current, SQLiteGenerator, type Timestamps } from './SQLiteGenerator';

export declare namespace SQLiteConnection {
  /** How a SQLite connection stores what the database can't type itself. */
  interface Options {
    /**
     * Storage of a `timestamp` - `"ms"` INTEGER epoch milliseconds, `"seconds"` INTEGER epoch seconds, `"iso"` ISO 8601 UTC text.
     *
     * Defaults to `"ms"`. `"seconds"` drops the milliseconds. `sql.now` and `fallback: now` render in the same storage.
     * A `date` or `time` type stays text. `sync` refuses a column holding the other storage.
     */
    timestamps?: Timestamps;
    /**
     * The database - a filename or an `Engine`.
     *
     * Absent, the database is in memory - or, in a runtime where SQLite can't load, only sessions run.
     */
    source?: string | Engine;
  }
}

const OPTIONS = new Set(["source", "timestamps"]);

function refuse(options: unknown, extra: boolean){
  const object = "pass an Engine as { source }.";

  if (extra)
    return "SQLiteConnection takes (types, options) - put timestamps beside the source: { source, timestamps }.";

  if (typeof options == "string")
    return;

  if (!options)
    return "SQLiteConnection options can't be null - pass a filename, or { source, timestamps }.";

  if (Object.getPrototypeOf(options) !== Object.prototype)
    return `SQLiteConnection options are a plain object - ${object}`;

  const unknown = Object.keys(options).filter(key => !OPTIONS.has(key));

  if (unknown.length)
    return `SQLiteConnection options take source and timestamps, not ${unknown.join(", ")} - ${object}`;
}

type TableInfo = {
  name: string;
  type: string;
  notnull: number;
  dflt_value: any;
  pk: number;
};

/**
 * A connection to SQLite - a file, in memory, or a given `Engine`.
 *
 * The built-in loader takes the first of `bun:sqlite`, `node:sqlite`, `better-sqlite3`, `sqlite3`, with foreign keys on.
 * Any other host - a remote or edge database - is an `Engine` the app writes and passes as `{ source }` or to `session`.
 * Awaiting it runs `sync`. No live rows.
 *
 * @example
 * const db = await SQLiteConnection.new([User, Post], "app.db");
 */
export class SQLiteConnection extends Connection {
  protected get codecs(){
    return STORAGE[this.timestamps || "ms"];
  }

  protected timestamps: Timestamps;

  protected filename: string;
  protected engine?: Promise<Engine>;
  protected owned = true;

  /**
   * Bind `using` to a SQLite database. Construct with `SQLiteConnection.new`.
   *
   * `options` is a source alone as a string, or `{ source, timestamps }` - any other object throws, so pass an `Engine` as `{ source }`.
   * Without `source`, the database is in memory. A filename opens through the built-in loader.
   * An `Engine` is used as given - foreign keys are not switched on, and `close()` leaves it open.
   * `session(fn, engine)` runs `fn` on another `Engine`, used as given and left open.
   */
  constructor(using: Connection.Types, options: string | SQLiteConnection.Options = {}) {
    const refused = refuse(options, arguments.length > 2);

    if (refused)
      throw new TypeError(refused);

    super(using);

    const { source, timestamps } = typeof options == "string" ? { source: options } : options;

    this.timestamps = timestamps || "ms";

    if (typeof source == "object") {
      (this.engine = Promise.resolve(source).then(host)).catch(() => {});
      this.owned = false;
      this._client = source;
    }

    this.filename = typeof source == "string" && source || ':memory:';
    this.#sourceless = !source;
  }

  #sourceless: boolean;
  #from?: () => Promise<Engine> | undefined;

  _hand(): ((to: any) => void) | undefined {
    if (this.filename != ":memory:" || this._client)
      return;

    this.owned = false;

    return (to: SQLiteConnection) => {
      if (to.filename == this.filename && !to._client && to.timestamps == this.timestamps)
        to.#from = () => this.#from ? this.#from() : this.engine;
    };
  }

  /** Copies the rows of the in-memory database this one replaces - all of them, or none where the tables no longer take them. */
  async #carry(from: Engine){
    const release = await this.lock();
    const db = await this.db();

    try {
      await db.exec("PRAGMA foreign_keys = OFF");
      await db.exec("BEGIN");

      for (const { table } of this.using) {
        const info = `PRAGMA table_info(\`${table}\`)`;
        const before = await from.all(info) as TableInfo[];
        const shared = (await db.all(info) as TableInfo[]).filter(({ name, type }) => {
          const last = before.find(column => column.name == name);

          if (last && last.type != type)
            throw new Error(`${table}.${name} was ${last.type}, and is ${type}`);

          return last;
        });

        const names = shared.map(({ name }) => `\`${name}\``).join(", ");

        if (names)
          for (const row of await from.all(`SELECT ${names} FROM \`${table}\``))
            await db.run(`INSERT INTO \`${table}\` (${names}) VALUES (${shared.map(() => "?")})`, shared.map(({ name }) => row[name]));
      }

      const counted = "SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'";
      const both = await Promise.all([db.all(counted), from.all(counted)]);

      if (both.every(found => found.length))
        for (const { name, seq } of await from.all("SELECT name, seq FROM sqlite_sequence") as { name: string, seq: number }[]) {
          await db.run("DELETE FROM sqlite_sequence WHERE name = ?", [name]);
          await db.run("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)", [name, seq]);
        }

      await intact(db);
      await db.exec("COMMIT");
    }
    catch (error) {
      await db.exec("ROLLBACK");
      console.warn(`${this.constructor.name} starts empty after an edit - its rows don't fit the tables: ${(error as Error).message}`);
    }
    finally {
      await db.exec("PRAGMA foreign_keys = ON");
      this.#from = undefined;
      release();
      await Promise.allSettled([from.close()]);
    }
  }

  _routes(){
    return true;
  }

  _admit(client: object){
    host(client);
  }

  protected db(){
    const client = this._lent();

    if (!client || client === this._client)
      return this.engine ??= this.#open();

    return Promise.resolve(host(client));
  }

  async #open(){
    await this._after;

    try {
      return await createEngine(this.filename);
    }
    catch (error) {
      if (this.#sourceless && error instanceof Error && error.message == missing)
        throw new Error(`${this.constructor.name} has no source, and no SQLite loads in this runtime - run statements inside db.session(fn, source), or pass a source.`);

      throw error;
    }
  }

  async #statements(): Promise<Engine.Statements> {
    await this.idle();

    return this._journal()?.session as Engine.Session || this.db();
  }

  /** `CREATE TABLE` and `CREATE INDEX` statements for the bound classes, formatted. */
  get schema() {
    return pretty(this.generateSchema(this.using));
  }

  /**
   * Compile a builder, or take raw SQL, as a statement on this connection's database.
   *
   * Runs where the connection's own statements run - in the current session and transaction.
   * Raw SQL takes positional `?` or `?NNN` parameters. A Date binds in the connection's `timestamps` storage, a boolean as 0 or 1, and any other object as JSON text.
   * Rows come back as the database returns them - no field decodes them.
   * A failure when run rethrows as `Error running SQL: <message>` with the statement.
   *
   * @example
   * const rows = await db.prepare("SELECT name FROM user WHERE created > ?").all([since]);
   */
  prepare(from: Builder | string){
    const sql = typeof from == "string" ? from : String(new SQLiteGenerator(from, this.timestamps));
    const string = (x?: unknown[]) => x
      ? x.map(x => (
        x instanceof Date ? stamp(x, this.timestamps) :
        x !== null && typeof x === 'object' ? JSON.stringify(x) :
        typeof x === 'boolean' ? Number(x) :
        x
      ))
      : [];

    const run = async <R>(op: (engine: Engine.Statements) => Promise<R>) => {
      const engine = await this.#statements();

      this._lent();

      try {
        return await op(engine);
      }
      catch (err) {
        if(err instanceof Error)
          throw new Error(`Error running SQL: ${err.message}\n${sql.length > 4096 ? sql.slice(0, 4096) + "..." : pretty(sql)}`);

        throw err;
      }
    };

    const counts = typeof from != "string" && !from.returns && !from.inserts.size && !from.updates.size && !from.deletes.size;

    return {
      all: (p?: any[]) => run(e => e.all(sql, string(p))),
      run: counts
        ? (p?: any[]) => run(e => e.get(sql, string(p)).then(row => Number(Object.values(row)[0])))
        : (p?: any[]) => run(e => e.run(sql, string(p)).then(r => r.changes)),
      toString: () => pretty(sql)
    };
  }

  _referenced(error: unknown): error is Error {
    return error instanceof Error && error.message.split("\n", 1)[0].includes("FOREIGN KEY constraint failed");
  }

  protected async transact<T>(fn: () => Promise<T>): Promise<T> {
    const db = await this.db();

    this._lent();

    const session = this._journal()!.session = await db.transaction?.();

    if (!session)
      await db.exec("BEGIN");

    try {
      const result = await fn();

      await (session ? session.commit() : db.exec("COMMIT"));

      return result;
    }
    catch (error) {
      await (session ? session.rollback() : db.exec("ROLLBACK")).catch(() => {});
      throw error;
    }
  }

  /** Close the database when this connection opened it, then release the connection. */
  async close(){
    const engine = await this.engine?.catch(() => undefined);

    if (engine && this.owned)
      await engine.close();

    await super.close();
  }

  /**
   * Bring the database in line with the bound classes, then mark the connection ready.
   *
   * Creates missing tables and adds missing columns, indexes and `unique`, in one transaction. Throws for any problem `plan` reports, changing nothing.
   * `fix` false only verifies - anything missing throws too. `force` rebuilds a table whose column type or nullability drifted.
   * Throws when the connection is already ready, inside a session on another source, or inside a transaction on its source - sync from a deploy step instead.
   */
  async sync(fix = true, force = false){
    if (this._foreign())
      throw new Error(`${this.constructor.name} can't sync inside a session - sync outside one, or from a deploy step.`);

    if (this._journal())
      throw new Error(`${this.constructor.name} can't sync inside a transaction - sync before one, or from a deploy step.`);

    if (this.ready)
      throw new Error("Connection is already active.");

    const { steps, problems } = await this.plan(force);
    const issues = fix ? problems : [...problems, ...steps.map(step => step.reason)];

    if (issues.length)
      throw new Error(issues.join("\n"));

    if (steps.length)
      await this.apply(steps);

    const from = await this.#from?.();

    if (from)
      await this.#carry(from);

    (this as Connection).set({ ready: true });

    return this;
  }

  /**
   * List what `sync` would do, without doing it.
   *
   * `problems` are what it cannot fix - drift without `force`, a column SQLite cannot add, `unique` over repeated values or held by a partial index alone, a missing referenced table, `static schema`.
   */
  async plan(force = false): Promise<Connection.Plan> {
    const steps: Connection.Step[] = [];
    const added: Connection.Step[] = [];
    const indexes: Connection.Step[] = [];
    const rebuilt = new Set<string>();
    const problems: string[] = [];
    const db = await this.#statements();
    const existing = (await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")).map(({ name }: any) => name as string);
    const bound = new Set(Array.from(this.using, type => type.table));

    for (const type of this.using) {
      const { table } = type;

      if (type.schema) {
        problems.push(`static schema is not supported by ${this.constructor.name}.`);
        continue;
      }

      const old = renamed(table, existing.filter(name => !bound.has(name)));

      if (old) {
        problems.push(old);
        continue;
      }

      const found = await this.inspect(type, true);

      if (!found) {
        steps.push({ table, action: `create table ${table}`, reason: `Table ${table} does not exist.`, sql: [this.tableSchema(type), ...indexed(type).map(index)] });
        continue;
      }

      const { columns, absent, drift, issues } = found;
      const rebuild = force && drift.length > 0;
      const adding: Field[] = [];
      const reasons = drift.map(({ message }) => message);

      if (drift.length)
        reasons.push(...undeclared(type, await this.#declared(table)));

      problems.push(...issues);

      if (!rebuild)
        problems.push(...reasons);

      for (const field of absent) {
        const action = `add column ${field.column} to ${table}`;
        const reason = moved(field, columns.map(col => col.name)) || unfit(field);

        if (reason)
          problems.push(`Column ${field.column} in table ${table} ${reason}`);
        else if (rebuild)
          rebuilt.add(action);
        else if (adding.push(field) && !added.some(step => step.action == action))
          added.push({
            table,
            column: field.column,
            action,
            reason: `Column ${field.column} does not exist in table ${table}`,
            sql: [`ALTER TABLE \`${table}\` ADD COLUMN ${definition(field, true)};`]
          });
      }

      if (rebuild) {
        const fields = drift.map(({ field }) => field);
        const misfit = await this.misfit(type, fields, columns);

        if (misfit.length)
          problems.push(...misfit);
        else
          steps.push({
            table,
            action: `rebuild table ${table}`,
            reason: reasons.join("; "),
            sql: await this.rebuild(type, fields, columns)
          });
      }

      for (const field of rebuild ? [] : [...adding.filter(field => field.unique), ...await this.#unenforced(type, columns)]) {
        const { column } = field;
        const action = `add unique to ${column} on ${table}`;

        if (indexes.some(step => step.action == action))
          continue;

        const problem = await this.#partial(field) || await this.#blocked(field) || !adding.includes(field) && await this.#repeated(field, `\`${column}\``);

        if (problem)
          problems.push(problem);
        else
          indexes.push({
            table,
            column,
            action,
            reason: `Column ${column} in table ${table} is not UNIQUE, but ${type.name}.${field.key} is unique`,
            sql: [uniqueIndex(field)]
          });
      }

      for (const field of await this.unindexed(type))
        indexes.push({
          table,
          column: field.column,
          action: `create index ${indexName(field)} on ${table}`,
          reason: `Index ${indexName(field)} does not exist on ${table}`,
          sql: [index(field)]
        });
    }

    return { steps: [...steps, ...added.filter(step => !rebuilt.has(step.action)), ...indexes], problems: [...new Set(problems)] };
  }

  protected async apply(steps: Connection.Step[]){
    const db = await this.db();
    const rebuilds = steps.some(step => step.action.startsWith("rebuild"));
    const sql = steps.flatMap(step => step.sql);
    const guard = rebuilds && (await db.get("PRAGMA foreign_keys"))?.foreign_keys;

    if (db.batch && !guard)
      return db.batch(sql);

    if (db.batch) {
      await db.exec("PRAGMA foreign_keys = OFF").catch(() => {});

      try {
        if ((await db.get("PRAGMA foreign_keys")).foreign_keys)
          throw new Error("Cannot rebuild: this engine keeps foreign keys on, so dropping the table would cascade.");

        await intact(db);

        return await db.batch(sql);
      }
      finally {
        await db.exec("PRAGMA foreign_keys = ON").catch(() => {});
      }
    }

    if (guard)
      await db.exec("PRAGMA foreign_keys = OFF");

    await db.exec("BEGIN");

    try {
      await db.exec(sql.join("\n"));

      if (guard)
        await intact(db);

      await db.exec("COMMIT");
    }
    catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }
    finally {
      if (guard)
        await db.exec("PRAGMA foreign_keys = ON");
    }
  }

  async valid(type: Query.Table){
    const found = await this.inspect(type);

    if (!found)
      return false;

    const [problem] = [...found.drift.map(({ message }) => message), ...found.issues];

    if (problem)
      throw new Error(problem);

    return found.absent;
  }

  protected async inspect(type: Query.Table, planning = false){
    const { table } = type;
    const db = await this.#statements();

    const tableExists = await db.get(
      `SELECT name FROM sqlite_master WHERE type='table' AND name=?`, [table]);

    if (!tableExists)
      return false;

    const columns = await db.all(`PRAGMA table_info(\`${table}\`)`) as TableInfo[];
    const absent: Field[] = [];
    const drift: { field: Field, message: string }[] = [];
    const issues: string[] = [];

    for (const field of type.fields.values()) {
      if (field.parts)
        continue;

      const info = columns.find(col => col.name === field.column);

      if (!info) {
        absent.push(field);
        continue;
      }

      const stored = restored(field, info);
      const message = !stored && drifted(field, info);

      if (stored)
        issues.push(stored);
      else if (message)
        drift.push({ field, message });

      issues.push(...await this.references(field, planning));
    }

    return { columns, absent, drift, issues };
  }

  protected async unindexed(type: Query.Table){
    const db = await this.#statements();
    const covered = new Set<string>();

    for (const { name } of await db.all(`PRAGMA index_list(\`${type.table}\`)`)) {
      const columns = await db.all(`PRAGMA index_info(\`${name}\`)`);

      if (columns.length == 1)
        covered.add(columns[0].name);
    }

    return indexed(type).filter(field => !covered.has(field.column));
  }

  async #uniques(type: Query.Table, partial: boolean){
    const db = await this.#statements();
    const found = new Map<string, string>();

    for (const index of await db.all(`PRAGMA index_list(\`${type.table}\`)`)) {
      const matches = index.unique && !!index.partial === partial;
      const columns = matches ? await db.all(`PRAGMA index_info(\`${index.name}\`)`) : [];

      if (columns.length == 1)
        found.set(columns[0].name, index.name);
    }

    return found;
  }

  async #unenforced(type: Query.Table, columns: TableInfo[]){
    const keys = columns.filter(col => col.pk);
    const covered = new Set((await this.#uniques(type, false)).keys());

    if (keys.length == 1)
      covered.add(keys[0].name);

    return Array.from(type.fields.values()).filter(field => (
      field.unique && !covered.has(field.column) && columns.some(col => col.name === field.column)
    ));
  }

  async #partial({ column, key, parent }: Field): Promise<string | undefined> {
    const { name, table } = parent!;
    const index = (await this.#uniques(parent!, true)).get(column);

    if (index)
      return `Column ${column} in table ${table} is unique only where index ${index} applies. Remove unique from ${name}.${key} to keep that rule, or create a full unique index on the column.`;
  }

  async #blocked(field: Field): Promise<string | undefined> {
    const db = await this.#statements();
    const { column, parent } = field;
    const name = uniqueName(field);

    if (await db.get(`SELECT name FROM sqlite_master WHERE name = ? COLLATE NOCASE`, [name]))
      return `Column ${column} in table ${parent!.table} cannot be made unique: an index named ${name} exists and does not make it so. Drop or rename it.`;
  }

  async #repeated({ column, parent }: Field, value: string): Promise<string | undefined> {
    const db = await this.#statements();
    const { table } = parent!;
    const { count } = await db.get(`SELECT COUNT(${value}) - COUNT(DISTINCT ${value}) AS count FROM \`${table}\``);

    if (count)
      return `Column ${column} in table ${table} cannot be made unique: ${count} ${count == 1 ? "extra row repeats" : "extra rows repeat"} a value.`;
  }

  protected async misfit(type: Query.Table, fields: Field[], columns: TableInfo[]){
    const db = await this.#statements();
    const { table } = type;
    const problems: string[] = [];

    for (const field of fields) {
      const info = columns.find(col => col.name === field.column)!;
      const column = `\`${field.column}\``;
      const expected = affinity(field);
      const { datatype } = field.reference || field;
      const [fits, kind] = expected == "TEXT" && WRITTEN[datatype] || [FITS[expected], expected];
      const exact = expected == "INTEGER" || expected == "NUMERIC";
      const checks: [string, string][] = [];

      if (!field.nullable)
        checks.push([`${column} IS NULL`, "NULL"]);

      if (info.type.toUpperCase() !== expected && fits)
        checks.push([`${column} IS NOT NULL AND NOT (${fits(column)})`, `not ${kind}`]);

      if (info.type.toUpperCase() !== expected && exact)
        checks.push([
          `(${fits(column)}) AND CAST(${column} AS NUMERIC) NOT BETWEEN ${Number.MIN_SAFE_INTEGER} AND ${Number.MAX_SAFE_INTEGER}`,
          `past what JavaScript can hold as ${expected}`
        ]);

      for (const [where, what] of checks) {
        const { count } = await db.get(`SELECT COUNT(*) AS count FROM \`${table}\` WHERE ${where}`);

        if (count)
          problems.push(
            `Column ${field.column} in table ${table} cannot be rebuilt: ${count} ${count == 1 ? "row is" : "rows are"} ${what}.`
          );
      }
    }

    const before = await this.#declared(table);
    const losses = lost(before, this.#redrawn(type, before));
    const known = new Set(Array.from(type.fields.values(), field => field.column));

    if (columns.some(col => col.pk && !known.has(col.name)))
      losses.push("PRIMARY KEY");

    if (losses.length)
      problems.push(`Table ${table} cannot be rebuilt: it would lose ${losses.join(", ")}.`);

    if (problems.length)
      return problems;

    const kept = parse(before).columns;
    const unenforced = await this.#unenforced(type, columns);

    for (const field of type.fields.values()) {
      const info = (field.unique || field.primary) && columns.find(col => col.name === field.column);

      if (!info)
        continue;

      const column = `\`${field.column}\``;
      const expected = affinity(field);
      const value = info.type.toUpperCase() !== expected ? `CAST(${column} AS ${expected})` : column;
      const partial = unenforced.includes(field) && await this.#partial(field);
      const problem = partial || await this.#repeated(field, `${value} ${collation(kept.get(field.column)!) || "COLLATE BINARY"}`);

      if (problem)
        problems.push(problem);
    }

    return problems;
  }

  async #declared(table: string): Promise<string> {
    const db = await this.#statements();
    const { sql } = await db.get(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`, [table]);

    return sql;
  }

  #redrawn(type: Query.Table, before: string){
    const { columns, constraints, strict } = parse(before);
    const own = new Map(Array.from(type.fields.values()).filter(field => !field.parts).map(field => [field.column, field]));

    const defined = Array.from(own.values(), field => {
      const part = columns.get(field.column);
      const kept = part ? [collation(part) || "", ...checks(part)].filter(Boolean) : [];

      return [definition(field), ...kept].join(" ");
    });

    const extra = Array.from(columns).filter(([column]) => !own.has(column));

    const replaced = (part: Part) => /\bPRIMARY\s+KEY\b/i.test(part.flat) || own.get(foreign(part)!)?.reference;
    const kept = constraints.filter(part => !replaced(part));

    return this.tableSchema(type, `${type.table}__rebuild`, {
      columns: [...defined, ...extra.map(([, { text }]) => text.trim())],
      constraints: kept.map(({ text }) => text.trim()),
      strict
    });
  }

  protected async rebuild(type: Query.Table, fields: Field[], columns: TableInfo[]){
    const db = await this.#statements();
    const { table } = type;
    const temp = `${table}__rebuild`;
    const own = Array.from(type.fields.values()).filter(field => !field.parts);
    const known = new Set(own.map(field => field.column));
    const extra = columns.filter(col => !known.has(col.name));
    const before = await this.#declared(table);
    const cast = new Set(fields.filter(field => (
      columns.find(col => col.name === field.column)!.type.toUpperCase() !== affinity(field)
    )));

    const copied = [
      ...own
        .filter(field => columns.some(col => col.name === field.column))
        .map(field => [field.column, cast.has(field) ? `CAST(\`${field.column}\` AS ${affinity(field)})` : `\`${field.column}\``]),
      ...extra.map(col => [col.name, `\`${col.name}\``])
    ];

    const replaced = own.filter(field => field.unique).map(uniqueIndex);
    const indexes = await db.all(
      `SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger') AND tbl_name = ? AND sql IS NOT NULL`, [table]);

    return [
      this.#redrawn(type, before),
      `INSERT INTO \`${temp}\` (${copied.map(([column]) => `\`${column}\``).join(", ")}) ` +
      `SELECT ${copied.map(([, value]) => value).join(", ")} FROM \`${table}\`;`,
      ...counts(before) ? [counter(table, temp)] : [],
      `DROP TABLE \`${table}\`;`,
      `ALTER TABLE \`${temp}\` RENAME TO \`${table}\`;`,
      ...indexes.map(({ sql }: { sql: string }) => `${sql};`).filter(sql => !replaced.includes(sql))
    ];
  }

  protected async references(field: Field, planning: boolean): Promise<string[]> {
    const { reference } = field;

    if (!reference)
      return [];

    const foreignKey = reference.column;
    const foreignTable = reference.parent!.table;

    if (reference.parent!.connection !== this)
      return [`Foreign key ${foreignTable}.${foreignKey} cannot be checked by another connection`];

    const db = await this.#statements();

    const foreignTableExists = await db.get(
      `SELECT name FROM sqlite_master WHERE type='table' AND name=?`, [foreignTable]);

    if (!foreignTableExists)
      return planning && this.using.has(reference.parent!) ? [] : [`Referenced table ${foreignTable} does not exist`];

    const foreignColumn = (await db.all(`PRAGMA table_info(\`${foreignTable}\`)`))
      .find(col => col.name === foreignKey);

    if (!foreignColumn)
      return [`Referenced column ${foreignKey} does not exist in table ${foreignTable}`];

    return [];
  }

  protected generateSchema(types: Iterable<Query.Table>): string {
    return Array.from(types)
      .map(type => this.generateTableSchema(type))
      .join('\n');
  }

  protected generateTableSchema(type: Query.Table): string {
    return [this.tableSchema(type), ...indexed(type).map(index)].join('\n');
  }

  protected tableSchema(type: Query.Table, name = type.table, kept?: { columns: string[], constraints: string[], strict: boolean }){
    const { parts } = type.fields.get("id")!;
    const fields = kept
      ? [...kept.columns]
      : Array.from(type.fields.values()).filter(field => !field.parts).map(field => definition(field));

    if (parts)
      fields.push(`PRIMARY KEY (${parts.map(part => `\`${part.column}\``).join(', ')})`);

    if (kept)
      fields.push(...kept.constraints);

    return `CREATE TABLE \`${name}\` (${fields.join(', ')})${kept?.strict ? " STRICT" : ""};`;
  }
}

function indexed(type: Query.Table){
  return Array.from(type.fields.values()).filter(field => field.index && !field.primary && !field.unique);
}

function undeclared(type: Query.Table, before: string){
  const { columns, constraints } = parse(before);

  return Array.from(type.fields.values()).flatMap(field => {
    const { column, fallback, primary, reference, unique, onDelete, onUpdate } = field as Field & { onDelete?: string, onUpdate?: string };
    const key = reference && constraints.find(part => foreign(part) === column);
    const own = columns.get(column)?.flat || "";
    const found = `${own} ${key?.flat}`;

    const lacking: [name: string, declared: unknown, pattern: RegExp][] = [
      ["DEFAULT", fallback !== undefined, /\bDEFAULT\b(?!\s+NULL\b)/i],
      ["UNIQUE", unique || primary, /\bUNIQUE\b/i],
      ["REFERENCES", reference, /\bREFERENCES\b/i],
      ["ON DELETE", !reference || onDelete, /\bON\s+DELETE\s+(?!NO\b)/i],
      ["ON UPDATE", !reference || onUpdate, /\bON\s+UPDATE\s+(?!NO\b)/i]
    ];

    return lacking
      .filter(([, declared, pattern]) => !declared && pattern.test(found))
      .map(([name]) => `Column ${column} in table ${type.table} has ${name}, which a rebuild drops as ${type.name}.${field.key} has none`);
  });
}

function counts(sql: string){
  return /\bAUTOINCREMENT\b/i.test(parse(sql).mask);
}

function counter(table: string, temp: string){
  const [from, to] = [table, temp].map(name => `'${name.replace(/'/g, "''")}'`);

  return `UPDATE sqlite_sequence SET seq = MAX(seq, IFNULL((SELECT seq FROM sqlite_sequence WHERE name = ${from}), 0)) WHERE name = ${to};`;
}

async function intact(db: Engine.Statements){
  const broken: { table: string }[] = await db.all("PRAGMA foreign_key_check");

  if (broken.length) {
    const tables = [...new Set(broken.map(row => row.table))].join(", ");

    throw new Error(`Cannot rebuild: ${tables} has references to missing rows (${broken.length}).`);
  }
}

function indexName(field: Field){
  return typeof field.index == "string" ? field.index : `${field.parent!.table}_${field.column}`;
}

function index(field: Field){
  return `CREATE INDEX IF NOT EXISTS \`${indexName(field)}\` ON \`${field.parent!.table}\` (\`${field.column}\`);`;
}

function uniqueName({ column, parent }: Field){
  return `${parent!.table}.${column}.unique`;
}

function uniqueIndex(field: Field){
  return `CREATE UNIQUE INDEX \`${uniqueName(field)}\` ON \`${field.parent!.table}\` (\`${field.column}\`);`;
}

function restored(field: Field, info: TableInfo){
  const target = field.reference || field;
  const found = info.type.toUpperCase();
  const expected = affinity(field);

  if (target.datatype !== "timestamp" || found === expected || !["INTEGER", "TEXT"].includes(found))
    return;

  const mode = connection(field)["timestamps"];
  const keep = found == "TEXT" ? `{ timestamps: "iso" }` : `{ timestamps: "ms" } or { timestamps: "seconds" }`;

  return `Column ${field.column} in table ${field.parent!.table} holds timestamps as ${found}, but this connection stores them as ${STORED[mode]}. ` +
    `Pass ${keep} to SQLiteConnection.new to keep them, or migrate the column.`;
}

const STORED: Record<Timestamps, string> = {
  ms: "INTEGER epoch milliseconds",
  seconds: "INTEGER epoch seconds",
  iso: "ISO 8601 TEXT"
};

function drifted(field: Field, info: TableInfo){
  const { column, nullable, primary } = field;
  const parent = field.parent!;
  const keyed = primary || parent.fields.get("id")!.parts?.includes(field);
  const expected = affinity(field);

  if (info.type.toUpperCase() !== expected)
    return `Column ${column} in table ${parent.table} has type ${info.type}, expected ${expected}`;

  if (!keyed && info.notnull === (nullable ? 1 : 0))
    return `Column ${column} in table ${parent.table} ${nullable ? "is NOT NULL, but" : "allows NULL, but"} ${parent.name}.${field.key} is ${nullable ? "nullable" : "required"}`;
}

const NUMBER = (column: string) =>
  `typeof(${column}) = 'text' AND CASE WHEN json_valid(trim(${column})) THEN json_type(trim(${column})) ELSE '' END IN ('integer', 'real')`;

const REAL = (column: string) =>
  `typeof(${column}) IN ('integer', 'real') OR ${NUMBER(column)}`;

const FITS: Record<string, (column: string) => string> = {
  INTEGER: column =>
    `typeof(${column}) = 'integer' OR typeof(${column}) = 'real' AND ${column} = CAST(${column} AS INTEGER) ` +
    `OR ${NUMBER(column)} AND ${column} NOT GLOB '*[eE]*' AND CAST(${column} AS REAL) = CAST(${column} AS INTEGER)`,
  REAL,
  NUMERIC: REAL
};

const WRITTEN: Record<string, [fits: (column: string) => string, kind: string]> = {
  date: [column => `date(${column}) IS ${column}`, "a calendar day"],
  time: [column => `time(${column}) IS ${column}`, "a time of day"],
  timestamp: [column => `${column} GLOB '[0-9][0-9][0-9][0-9]-*' AND datetime(${column}) IS NOT NULL`, "an ISO 8601 timestamp"]
};

function definition(field: Field, adding?: boolean){
  const {
    column,
    fallback,
    reference,
    increment,
    nullable,
    primary,
    unique,
  } = field;

  const { onDelete, onUpdate } = field as Field & { onDelete?: string, onUpdate?: string };
  let parts = `\`${column}\` ${affinity(field)}`;

  if (!nullable) parts += ' NOT NULL';
  if (primary)   parts += ' PRIMARY KEY';
  if (increment) parts += ' AUTOINCREMENT';
  if (unique && !adding) parts += ' UNIQUE';

  if (fallback !== undefined && !(adding && clock(fallback)))
    parts += ' DEFAULT ' + literal(field, fallback);

  if (reference)
    parts += ` REFERENCES \`${reference.parent!.table}\`(\`${reference.column}\`)`;

  if (onDelete) parts += ` ON DELETE ${onDelete}`;
  if (onUpdate) parts += ` ON UPDATE ${onUpdate}`;

  return parts;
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

function clock(fallback: unknown){
  return fallback === "NOW" || fallback === now;
}

function unfit({ primary, unique, nullable, fallback }: Field){
  if (primary)
    return "is a primary key and cannot be added to an existing table.";

  if (!nullable && fallback === undefined)
    return "is NOT NULL without a default and cannot be added to existing rows.";

  if (unique && fallback != null)
    return "is UNIQUE with a default and cannot be added to existing rows.";

  if (!nullable && clock(fallback))
    return "defaults to the current time and cannot be added by SQLite.";
}

const AFFINITY: Record<string, string> = {
  integer: "INTEGER",
  smallint: "INTEGER",
  bigint: "INTEGER",
  boolean: "INTEGER",
  real: "REAL",
  double: "REAL",
  numeric: "NUMERIC",
  decimal: "NUMERIC",
  text: "TEXT",
  varchar: "TEXT",
  char: "TEXT",
  uuid: "TEXT",
  timestamp: "TEXT",
  date: "TEXT",
  time: "TEXT",
  json: "TEXT"
};

function stamp(date: Date, timestamps: Timestamps){
  return timestamps == "iso" ? date.toISOString() : Math.floor(date.getTime() / (timestamps == "seconds" ? 1000 : 1));
}

function exact(field: Field, value: unknown){
  if (AFFINITY[field.datatype] == "NUMERIC" && Number.isInteger(value) && !Number.isSafeInteger(value))
    throw new Error(`Value ${value} out of range for ${field.datatype} on SQLite.`);

  return value;
}

function storage(timestamps: Timestamps): ReadonlyMap<Function, Connection.Codec> {
  const scale = timestamps == "seconds" ? 1000 : 1;

  return new Map(Array.from(codecs, ([helper, codec]) => {
    const storage = (field: Field) => AFFINITY[field.datatype];

    if (helper === num)
      return [helper, { ...codec, storage, encode: exact }];

    if (helper !== date || timestamps == "iso")
      return [helper, { ...codec, storage }];

    return [helper, {
      ...codec,
      storage: (field: Field) => field.datatype == "timestamp" ? "INTEGER" : storage(field),
      encode: (field: Field, value: unknown) => field.datatype == "timestamp"
        ? Math.floor((value as Date).getTime() / scale)
        : codec.encode(field, value),
      decode: (field: Field, value: unknown) => field.datatype == "timestamp" && typeof value == "number"
        ? new Date(value * scale)
        : codec.decode(field, value)
    }];
  }));
}

const STORAGE: Record<Timestamps, ReadonlyMap<Function, Connection.Codec>> = {
  ms: storage("ms"),
  seconds: storage("seconds"),
  iso: storage("iso")
};

function connection(field: Field){
  return (field.parent as Type.Class).connection as SQLiteConnection;
}

function affinity(field: Field){
  return connection(field)._storage(field);
}

function literal(field: Field, value: unknown){
  if (value === "NOW" || value === now)
    return `(${current(field, connection(field)["timestamps"])})`;

  if (value === null)
    return "NULL";

  const encoded = connection(field)._encode(field, field.set(value));

  return typeof encoded == "string"
    ? `'${encoded.replace(/'/g, "''")}'`
    : String(encoded);
}

function pretty(sql: string){
  try {
    return format(sql, { language: 'sqlite', keywordCase: "upper" })
      .replace(/ - > > /g, " ->> ")
      .replace(/`([a-zA-Z][a-zA-Z0-9_]*)`/g, "$1");
  }
  catch {
    return sql;
  }
}