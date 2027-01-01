import type { PGlite, PGliteOptions } from '@electric-sql/pglite';
import type { Connection } from '@expressive/sql';

import { PostgresConnection } from './PostgresConnection';

const DATE = 1082;

export class PGLiteConnection extends PostgresConnection {
  protected declare engine: Promise<PGlite>;
  dataDir?: string;

  private owned = false;

  #memory: boolean;
  #held = false;
  #from?: () => Promise<PGlite>;

  /**
   * Bind `using` to PGlite. Construct with `PGLiteConnection.new`.
   *
   * `arg2` is a data directory, in memory when omitted, or a `PGlite` - `close()` leaves a given one open.
   * `config` is `PGliteOptions` for a PGlite it opens, plus `live` - `{ live: false }` turns off live rows.
   */
  constructor(using: Connection.Types, arg2?: string | PGlite, config: PGliteOptions & PostgresConnection.Options = {}) {
    const { live, ...options } = config;

    super(using, { live });

    if (arg2 && typeof arg2 == "object")
      this._client = arg2;

    this.#memory = !arg2 || typeof arg2 == "string" && arg2.startsWith("memory:");

    this.engine = new Promise((resolve, reject) => {
      Promise.all([import('@electric-sql/pglite'), this._after]).then(([{ PGlite }]) => {
        if(arg2 instanceof PGlite) {
          resolve(arg2);
          this.dataDir = arg2.dataDir || ":memory:";
        }
        else {
          this.owned = true;
          this.dataDir = arg2 as string;
          resolve(new PGlite(this.dataDir, options));
        }
      }).catch(err => {
        reject(new Error(`Failed to load PGlite: ${err.message}`));
      });
    });
  }

  _admit(client: object){
    if (typeof (client as PGlite).query != "function" || typeof (client as PGlite).exec != "function")
      throw new TypeError("PGLiteConnection runs a session on a PGlite - this has no query() and exec().");
  }

  async #lent(){
    const engine = await (this._lent() as PGlite | undefined || this.engine);

    this._lent();
    return engine;
  }

  async query(sql: string, params?: any[]) {
    return (await this.#lent()).query(sql, params, { parsers: { [DATE]: (value: string) => value } });
  }

  async exec(sql: string): Promise<void> {
    await (await this.#lent()).exec(sql);
  }

  protected async transact<T>(fn: () => Promise<T>): Promise<T> {
    const engine = await this.#lent();

    await engine.exec("BEGIN");

    try {
      const result = await fn();

      await engine.exec("COMMIT");

      return result;
    }
    catch (error) {
      await engine.exec("ROLLBACK");
      throw error;
    }
  }

  protected async listen(channel: string, callback: (payload: string) => void) {
    return (await this.engine).listen(channel, callback);
  }

  _hand(): ((to: any) => void) | undefined {
    if (!this.#memory)
      return;

    this.#held = true;

    return (to: PGLiteConnection) => {
      if (to.#memory)
        to.#from = () => this.#from ? this.#from() : this.engine;
    };
  }

  /** Copies the rows of the in-memory database this one replaces - all of them, or none where the tables no longer take them. */
  async _restore(){
    if (!this.#from)
      return;

    const from = await this.#from();
    const db = await this.engine;

    try {
      await db.exec("BEGIN");

      const links = (await db.query<{ link: string }>(`SELECT format('ALTER TABLE %s ALTER CONSTRAINT %I', conrelid::regclass, conname) AS link FROM pg_constraint WHERE contype = 'f'`)).rows;

      for (const { link } of links)
        await db.exec(`${link} DEFERRABLE INITIALLY DEFERRED`);

      for (const type of this.using) {
        const table = `"${type.table}"`;
        const { rows: [{ found }] } = await from.query<{ found?: string }>("SELECT to_regclass($1) AS found", [table]);

        if (!found)
          continue;

        const { rows: [{ data }] } = await from.query<{ data?: string }>(`SELECT json_agg(t)::text AS data FROM ${table} t`);
        const held = (await from.query(`SELECT * FROM ${table} LIMIT 0`)).fields.map(({ name }) => name);
        const fields = Array.from(type.fields.values()).filter(({ column }) => held.includes(column));
        const names = fields.map(({ column }) => `"${column}"`).join(", ");

        await db.query(`INSERT INTO ${table} (${names}) SELECT ${names} FROM json_populate_recordset(null::${table}, $1::text::json)`, [data]);

        for (const { column, increment } of fields)
          if (increment) {
            const { rows: [{ last }] } = await from.query<{ last?: string }>("SELECT pg_sequence_last_value(pg_get_serial_sequence($1, $2)::regclass)::text AS last", [table, column]);

            await db.query(`SELECT setval(pg_get_serial_sequence($1, $2), greatest($3::bigint, (SELECT max("${column}") FROM ${table})))`, [table, column, last]);
          }
      }

      await db.exec("SET CONSTRAINTS ALL IMMEDIATE");

      for (const { link } of links)
        await db.exec(`${link} NOT DEFERRABLE`);

      await db.exec("COMMIT");
    }
    catch (error) {
      await db.exec("ROLLBACK");
      console.warn(`${this.constructor.name} starts empty after an edit - its rows don't fit the tables: ${(error as Error).message}`);
    }

    this.#from = undefined;
    await Promise.allSettled([from.close()]);
  }

  async close(): Promise<void> {
    await super.close();

    const engine = await this.engine;

    if (this.owned && !this.#held)
      await engine.close();
  }
}