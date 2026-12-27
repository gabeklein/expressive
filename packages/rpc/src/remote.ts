/** What a base class's static `remote` gets on the client, to make the class standing in for a server's. */
export interface Link {
  /** Where the class is served - its module path and export name. */
  address: string;
  /** The name the server's class is exported by. */
  name: string;
  /** Send `body` to the server's class through its folder's gates - resolves what its static `serve` returned. */
  send(body: unknown): Promise<unknown>;
}

/**
 * Given to a class's static `serve` - runs `run` inside the gates of another class the request names.
 *
 * Rejects when `type` is not served at one address, a path param of its folder is not the request's own, or its gates answer the request themselves.
 * A class behind the gates of the call being answered runs at once.
 * What the other gates add to the reply is dropped, as is what the call adds meanwhile - await each reach before the next.
 */
export type Reach = <T>(type: Function, run: () => T | Promise<T>) => Promise<T>;

interface Held {
  type: Function;
  answer(body: unknown, reach?: Reach): unknown;
}

const HELD = new WeakMap<Function, Held>();
const ADDRESS = new WeakMap<Function, string | undefined>();

/** The class a call from `serve` answers for, and its answer given a `reach`. */
export const heldBy = (call: Function) => HELD.get(call);

/** The one address `type` is served at - none for a class served at two. */
export const servedAt = (type: Function) => ADDRESS.get(type);

/**
 * The call answering each remote class's stand-in, by the address the class is served at.
 *
 * Each `send` of a stand-in reaches its class's static `serve(body, reach)`, called on that class.
 * Throws if a class has no static `serve`.
 */
export function serve(classes: Record<string, unknown>): Record<string, (body: unknown) => unknown> {
  const served: Record<string, (body: unknown) => unknown> = {};

  for (const [address, cls] of Object.entries(classes)) {
    const { serve } = (cls ?? {}) as { serve?: unknown };

    if (typeof serve != "function")
      throw new Error(`${address}: ${address.slice(address.lastIndexOf("/") + 1)} has no static serve() - the package its base is from must define one to answer its rpc-runtime.`);

    const type = cls as Function;
    const answer = (body: unknown, reach?: Reach) => serve.call(type, body, reach);
    const call = (body: unknown) => answer(body);

    HELD.set(call, { type, answer });

    ADDRESS.set(type, ADDRESS.has(type) && ADDRESS.get(type) !== address ? undefined : address);

    served[address] = call;
  }

  return served;
}
