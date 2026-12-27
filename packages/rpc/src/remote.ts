import { outside } from "./context";

/** What a base class's static `client` gets, to make the class standing in for a server's - its static `server` gets the same less `send`. */
export interface Link {
  /** Where the class is served - its module path and export name. */
  address: string;
  /** The name the server's class is exported by. */
  name: string;
  /** Send `body` to the server's class through its folder's gates - resolves what the function its static `server` returned does. */
  send(body: unknown): Promise<unknown>;
}

type Server = (link: Omit<Link, "send">) => unknown;

const KEPT = new WeakMap<object, Map<string, { server: Server; call: (body: unknown) => unknown }>>();

/**
 * The call answering each remote class's stand-in, by the address the class is served at.
 *
 * Calls a class's static `server({ address, name })` once an address, on that class and in no request - the function it returns answers every `send`.
 * Throws if a class has no static `server`, or one returning no function.
 */
export function serverOf(classes: Record<string, unknown>): Record<string, (body: unknown) => unknown> {
  const served: Record<string, (body: unknown) => unknown> = {};

  for (const [address, cls] of Object.entries(classes)) {
    const name = address.slice(address.lastIndexOf("/") + 1);
    const type = cls as { server?: Server } | undefined;

    if (typeof type?.server != "function")
      throw new Error(`${address}: ${name} has no static server() - the package its base is from must define one to answer its rpc-runtime.`);

    const { server } = type;
    const kept = KEPT.get(type) ?? KEPT.set(type, new Map()).get(type)!;

    if (kept.get(address)?.server === server) {
      served[address] = kept.get(address)!.call;
      continue;
    }

    const answer = outside(() => server.call(type, { address, name }));

    if (typeof answer != "function") throw new Error(`${address}: ${name}'s static server() must return the function answering its requests.`);

    const call = (body: unknown) => answer(body);

    kept.set(address, { server, call });
    served[address] = call;
  }

  return served;
}
