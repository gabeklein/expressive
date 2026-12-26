/** What a base class's static `remote` gets on the client, to make the class standing in for a server's. */
export interface Link {
  /** Where the class is served - its module path and export name. */
  address: string;
  /** The name the server's class is exported by. */
  name: string;
  /** Send `body` to the server's class through its folder's gates - resolves what its static `serve` returned. */
  send(body: unknown): Promise<unknown>;
}

/** What the server answers with for its exported classes: calls for the stand-ins, and the error classes it throws. */
export interface Served {
  /** Each class with a static `serve`, by address, as the call answering what its stand-in sends. */
  calls: Record<string, (body: unknown) => unknown>;
  /** Each Error class without one, by the name it is exported by. */
  errors: Record<string, unknown>;
}

/**
 * The exported classes of server modules, by address, as the server answers for them.
 *
 * A class with a static `serve(body)` answers each value its stand-in sends. An Error class without one
 * is thrown to the client as itself. Any other class stays on the server.
 * Throws if two Error classes are exported by one name.
 */
export function serve(classes: Record<string, unknown>): Served {
  const served: Served = { calls: {}, errors: {} };
  const named = new Map<string, string>();

  for (const [address, cls] of Object.entries(classes)) {
    const { serve, prototype } = (cls ?? {}) as { serve?: unknown; prototype?: unknown };

    if (typeof serve == "function") served.calls[address] = (body: unknown) => serve.call(cls, body);
    else if (prototype instanceof Error) {
      const name = address.slice(address.lastIndexOf("/") + 1);
      const other = named.get(name);

      if (other) throw new Error(`${other} and ${address} both export an error class ${name} - rename one where it is exported.`);

      named.set(name, address);
      served.errors[name] = cls;
    }
  }

  return served;
}
