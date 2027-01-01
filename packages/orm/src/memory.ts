import { Connection, tabled } from './Connection';
import { columns, Field, identify, match as constraints, present } from './Field';
import type { Builder } from './query/Builder';
import { evaluate, match, NULL, sort } from './query/evaluate';
import type { Query } from './query/Query';
import { now } from './query/Value';
import type { Type } from './Type';
import { persist } from './persist';

type Row = evaluate.Row;

type Table = Memory.Table;

declare namespace Memory {
  /** One table as an adapter stores it. */
  interface Table {
    /** Every row, keyed by column. */
    rows: Row[];
    /** The id the next insert takes. */
    next: number;
  }

  /** Tables by name. */
  type Snapshot = Record<string, Table>;

  /** Where a persisted `Memory` loads from and saves to. */
  interface Adapter {
    /**
     * Returns every stored table, or nothing for an empty store.
     *
     * Runs once, when the connection is created. Every statement waits for it; if it throws, every statement rejects with its error.
     */
    load(): Snapshot | undefined | Promise<Snapshot | undefined>;
    /**
     * Stores the tables that changed since the last save, as copies.
     *
     * Called a macrotask after a write, once per batch, one call at a time, and only for committed transactions.
     * A failed save logs to `console.error` and retries with the next write; `close()` rethrows it.
     */
    save(changes: Snapshot): void | Promise<void>;
  }
}

const KEYS = new WeakMap<Row[], Set<string>>();

function unsafe(type: Query.Table, types = [type]) {
  const keyed = types.map(({ name }) => name || "User").join(", ");

  return new Error(`${type.name || "A class"} can't name its table in a Memory that saves its rows - a minified build renames classes, and the next would not find them. Bind it by key: Memory.new({ ${keyed} }, source), or give it \`static table\`.`);
}

function key(type: Query.Table) {
  return type.fields.get("id")!;
}

function named({ schema, table }: Query.Table) {
  return schema ? `${schema}.${table}` : table;
}

function matches(primary: Field, id: unknown) {
  const where = constraints(primary, id);

  return (row: Row) => where.every(([column, , value]) => row[column] === value);
}

/**
 * A connection keeping rows in arrays - for tests, prototypes, and small apps.
 *
 * Runs `Query` except raw SQL templates, supports `transaction`, and reports every write to live rows.
 * `isLike` is case-sensitive, unlike SQLite's.
 *
 * @example
 * const db = Memory.new([User, Post]);
 */
class Memory extends Connection {
  _tables = new Map<string, Table>();
  _listeners = new Set<(change: Connection.Change) => void>();
  _source?: string | Memory.Adapter;
  _from?: Memory;
  _persist?: Memory.Adapter;
  _ready?: Promise<void>;
  _saving?: Promise<void>;
  _dirty = new Set<string>();
  _filled = new Set<Query.Table>();

  /**
   * Binds each class and, given a `source`, loads its tables and saves them as they change.
   *
   * A string is a JSON file path on Bun, Node 20.16+ or 22.3+, and Deno, and an IndexedDB database name in a browser.
   * Every statement waits for the load; `close()` waits for the last save and throws if it failed.
   * With a `source`, a class needs a key or its own `static table`, and throws here or on first use otherwise - a minified build renames classes, and the next would not find their rows.
   *
   * @example
   * const db = Memory.new({ User, Post }, "notes");
   */
  constructor(using?: Connection.Types, source?: string | Memory.Adapter){
    const unnamed = source && Array.isArray(using) && using.find(type => !tabled(type));

    if (unnamed)
      throw unsafe(unnamed, using as Query.Table[]);

    super(using);

    this._source = source;

    if (source)
      this._open();
  }

  _named(type: Query.Table) {
    if (this._source)
      throw unsafe(type);
  }

  _hand() {
    return (to: Memory) => {
      if (to._source !== this._source)
        return;

      to._from = this;

      if (!to._ready)
        to._open();
    };
  }

  _open() {
    this._ready = this._after ? this._after.then(() => this._load()) : this._load();
    this._ready.catch(() => {});
  }

  _table(name: string) {
    let table = this._tables.get(name);

    if (!table)
      this._tables.set(name, table = { rows: [], next: 1 });

    return table;
  }

