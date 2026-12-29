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

interface Served extends Link {
  /** The folders on the class's path that have a gate or take a path param, outermost first. */
  gates: string[];
}

type Server = (served: Served) => unknown;

interface Kept {
  server: Server;
  behind: string;
  call(body: unknown): unknown;
}

/** The addresses the class of `value` is served at - none for a subclass, which may not be the same record. */
export function addressesOf(value: object): string[] | undefined {
  const proto = Object.getPrototypeOf(value);
  const type = proto?.constructor;
  const kept = type?.prototype === proto && KEPT.get(type);
  const found = [...(kept || [])].filter(([, { behind }]) => behind !== CLOSED).map(([address]) => address);

  return found.length ? found : undefined;
}

/** The classes a dev host served last, by address - each with the name it is exported by. */
export type Standing = Map<string, [name: string, type: unknown]>;

const CLOSED = JSON.stringify([""]);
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
 * Calls a class's static `server({ address, name, gates })` once an address, on that class and in no request - the function it returns answers every `send`.
 * `gates` lists by address the folders each class is behind - a class whose list changes is asked again.
 * With `last`, `classes` is every class now served, and `last` is brought up to date: one it held that is gone or replaced is asked again behind `""`, a gate no request passes.
 * Throws if a class has no static `server`, or one that throws or returns no function.
 */
export function serverFor(classes: Record<string, Record<string, unknown>>, gates: Record<string, string[]>, last?: Standing): Record<string, (body: unknown) => unknown> {
  const served: Record<string, (body: unknown) => unknown> = {};

  for (const [address, named] of Object.entries(classes)) {
    const [[name, cls]] = Object.entries(named);
    const type = cls as { server?: Server } | undefined;

    if (typeof type?.server != "function")
      throw new Error(`${address}: ${name} has no static server() - the package its base is from must define one to answer its rpc-runtime.`);

    const { server } = type;
    const behind = JSON.stringify(gates[address]);
    const kept = KEPT.get(type) ?? KEPT.set(type, new Map()).get(type)!;

    const last = kept.get(address);

    if (last?.server === server && last.behind === behind) {
      served[address] = last.call;
      continue;
    }

    const answer = setup(() => server.call(type, { address, name, gates: [...gates[address]] }), `${address}: ${name}'s static server()`);

    const call = (body: unknown) => answer(body);

    kept.set(address, { server, behind, call });
    served[address] = call;
  }

  if (!last) return served;

  const now: Standing = new Map(Object.entries(classes).map(([address, named]) => [address, Object.entries(named)[0]]));
  const types = new Set([...now.values()].map(([, type]) => type));
  const gone = [...last].filter(([, [, type]]) => !types.has(type));

  last.clear();
  now.forEach((held, address) => last.set(address, held));

  for (const [address, [name, type]] of gone)
    try {
      serverFor({ [address]: { [name]: type } }, { [address]: [""] });
    } catch {}

  return served;
}
