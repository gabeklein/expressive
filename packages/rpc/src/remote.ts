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

interface Kept {
  server: Server;
  call(body: unknown): unknown;
}

/** The addresses the class of `value` is served at - none for a subclass, which may not be the same record. */
export function addressesOf(value: object): string[] | undefined {
  const proto = Object.getPrototypeOf(value);
  const type = proto?.constructor;
  const kept = type?.prototype === proto && KEPT.get(type);

  return kept && kept.size ? [...kept.keys()] : undefined;
}

const KEPT = new WeakMap<object, Map<string, Kept>>();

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
 * The call answering each remote class's stand-in, by the address the class is served at - each class given under its name.
 *
 * Calls a class's static `server({ address, name })` once an address, on that class and in no request - the function it returns answers every `send`.
 * Throws if a class has no static `server`, or one that throws or returns no function.
 */
export function serverFor(classes: Record<string, Record<string, unknown>>): Record<string, (body: unknown) => unknown> {
  const served: Record<string, (body: unknown) => unknown> = {};

  for (const [address, named] of Object.entries(classes)) {
    const [[name, cls]] = Object.entries(named);
    const type = cls as { server?: Server } | undefined;

    if (typeof type?.server != "function")
      throw new Error(`${address}: ${name} has no static server() - the package its base is from must define one to answer its rpc-runtime.`);

    const { server } = type;
    const kept = KEPT.get(type) ?? KEPT.set(type, new Map()).get(type)!;

    const last = kept.get(address);

    if (last?.server === server) {
      served[address] = last.call;
      continue;
    }

    const answer = setup(() => server.call(type, { address, name }), `${address}: ${name}'s static server()`);

    const call = (body: unknown) => answer(body);

    kept.set(address, { server, call });
    served[address] = call;
  }

  return served;
}
