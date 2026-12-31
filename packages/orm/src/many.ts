import { def } from "@expressive/mvc";

import { getRelated } from "./one";
import { held, narrow } from "./list";
import Type, { type Fills, source } from "./Type";

type Related<T> = {
  [K in Exclude<keyof T, keyof Type>]-?: T[K] extends Type | undefined ? K : never;
}[Exclude<keyof T, keyof Type>];

interface Relation {
  type: Type.Class<any>;
  field?: string;
  where?: Type.Filter<any>;
}

/** The `many()` fields of each class, by property - known once its `fields` are. */
const MANY = new WeakMap<Function, Map<string, Relation>>();

/**
 * A `many()` field - the `Type.List` of the entities relating to this one, loaded on first use.
 *
 * Awaitable until loaded, resolving the list itself.
 */
interface Many<T extends Type, K extends PropertyKey> extends Type.List<T, K>, PromiseLike<Type.List<T, K>> {
  /** @deprecated Await the relation, or `where()` on it, for its entities. */
  load(where?: Type.Filter<T>, limit?: number, offset?: number): Promise<T[]>;
}

/**
 * The entities of another class that relate to this one - a list kept for the entity's life.
 *
 * Finds the `one()` on `Class` pointing here; name it with `field` when there is more than one.
 * Not a column - nothing is selected until the list is awaited or read. `where`, `query`, `one` and `count` read without loading it; `insert()` fills the relation.
 *
 * @example
 * posts = many(Post);
 */
function many<T extends Type, K extends keyof T = Related<T>>(Class: Type.Class<T>, field?: K): Many<T, K>;
/**
 * The related entities a filter narrows and orders - the list, and everything read through it.
 *
 * `insert()` fills the filter's plain values beside the relation.
 *
 * @example
 * posts = many(Post, { id: asc() });
 */
function many<T extends Type, F extends Type.Filter<T>, K extends keyof T = Related<T>>(Class: Type.Class<T>, where: F & Type.Filter<T>): Many<T, K | Fills<F>>;
/** The related entities through a named relation, narrowed and ordered by a filter. */
function many<T extends Type, F extends Type.Filter<T>, K extends keyof T = Related<T>>(Class: Type.Class<T>, field: K, where: F & Type.Filter<T>): Many<T, K | Fills<F>>;
function many<T extends Type>(Class: Type.Class<T>, field?: PropertyKey | Type.Filter<T>, where?: Type.Filter<T>){
  if (typeof field == "object") {
    where = field;
    field = undefined;
  }

  const relation: Relation = { type: Class, field: field as string, where };

  return def((key, subject: Type) => {
    const parent = subject.constructor as typeof Type;
    let handle: Many<T, any> | undefined;

    MANY.set(parent, (MANY.get(parent) || new Map()).set(key, relation));

    return {
      enumerable: false,
      set: false,
      get() {
        if (handle)
          return handle;

        const fk = pointer(relation, parent);
        const scope = narrow({ [fk]: subject.id }, where);
        const list = held(source(Class), scope, undefined, true) as unknown as Many<T, any>;

        Object.defineProperty(list, "load", {
          value: (more?: Type.Filter<T>, limit?: number, offset?: number) =>
            (Class.load as Function).call(Class, narrow(scope, more), limit, offset)
        });

        return handle = list;
      }
    };
  });
}

function relations(type: Type.Class){
  void type.fields;

  return [...MANY.get(type) || []];
}

/** The property of the related class that points back to `parent`. */
function pointer({ type, field }: Relation, parent: Type.Class){
  const { fields } = type;
  const key = String(field || getRelated(type, parent));

  if (!fields.has(key))
    throw new Error(`Field ${key} does not exist on ${type.name}`);

  return key;
}

export { many, pointer, relations };
export type { Many };