  _key(name: string) {
    for (const type of this._types())
      if (named(type) === name)
        return key(type);

    return new Field("id");
  }

  async _load() {
    const { _from, _source } = this;

    this._from = undefined;

    if (_from && (_from._persist || !_source)) {
      this._tables = _from._tables;
      this._persist = _from._persist;
      this._dirty = _from._dirty;
      return;
    }

    const adapter = typeof _source == "string" ? persist(_source) : _source!;
    const snapshot = await adapter.load();

    for (const name in snapshot) {
      const { rows, next } = snapshot[name];
      this._tables.set(name, { rows: rows.map(row => ({ ...row })), next });
    }

    this._persist = adapter;
  }

  /**
   * Gives rows from before a column was declared its fallback, once for each class - one may join at any statement.
   *
   * Only the statement starting it waits, as a field's `set` may read this connection.
   */
  async _fill() {
    const joined = Array.from(this.using).filter(type => !this._filled.has(type));

    await Promise.all(joined.map(type => this._supply(type)));
  }

  async _supply(type: Query.Table) {
    const name = named(type);
    const rows = this._tables.get(name)?.rows || [];

    this._filled.add(type);

    try {
      for (const field of type.fields.values()) {
        const { absent, column, fallback } = field;
        const lacking = absent || fallback === undefined ? [] : rows.filter(row => !(column in row));

        for (const row of lacking) {
          const value = field.set(present(fallback === "NOW" ? now : fallback));

          row[column] = value instanceof Promise ? await value : value;
        }

        if (lacking.length)
          this._save(name);
      }
    }
    catch (error) {
      this._filled.delete(type);
      throw error;
    }
  }

  _save(name: string) {
    if (!this._persist)
      return;

    this._dirty.add(name);
    this._flush().catch(error => console.error(error));
  }

  _flush() {
    return this._saving ||= this._write();
  }

  async _write() {
    try {
      while (this._dirty.size) {
        await new Promise(resolve => setTimeout(resolve));

        const release = await this.lock();
        const changes: Memory.Snapshot = {};

        for (const name of this._dirty) {
          const { rows, next } = this._table(name);
          changes[name] = { rows: rows.map(row => ({ ...row })), next };
        }

        this._dirty.clear();
        release();

        try {
          await this._persist!.save(changes);
        }
        catch (error) {
          for (const name in changes)
            this._dirty.add(name);

          throw error;
        }
      }
    }
    finally {
      this._saving = undefined;
    }
  }

  /**
   * Deletes every row and restarts ids, as between tests.
   *
   * Entities loaded through the connection are destroyed and live rows hear each delete. Inside a transaction, a rollback restores the rows.
   */
  async clear() {
    await this.idle();

    for (const [name, table] of this._tables) {
      const primary = this._key(name);
      const { rows } = table;

      table.rows = [];
      table.next = 1;

      for (const row of rows)
        this._notify(name, "delete", identify(primary, row));
    }
  }

  async close() {
    if (this._persist && this._journal())
      throw new Error("Cannot close a connection inside its own transaction.");

    try {
      await this._ready?.catch(() => {});

      if (this._persist) {
        (await this.lock())();
        await this._flush();
      }
    }
    finally {
      await super.close();
    }
  }

  protected async idle() {
    await this._ready;
    await this._fill();
    await super.idle();
  }

  _notify(table: string, op: Connection.Change["op"], id: Connection.Key, row?: Row) {
    const change: Connection.Change = row ? { table, op, id, row: { ...row } } : { table, op, id };
    const emit = () => {
      this._save(table);
      this._listeners.forEach(listener => listener(change));
    };
    const journal = this._journal();

    if (journal)
      journal.done.push(emit);
    else
      emit();
  }

  _add(name: string, data: Row, primary = this._key(name)) {
    const into = this._table(name);
    const row = primary.parts ? structuredClone(data) : { [primary.column]: into.next, ...structuredClone(data) };
    const id = identify(primary, row);
    const held = JSON.stringify(id);
    let keys = KEYS.get(into.rows);

    if (!keys)
      KEYS.set(into.rows, keys = new Set(into.rows.map(row => JSON.stringify(identify(primary, row)))));

    if (keys.has(held))
      throw new Error(`${name} already has a row with id ${held}.`);

    keys.add(held);

    if (typeof id == "number")
      into.next = Math.max(into.next, id + 1);

    into.rows.push(row);
    this._notify(name, "insert", id, row);

    return row;
  }

