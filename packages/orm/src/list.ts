import { Model } from '@expressive/mvc';
import { event, listener, observer, touch } from '@expressive/mvc/observable';

import type { Type } from './Type';
import { known, Where, whole } from './where';

type Order = [key: string, op: string];

/** What a list reads and writes through - a class's own statics on a server, its requests on a page. */
interface Source<T extends Type = any> {
  name: string;
  /** Resolves once `order` and `related` can answer. */
  ready?(): Promise<unknown>;
  load(where: Type.Filter<T>, limit?: number): Promise<T[]>;
  one(where: Type.Filter<T>, expect?: boolean): Promise<T | undefined>;
  count(where: Type.Filter<T>): Promise<number>;
  query(where: Type.Filter<T>, limit?: number, from?: Type.Columns<T>): unknown;
  /** Write a row and give its entity - nothing where the caller may not read it. */
  insert(values: object): Promise<T | undefined>;
  /** Every order a read of `where` has, first to last. */
  order(where: Type.Filter<T>, limit?: number): Order[];
  /** Whether a property is a relation - throws for one a filter can't name. */
  related(key: string): boolean;
  /** Counts writes, so a read one overtook is made again. */
  written(): number;
}

const FRESH = 1000;

const plain = (value: unknown) =>
  value !== null && !Array.isArray(value) && !(value instanceof Where && (value.op != "=" || value.skip));

function narrow(own: Type.Filter<any> = {}, more?: Type.Filter<any>): Record<string, any> {
  const merged = new Map<string, any>(Object.entries(more || {}));

  for (const key of Object.keys(own)) {
    const value = own[key];
    const extra = merged.get(key);

    merged.set(key, value === undefined ? extra : extra === undefined || plain(value) ? value : [value, extra].flat());
  }

  return Object.fromEntries(merged);
}

function equalities(source: Source, where: Type.Filter<any>){
  const filled: Record<string, unknown> = {};

  for (const key of Object.keys(where)) {
    const related = source.related(key);
    let value = where[key] as unknown;

    if (value === undefined || !plain(value))
      continue;

    if (value instanceof Where)
      value = value.value;

    if (!related || value instanceof Model || typeof value != "object" || (value as { id?: unknown }).id != null)
      filled[key] = value;
  }

  return filled;
}

const identity = (value: unknown) =>
  value instanceof Date ? value.getTime() :
  value instanceof Object && "id" in value ? value.id :
  value;

function filled(source: Source, where: Type.Filter<any>, data: Record<string, any>){
  const fixed = equalities(source, where);

  for (const key in fixed)
    if (data[key] !== undefined && identity(data[key]) !== identity(fixed[key]))
      throw new Error(`${source.name}.insert() was given ${key}, which its filter sets to another value.`);

  return { ...data, ...fixed };
}

class Entities<T> extends Array<T> {
  static get [Symbol.species](){
    return Array;
  }
}

const FOLLOWED = new FinalizationRegistry<Map<Model, () => unknown>>(stops => stops.forEach(stop => stop()));

function given({ name }: { name: string }, where: unknown): Type.Filter<any> {
  if (where === true)
    return {};

  if (!where)
    throw new Error(`${name}.where() needs a filter - pass true for every row.`);

  return where as Type.Filter<any>;
}

function shifted(list: unknown[], from: number){
  for (let index = from; index <= list.length; index++)
    event(list, String(index));

  event(list, "length");
}

function follow(held: WeakRef<Model[]>, item: Model){
  return listener(item, key => {
    const list = held.deref();

    if (!list)
      return null;

    const index = list.indexOf(item);

    if (key === null) {
      list.splice(index, 1);
      shifted(list, index);
    }
    else if (typeof key == "string")
      event(list, String(index));
  });
}

function compare(a: any, b: any){
  return a == null || b == null ? +(a == null) - +(b == null) : a < b ? -1 : +(a > b);
}

/** Where the order a list was read in puts `item` - beside its equals, first when there is none. */
function position(order: Order[], list: Type[], item: Type){
  const row: Record<string, any> = item.columns;

  const index = list.findIndex(({ columns }: { columns: Record<string, any> }) => {
    for (const [key, op] of order) {
      const sign = compare(row[key], columns[key]);

      if (sign)
        return sign < 0 == (op == "asc");
    }

    return !order.length || order[0][1] == "desc";
  });

  return index < 0 ? list.length : index;
}

