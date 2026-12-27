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
 * Given to a class's static `serve` after its body, for this repo's own packages - whether the request already passed every gate before another served class.
 *
 * True for a class beside the call in its module. Otherwise false for a class not served at one address, one behind a gate the call is not behind, and one below a path param the call's folder does not share.
 * Runs no gate.
 */
export type Passed = (type: Function) => Promise<boolean>;

interface Held {
  type: Function;
  answer(body: unknown, passed?: Passed): unknown;
}

const HELD = new WeakMap<Function, Held>();
const ADDRESS = new WeakMap<Function, string | undefined>();

/** The class a call from `serve` answers for, and its answer given a `passed`. */
export const heldBy = (call: Function) => HELD.get(call);

/** The one address `type` is served at - none for a class served at two. */
export const servedAt = (type: Function) => ADDRESS.get(type);

/**
 * The call answering each remote class's stand-in, by the address the class is served at.
 *
 * Each `send` of a stand-in reaches its class's static `serve(body)`, called on that class.
 * Throws if a class has no static `serve`.
 */
export function serve(classes: Record<string, unknown>): Record<string, (body: unknown) => unknown> {
  const served: Record<string, (body: unknown) => unknown> = {};

  for (const [address, cls] of Object.entries(classes)) {
    const { serve } = (cls ?? {}) as { serve?: unknown };

    if (typeof serve != "function")
      throw new Error(`${address}: ${address.slice(address.lastIndexOf("/") + 1)} has no static serve() - the package its base is from must define one to answer its rpc-runtime.`);

    const type = cls as Function;
    const answer = (body: unknown, passed?: Passed) => serve.call(type, body, passed);
    const call = (body: unknown) => answer(body);

    HELD.set(call, { type, answer });

    ADDRESS.set(type, ADDRESS.has(type) && ADDRESS.get(type) !== address ? undefined : address);

    served[address] = call;
  }

  return served;
}
