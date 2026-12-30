import type { Connection } from './Connection';
import { configure, Field } from './Field';
import { num } from './fields';
import { Query } from './query/Query';
import { DataField } from './query/Value';
import type { Type } from './Type';

type Order = "asc" | "desc";

const KNOWN = new WeakMap<Type.Connection, WeakMap<object, Map<Order, boolean>>>();

function learned(connection: Type.Connection, source: object) {
  let sources = KNOWN.get(connection);

  if (!sources)
    KNOWN.set(connection, sources = new WeakMap());

  let known = sources.get(source);

  if (!known)
    sources.set(source, known = new Map());

  return known;
}

function split(rows: unknown[]) {
  const [a, b] = rows.map(value => value == null);
  return rows.length == 2 && a !== b ? a : undefined;
}

async function sample(connection: Type.Connection, op: Order) {
  if (!(connection as Connection).prepare)
    return;

  const field = configure(new Field("value"), [{ helper: num, datatype: "integer", nullable: true }]);

  try {
    return split(await Query(function(){
      const { value } = this.with([{ value: 1 }, { value: null }]) as unknown as { value: DataField };

      this.connection = connection;
      this.order.set(value as any, op);
      value.field = field;

      return value;
    }) as unknown[]);
  }
  catch {}
}

/**
 * Whether the connection sorts missing values before others, by order - `undefined` when it can't tell.
 *
 * Asks once for two in-memory rows in order. Where a driver takes none, only `compareNulls` tells.
 */
async function nullsFirst(type: Type.Class, op: Order) {
  const { connection } = type;
  const known = learned(connection, connection);
  let first = known.get(op) ?? learned(connection, type).get(op);

  if (first === undefined) {
    first = await sample(connection, op);

    if (first !== undefined)
      known.set(op, first);
  }

  return first;
}

/**
 * Tell where missing values sort by two stored rows - in a single select, which writes elsewhere can't mislead.
 *
 * Takes them from `seen`, else reads one. Holds for the class on its connection, as a `Remote` may reach a database per class.
 */
async function compareNulls(type: Type.Class, filter: Type.Constraint[], key: string, op: Order, seen: Record<string, any>[]) {
  if (type.fields.get("id")!.parts)
    return;

  const ids: unknown[] = [];

  for (const missing of [true, false]) {
    const op = missing ? "IS NULL" : "IS NOT NULL";
    const row = seen.find(row => (row[key] == null) == missing)
      || (await type["fetch"]([...filter, [key, op, undefined]], 1))[0];

    if (!row)
      return;

    ids.push(row.id);
  }

  const rows = await type["fetch"]([["id", "IN", ids], [key, op, undefined]]) as Record<string, any>[];
  const first = split(rows.map(row => row[key]));

  if (first !== undefined)
    learned(type.connection, type).set(op, first);

  return first;
}

export { compareNulls, nullsFirst, Order };
