import type { Env } from "@expressive/rpc";

/** `bound`'s live values, then `files` - `@expressive/env`'s view of `process.env` over the `.env` files - then `bound`'s strings. Read-only. */
export function layered(files: object, bound: object = {}): Env {
  const read = files as Record<string, unknown>;

  return new Proxy(bound as Env, {
    get: (_, key) => {
      const own = bound[key as never];

      return typeof own == "string" || own === undefined ? (typeof key == "string" && key in read ? read[key] : own) : own;
    },
    has: (_, key) => key in bound || key in read,
    set: () => false,
    deleteProperty: () => false,
    defineProperty: () => false,
  });
}
