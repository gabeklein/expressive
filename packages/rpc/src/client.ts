import { parse, stringify } from "./codec";
import { registry, type Problem } from "./registry";
import { ERRORS, HttpError } from "./errors";
import type { Link } from "./remote";

export {
  BadRequest,
  Conflict,
  Forbidden,
  Gone,
  HttpError,
  InternalError,
  MethodNotAllowed,
  NotFound,
  NotImplemented,
  PayloadTooLarge,
  PaymentRequired,
  Redirect,
  ServiceUnavailable,
  TooManyRequests,
  Unauthorized,
  UnprocessableEntity,
} from "./errors";

const ABSOLUTE = /^[a-z][a-z\d+.-]*:/i;
const INSPECTED = new Set(["name", "prototype", "length", "toString", "toJSON", "then", "$$typeof"]);

export type Transport = (request: Request) => Promise<Response>;

export interface ClientOptions {
  base?: string;
  transport?: Transport;
  headers?(): Record<string, string>;
  reply?(res: Response): Promise<void>;
  /** Error classes the server may throw, by id - one thrown arrives as that class. */
  errors?: Record<string, new (message: string) => Error>;
}

/** For the calls under a node: `signal` aborts them, `timeout` (ms) fails them with a `TimeoutError`. */
export interface CallOptions {
  signal?: AbortSignal;
  timeout?: number;
}

type Call = (...args: any[]) => unknown;

/** The client side of a server's tree: each call returns a Promise, and any node takes `.with()`. */
export type Remote<T> = 0 extends 1 & T ? any : (T extends Call ? (...args: Parameters<T>) => Promise<Awaited<ReturnType<T>>> : { [K in keyof T]: Remote<T[K]> }) & {
  /** This node with `signal` or `timeout` for the calls under it - nested, the inner extend the outer. */
  with(options: CallOptions): Remote<T>;
};

export function client<T = any>(initial: ClientOptions = {}) {
  const options = { ...initial };
  const { add, define, rebuild } = registry({ ...ERRORS, ...initial.errors });

  function configure(next: ClientOptions): void {
    Object.assign(options, next);

    if (next.errors) add(next.errors);
  }

  async function send(url: string, body: unknown, { signal, timeout }: CallOptions = {}): Promise<unknown> {
    const { transport } = options;

    if (!ABSOLUTE.test(url) && !globalThis.location)
      throw new Error(`Cannot send to ${url} - a relative base needs a page location to resolve against. Pass an absolute base: configure({ base: "https://api.example.com" }).`);

    const signals = [signal, timeout === undefined ? undefined : AbortSignal.timeout(timeout)].filter(s => s !== undefined);
    const init: RequestInit = {
      method: "POST",
      headers: { "content-type": "application/json", ...options.headers?.() },
      body: body === undefined ? undefined : stringify(body),
      signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0],
    };
    const res = await (transport ? transport(new Request(new URL(url, globalThis.location?.href), init)) : fetch(url, init));

    await options.reply?.(res);

    return settle(res);
  }

  async function settle(res: Response): Promise<unknown> {
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();

    if (res.status === 204) return undefined;
    if (type === "application/problem+json") throw rebuild(parse(await res.text()) as Problem);
    if (res.ok && type === "application/json") return parse(await res.text());

    throw Object.assign(new HttpError(await res.text()), { status: res.status });
  }

  /** Send a call to `name` under `path`: `body` keyed by parameter name, or an array by position - `undefined` sends none. */
  function call(path: string, name: string, body?: unknown, scope?: CallOptions): Promise<unknown> {
    return send(`${options.base ?? ""}${path.replace(/\/$/, "")}/${name}`, body, scope);
  }

  /**
   * What the client has for the server's class `name` under `path`, whose nearest base it can import is `Base`.
   *
   * A base with a static `remote` makes it. An Error base without one gives an error class of that base,
   * rebuilt when the server throws it as `id`. Any other base gives a class that throws when constructed
   * or read, beyond what tooling inspects of an export - its name, prototype, symbols, `instanceof`.
   */
  function remote(Base: unknown, path: string, name: string, id: string, parent?: string): unknown {
    const { remote, prototype } = (Base ?? {}) as { remote?: (link: Link) => unknown; prototype?: unknown };

    if (typeof remote == "function") return remote.call(Base, { address: `${path.replace(/\/$/, "")}/${name}`, name, send: body => call(path, name, [body]) });
    if (prototype instanceof Error) return define(id, name, parent, Base as new (message: string) => Error);

    const refuse = () => {
      throw new Error(`${name} stays on the server - its base has no static remote() saying how it crosses to the client, and it is not an Error.`);
    };

    return new Proxy({ [name]: class {} }[name], {
      construct: refuse,
      get: (target, key) => (typeof key == "symbol" || INSPECTED.has(key) ? Reflect.get(target, key) : refuse()),
    });
  }

  function node(path: string[], scope: CallOptions): any {
    const children = new Map<string, unknown>();
    const run = (...args: unknown[]) => {
      if (!path.length) throw new Error("The client's root is not a call - name one: api.list().");

      return call("/" + path.slice(0, -1).join("/"), path.at(-1)!, args.length ? args : undefined, scope);
    };

    return new Proxy(run, {
      get(_, key) {
        if (typeof key == "symbol" || key === "then") return;
        if (key === "with") return (next: CallOptions) => node(path, { ...scope, ...next });
        if (!children.has(key)) children.set(key, node([...path, key], scope));

        return children.get(key);
      },
    });
  }

  const api: Remote<T> = node([], {});

  return { api, call, configure, define, remote };
}

export const { api, call, configure, define, remote } = client();
