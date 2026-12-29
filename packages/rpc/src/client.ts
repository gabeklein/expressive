import { decode, parse, stringify } from "./codec";
import { registry, type Problem } from "./registry";
import { ERRORS, HttpError } from "./errors";
import { kebab } from "./kebab";
import type { Link, Send } from "./remote";

export type { Link, Send };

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

/** Wait for `waiting`, rejecting with `signal`'s reason if it aborts first. */
function until(waiting: Promise<unknown>, signal: AbortSignal): Promise<unknown> {
  let abort: () => void;

  return new Promise((resolve, reject) => {
    abort = () => reject(signal.reason);

    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort);

    waiting.then(resolve, reject);
  }).finally(() => signal.removeEventListener("abort", abort));
}

export function client<T = any>(initial: ClientOptions = {}) {
  const options = { ...initial };
  const { add, define, rebuild } = registry({ ...ERRORS, ...initial.errors });

  const standIns = new Map<string, { fromServer?(value: unknown): unknown }>();

  async function made(text: string, signal?: AbortSignal): Promise<unknown> {
    const sent = JSON.parse(text);
    const waited = new Set<object>();
    const refused = new Set<object>();

    const read = (value: unknown, addresses: string[]) => {
      const Type = addresses.map(address => standIns.get(address)).find(Type => Type?.fromServer);

      if (!Type || refused.has(Type)) return value;

      try {
        return Type.fromServer!(value);
      } catch (thrown) {
        if (!(thrown instanceof Promise)) throw thrown;

        const settled = thrown.catch(() => void refused.add(Type));

        if (waited.has(Type)) return value;

        waited.add(Type);
        throw settled;
      }
    };

    for (;;)
      try {
        return decode(sent, read);
      } catch (thrown) {
        if (!(thrown instanceof Promise)) throw thrown;
        await (signal ? until(thrown, signal) : thrown);
      }
  }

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

    return settle(res, init.signal ?? undefined);
  }

  async function settle(res: Response, signal?: AbortSignal): Promise<unknown> {
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();

    if (res.status === 204) return undefined;
    if (type === "application/problem+json") throw rebuild(parse(await res.text()) as Problem);
    if (res.ok && type === "application/json") return made(await res.text(), signal);

    throw Object.assign(new HttpError(await res.text()), { status: res.status });
  }

  /** Send a call to `name` under `path`: `body` keyed by parameter name, or an array by position - `undefined` sends none. */
  function call(path: string, name: string, body?: unknown, scope?: CallOptions): Promise<unknown> {
    return send(`${options.base ?? ""}${path.replace(/\/$/, "")}/${name}`, body, scope);
  }

  /**
   * The client's class for the server's class `name` under `path`, made by `Base`.
   *
   * `through` sends its calls - `call`, unless given.
   * `Base.client({ address, name }, send)` returns it - `Base` is the export of its package's rpc-runtime, or the client's class of a parent. Throws if `Base` has no static `client`.
   * Its static `fromServer(value)`, if any, makes each instance a call returns, of what its `toJSON` gave. A promise it throws is awaited and the value tried once more - one that rejects, or is thrown again, leaves the value as it was sent.
   */
  function clientFor(Base: unknown, path: string, name: string, through: (path: string, name: string, body: unknown[]) => Promise<unknown> = call): unknown {
    const base = Base as { name?: string; client?: (link: Link, send: Send) => unknown } | undefined;

    if (typeof base?.client != "function") throw new Error(`${name}: its base${base?.name ? ` ${base.name}` : ""} has no static client().`);

    const id = kebab(name);

    const address = `${path.replace(/\/$/, "")}/${id}`;
    const Type = base.client({ address, name }, body => through(path, id, [body]));

    standIns.set(address, Type as object);

    return Type;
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

  return { api, call, configure, define, clientFor };
}

export const { api, call, configure, define, clientFor } = client();