  _rekey(name: string, assign: Row, primary = this._key(name)) {
    if (columns(primary).some(column => column in assign))
      KEYS.delete(this._table(name).rows);
  }

  async select(name: string, constraints: Type.Constraint[], limit?: number, offset = 0) {
    await this.idle();

    const order: [(row: Row) => unknown, number][] = [];
    let rows = this._table(name).rows;

    const holds = (row: Row, [field, op, value]: Type.Constraint): boolean => (
      op === 'OR' ? (value as Type.Constraint[][]).some(list => list.every(item => holds(row, item))) :
      op in NULL ? NULL[op](row[field]) :
      match(op, row[field], value)
    );

    for (const constraint of constraints) {
      const [field, op] = constraint;

      if (op === 'asc' || op === 'desc')
        order.push([row => row[field], op === 'asc' ? 1 : -1]);
      else
        rows = rows.filter(row => holds(row, constraint));
    }

    return sort(rows, order)
      .slice(offset, limit ? offset + limit : undefined)
      .map(row => structuredClone(row));
  }

  async insert(name: string, data: Row, returns?: boolean, conflict?: Connection.Conflict) {
    await this.idle();

    const existing = conflict && this._table(name).rows.find(row => (
      conflict.on.every(column => match("=", row[column], data[column]))
    ));

    let row = existing;

    if (!existing)
      row = this._add(name, data);
    else if (conflict!.update) {
      const assign: Row = { ...conflict!.set };

      for (const column of conflict!.update)
        assign[column] = data[column] ?? null;

      Object.assign(existing, assign);
      this._rekey(name, assign);
      this._notify(name, "update", identify(this._key(name), existing), assign);
    }
    else
      return;

    if (returns)
      return structuredClone(row);
  }

  async update(name: string, id: Connection.Key, data: Row) {
    await this.idle();

    const test = matches(this._key(name), id);

    this._rekey(name, data);

    for (const row of this._table(name).rows)
      if (test(row)) {
        Object.assign(row, structuredClone(data));
        this._notify(name, "update", id, data);
      }
  }

  async remove(name: string, id: Connection.Key) {
    await this.idle();

    const test = matches(this._key(name), id);
    const into = this._table(name);

    into.rows = into.rows.filter(row => !test(row));
    this._notify(name, "delete", id);
  }

  subscribe(listener: (change: Connection.Change) => void) {
    this._listeners.add(listener);

    return () => {
      this._listeners.delete(listener);
    };
  }

  _store: evaluate.Store = {
    rows: table => this._table(table.name).rows,
    insert: (table, row) => this._add(table.name, row, key(table.type)),
    update: (table, row, assign) => {
      Object.assign(row, assign);
      this._rekey(table.name, assign, key(table.type));
      this._notify(table.name, "update", identify(key(table.type), row), assign);
    },
    delete: (table, rows) => {
      const store = this._table(table.name);
      const removed = new Set(rows);

      store.rows = store.rows.filter(row => !removed.has(row));
      rows.forEach(row => this._notify(table.name, "delete", identify(key(table.type), row)));
    }
  };

  prepare(query: Builder): Builder.Statement {
    const run = async (params?: unknown[]) => {
      await this.idle();
      return evaluate(this._store, query, params!);
    };

    return {
      all: async (params) => (await run(params)).rows!,
      run: async (params) => (await run(params)).count,
      toString: () => String(query)
    };
  }

  protected async transact<T>(fn: () => Promise<T>): Promise<T> {
    await this._ready;

    const saved = new Map(Array.from(this._tables, ([name, { rows, next }]) => (
      [name, { rows: rows.map(row => ({ ...row })), next }]
    )));

    try {
      return await fn();
    }
    catch (error) {
      this._tables = saved;
      this._filled.clear();
      throw error;
    }
  }
}

/**
 * An in-memory connection, assigned to a class rather than binding it.
 *
 * @deprecated Use `Memory.new(types)`.
 */
function memory(): Connection {
  return Memory.new();
}

export { Memory, memory };
