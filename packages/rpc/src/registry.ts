/** An error reply's body, RFC 9457 - `type` names the error's class, and its own fields ride beside. */
export interface Problem {
  type?: string;
  status?: number;
  detail?: string;
  [field: string]: unknown;
}

export function registry(known: Record<string, new (message: string) => Error> = {}) {
  const classes = new Map(Object.entries(known));
  const given = new Set(classes.keys());

  function add(more: Record<string, new (message: string) => Error>) {
    for (const [id, Type] of Object.entries(more)) {
      classes.set(id, Type);
      given.add(id);
    }
  }

  function define(id: string, name: string, parent?: string, root: new (message: string) => Error = Error): ErrorConstructor {
    if (given.has(id)) return classes.get(id) as ErrorConstructor;

    const Base = (parent !== undefined && classes.get(parent)) || root;
    const named = { [name]: class extends Base {} };
    const Type = named[name] as ErrorConstructor;

    Type.prototype.name = name;
    classes.set(id, Type);

    return Type;
  }

  function rebuild({ type, detail, stack, ...fields }: Problem): Error {
    const Type = classes.get(type!) ?? Error;

    const error = new Type(detail!);

    for (const [key, value] of Object.entries(fields))
      Object.defineProperty(error, key, { value, enumerable: true, writable: true, configurable: true });

    return error;
  }

  return { add, define, rebuild };
}
