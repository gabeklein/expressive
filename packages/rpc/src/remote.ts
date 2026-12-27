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

function setup(run: () => unknown, label: string): (...args: unknown[]) => unknown {
  let answer: unknown;

  try {
    answer = outside(run);
  } catch (cause) {
    throw new Error(`${label} threw - ${cause instanceof Error ? cause.message : cause}`, { cause });
  }

  if (typeof answer == "function") return answer as () => unknown;
  if (!(answer instanceof Promise)) throw new Error(`${label} must return the function answering its requests.`);

  answer.catch(() => {});
  throw new Error(`${label} is async - return the function itself, and await inside it.`);
}

/**
 * Given after its body to the function a class's static `server` returned, for this repo's own packages - whether the request already passed every gate before another served class.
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

/** The class a call from `serverOf` answers for, and its answer given a `passed`. */
export const heldBy = (call: Function) => HELD.get(call);

/** The one address `type` is served at - none for a class served at two. */
export const servedAt = (type: Function) => ADDRESS.get(type);

/**
 * The call answering each remote class's stand-in, by the address the class is served at.
 *
 * Calls a class's static `server({ address, name })` once an address, on that class and in no request - the function it returns answers every `send`.
 * Throws if a class has no static `server`, or one that throws or returns no function.
 */
export function serverOf(classes: Record<string, unknown>): Record<string, (body: unknown) => unknown> {
  const served: Record<string, (body: unknown) => unknown> = {};

  for (const [address, cls] of Object.entries(classes)) {
    const name = address.slice(address.lastIndexOf("/") + 1);
    const type = cls as (Function & { server?: Server }) | undefined;

    if (typeof type?.server != "function")
      throw new Error(`${address}: ${name} has no static server() - the package its base is from must define one to answer its rpc-runtime.`);

    const { server } = type;
    const kept = KEPT.get(type) ?? KEPT.set(type, new Map()).get(type)!;

    if (kept.get(address)?.server === server) {
      served[address] = kept.get(address)!.call;
      continue;
    }

    const answer = setup(() => server.call(type, { address, name }), `${address}: ${name}'s static server()`);

    const call = (body: unknown) => answer(body);

    HELD.set(call, { type, answer: answer as Held["answer"] });
    ADDRESS.set(type, ADDRESS.has(type) && ADDRESS.get(type) !== address ? undefined : address);
    kept.set(address, { server, call });
    served[address] = call;
  }

  return served;
}