function held<T extends Type>(source: Source<T>, where: Type.Filter<T>, limit?: number, renews?: boolean): Type.List<T, any> & PromiseLike<Type.List<T, any>> {
  const list = new Entities<T>();
  const weak = new WeakRef<Model[]>(list);
  const stops = new Map<Model, () => unknown>();
  let ready = false;
  let loaded = 0;
  let due = false;
  let renewing = false;
  let pending: Promise<unknown> | undefined;
  let failed: { error: unknown, at: number } | undefined;

  const add = (item: T, index: number) => {
    list.splice(index, 0, item);
    stops.set(item, follow(weak, item));
  };

  const signal = (key: string) => {
    try {
      event(list, key);
    }
    catch (error) {
      console.error(error);
    }
  };

  const renew = () => {
    renewing = true;
    pending = (async () => {
      let items: T[];
      let mark: number;

      do {
        mark = source.written();
        items = await source.load(where, limit);
      }
      while (mark != source.written());

      const before = [...list];
      const found = new Set(items);

      for (const item of before)
        if (!found.has(item)) {
          stops.get(item)!();
          stops.delete(item);
        }

      list.length = 0;

      for (const item of items)
        if (stops.has(item))
          list.push(item);
        else
          add(item, list.length);

      if (before.length != items.length || items.some((item, index) => before[index] !== item)) {
        for (let index = Math.max(before.length, items.length); index--;)
          signal(String(index));

        signal("length");
      }
    })().catch(() => {
      const size = list.length;

      stops.forEach(stop => stop());
      stops.clear();
      list.length = 0;
      ready = false;
      pending = undefined;

      for (let index = size; index--;)
        signal(String(index));

      signal("length");
    }).finally(() => {
      renewing = false;
    });
  };

  const load = () => {
    if (!pending) {
      pending = source.load(where, limit).then(items => {
        items.forEach(add);
        ready = true;
        loaded = Date.now();
        failed = undefined;
        return proxy;
      }, error => {
        pending = undefined;
        failed = { error, at: Date.now() };
        throw error;
      });
      pending.catch(() => {});
    }

    return pending;
  };

  Object.defineProperties(list, {
    where: {
      value: (more: unknown, max = limit) => held(source, narrow(where, given(source, more)) as Type.Filter<T>, max)
    },
    query: {
      value: (more?: Type.Filter<T>, max = limit, from?: Type.Columns<T>) =>
        source.query(narrow(where, more) as Type.Filter<T>, max, from)
    },
    one: {
      value: async (more?: Type.Filter<T> | false, expect?: boolean) => {
        whole(source.name, more || undefined);

        return source.one(narrow(known(where), more || undefined) as Type.Filter<T>, more !== false && expect);
      }
    },
    count: {
      value: (more?: Type.Filter<T>) => source.count(narrow(where, more) as Type.Filter<T>)
    },
    insert: {
      value: async (entry: T | object) => {
        await source.ready?.();

        const item = entry instanceof Model ? entry : await source.insert(filled(source, where, entry));

        await Promise.allSettled([pending]);

        if (item && ready && !list.includes(item)) {
          const index = position(source.order(where, limit), list, item);

          add(item, index);
          shifted(list, index);
        }

        return item;
      }
    }
  });

  const { listeners } = observer(list, true);

  if (renews)
    listeners.set = function(key, value){
      due ||= !this.size;
      return Map.prototype.set.call(this, key, value);
    };

  FOLLOWED.register(list, stops);

  const proxy: any = new Proxy(list, {
    get(target, key, receiver){
      if (key == "then")
        return ready ? undefined : (done: any, failed: any) => load().then(done, failed);

      if (key == "length" || typeof key == "string" && /^\d+$/.test(key)) {
        if (!ready)
          throw failed && Date.now() - failed.at < FRESH ? failed.error : load();

        if (due && listeners.size) {
          due = false;

          if (!renewing && Date.now() - loaded >= FRESH)
            renew();
        }
      }

      const value = Reflect.get(target, key, receiver);

      return typeof key == "symbol" ? value : touch(receiver, key, value);
    }
  });

  return proxy;
}

export { given, held, narrow };
export type { Order, Source };
