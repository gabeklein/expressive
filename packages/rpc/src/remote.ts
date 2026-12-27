import { outside } from "./context";

/** The class a base's static `client` stands in for, and its static `server` answers for. */
export interface Link {
  /** Where the class is served - its module path, then its name in kebab case. */
  address: string;
  /** The name the server's class is exported by. */
  name: string;
}

/** Send `body` to the server's class through its folder's gates - resolves what the function its static `server` returned does. */
export type Send = (body: unknown) => Promise<unknown>;

type Server = (link: Link) => unknown;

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

/** The class a call from `serverFor` answers for, and its answer given a `passed`. */
export const heldBy = (call: Function) => HELD.get(call);

/** The one address `type` is served at - none for a class served at two. */
export const servedAt = (type: Function) => ADDRESS.get(type);

/**
 * The call answering each remote class's stand-in, by the address the class is served at - each class given under its name.
 *
 * Calls a class's static `server({ address, name })` once an address, on that class and in no request - the function it returns answers every `send`.
 * Throws if a class has no static `server`, or one that throws or returns no function.
 */
export function serverFor(classes: Record<string, Record<string, unknown>>): Record<string, (body: unknown) => unknown> {
  const served: Record<string, (body: unknown) => unknown> = {};

  for (const [address, named] of Object.entries(classes)) {
    const [[name, cls]] = Object.entries(named);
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
