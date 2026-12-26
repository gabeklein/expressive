/** What a base class's static `remote` gets on the client, to make the class standing in for a server's. */
export interface Link {
  /** Where the class is served - its module path and export name. */
  address: string;
  /** The name the server's class is exported by. */
  name: string;
  /** Send `body` to the server's class through its folder's gates - resolves what its static `serve` returned. */
  send(body: unknown): Promise<unknown>;
}

/** The call answering each served class's stand-in, by address. */
export type Served = Record<string, (body: unknown) => unknown>;

/**
 * The classes server modules export from a package's `remote` entry, by address, as the calls answering their stand-ins.
 *
 * Each `send` of a stand-in reaches its class's static `serve(body)`, called on that class.
 * Throws if a class has no static `serve`.
 */
export function serve(classes: Record<string, unknown>): Served {
  const served: Served = {};

  for (const [address, cls] of Object.entries(classes)) {
    const { serve } = (cls ?? {}) as { serve?: unknown };

    if (typeof serve != "function")
      throw new Error(`${address}: ${address.slice(address.lastIndexOf("/") + 1)} has no static serve() - the package its base is from must define one to answer its remote entry.`);

    served[address] = (body: unknown) => serve.call(cls, body);
  }

  return served;
}
