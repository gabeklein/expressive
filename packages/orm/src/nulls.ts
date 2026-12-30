import type { Connection } from './Connection';
import { configure, Field } from './Field';
import { num } from './fields';
import { Query } from './query/Query';
import { DataField } from './query/Value';
import type { Type } from './Type';

type Order = "asc" | "desc";

const KNOWN = new WeakMap<object, Map<Order, boolean>>();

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

async function compare(type: Type.Class, filter: Type.Constraint[], key: string, op: Order) {
  if (type.fields.get("id")!.parts)
    return;

  const ids: unknown[] = [];

  for (const kind of ["IS NULL", "IS NOT NULL"])
    for (const { id } of await type["fetch"]([...filter, [key, kind, undefined]], 1))
      ids.push(id);

  if (ids.length == 2) {
    const rows = await type["fetch"]([["id", "IN", ids], [key, op, undefined]]) as Record<string, any>[];
    return split(rows.map(row => row[key]));
  }
}

/**
 * Whether the connection sorts missing values before others, by order - `undefined` when it can't tell.
 *
 * Asks for two in-memory rows in order, else for two stored ones - a single select, which writes elsewhere can't mislead.
 * What stored rows tell holds for their class only, as a `Remote` may reach a database per class.
 */
async function nullsFirst(type: Type.Class, filter: Type.Constraint[], key: string, op: Order) {
  const { connection } = type;

  for (const source of [connection, type]) {
    const known = KNOWN.get(source)?.get(op);

    if (known !== undefined)
      return known;
  }

  for (const source of [connection, type]) {
    const first = source === type ? await compare(type, filter, key, op) : await sample(connection, op);

    if (first !== undefined) {
      KNOWN.set(source, new Map(KNOWN.get(source)).set(op, first));
      return first;
    }
  }
}

export { nullsFirst };
