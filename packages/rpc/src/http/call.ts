import { argsOf, attempt, fault, inFolder, locate, refusal, type Endpoint, type Outcome, type Seats, type Signature } from "../call";
import { stringify } from "../codec";
import { bodyOf } from "../body";
import { apart, ensureInstalled, pass, within } from "../context";
import { ERRORS, Forbidden, MethodNotAllowed, NotFound } from "../errors";
import { heldBy, servedAt, type Reach } from "../remote";
import { reserved, walk, type Tree } from "../route";

export interface HandlerOptions {
  /** Path the calls are served under, such as `/api` - a request outside it is not a call. */
  base?: string;
  /** Error classes a call may throw, by id - one thrown keeps its class and fields on the client. */
  errors?: Record<string, unknown>;
}

interface Known {
  dev?: boolean;
  signatures?: Record<string, Signature>;
}

const segmentsOf = (request: Request) => new URL(request.url).pathname.split("/").filter(Boolean);

/**
 * Answer the calls in `tree` - give any other request `undefined`.
 *
 * A call's address is its place in the tree: `api.admin.users.ban` answers `POST /admin/users/ban`, its
 * arguments a JSON array. An error thrown that `errors` does not list replies 500 with a generic message -
 * its own under the plugin's dev server. Throws if any name in the tree is `with` or `then`.
 *
 * @example
 * export default { fetch: handler(api, { base: "/api", errors: { Duplicate } }) };
 */
export function handler(tree: Tree, options?: HandlerOptions): (request: Request) => Promise<Response | undefined>;

export function handler(tree: Tree, { dev = false, base = "", errors, signatures = {} }: HandlerOptions & Known = {}): (request: Request) => Promise<Response | undefined> {
  const prefix = base.split("/").filter(Boolean);
  const table = { ...ERRORS, ...errors };

  reserved(tree);
  ensureInstalled();

  return async request => {
    const at = segmentsOf(request);
    const path = prefix.every((part, i) => at[i] === part) ? at.slice(prefix.length) : [];
    const found = path.length > 0 && walk(tree, path.slice(0, -1), path.at(-1)!);

    if (!found) return;

    const key = path.join("/");
    const fail = (error: unknown, headers?: Record<string, string>) => failed(error, [], dev, table, headers);

    const reach: Reach = async (type, run) => {
      const address = servedAt(type)?.split("/").filter(Boolean).slice(prefix.length) ?? [];
      const other = walk(tree, address.slice(0, -1), address.at(-1) ?? "");

      if (!other || heldBy(other.fn)?.type !== type) throw unreached(type);
      if (address.slice(0, -1).join("/") === path.slice(0, -1).join("/")) return run();

      return gated(request, type, run, inside => within(request, address.slice(0, -1), inside, other.seats));
    };

    return answer(request, Object.hasOwn(signatures, key) ? signatures[key] : undefined, false, fail, args =>
      within(request, path.slice(0, -1), async () => respond(await attempt(() => invoke(found.fn, args, reach), [], dev, table)), found.seats, fail));
  };
}

type Fail = (error: unknown, headers?: Record<string, string>) => Promise<Response>;

const unreached = (type: Function) => new Forbidden(`${type.name} can't be reached by this request.`);

const invoke = (fn: (...args: any[]) => unknown, args: unknown[], reach: Reach) => {
  const held = heldBy(fn);

  return held ? held.answer(args[0], reach) : fn(...args);
};

async function gated<T>(request: Request, type: Function, run: () => T | Promise<T>, enter: (inside: () => Promise<void>) => Promise<unknown>): Promise<T> {
  let passed: { value: T } | undefined;

  await apart(request, () => enter(async () => {
    passed = { value: await run() };
  }));

  if (!passed) throw unreached(type);

  return passed.value;
}

async function answer(request: Request, signature: Signature | undefined, sites: boolean, fail: Fail, run: (args: unknown[]) => Promise<Response>): Promise<Response> {
  const refused = refusal(request, sites);
  let args: unknown[];

  if (refused) {
    const reply = await fail(refused, refused instanceof MethodNotAllowed ? { allow: "POST" } : undefined);
    return request.method === "HEAD" ? new Response(null, reply) : reply;
  }

  try {
    args = await argsOf(bodyOf(request), signature);
  } catch (error) {
    return fail(error);
  }

  return run(args);
}

const unseated: Seats = async () => undefined;

/** Answer a call to one of `endpoints`, found by its path: the endpoint's, then the call's name. */
export async function dispatch(request: Request, endpoints: () => Endpoint[], dev: boolean, seats = unseated, skip = 0): Promise<Response> {
  const list = endpoints();
  const at = segmentsOf(request).slice(skip);
  const name = at.pop() ?? "";
  const { found, fn } = await locate(list, at, name);
  const fail = (error: unknown, headers?: Record<string, string>) => failed(error, list, dev, ERRORS, headers);

  if (!fn) return fail(new NotFound("Not found."));

  const reach: Reach = async (type, run) => {
    const beside = Object.values((await found!.endpoint.exports()).calls);

    if (beside.some(call => heldBy(call as Function)?.type === type)) return run();
    if (!servedAt(type)) await Promise.all(list.map(endpoint => endpoint.exports().catch(() => {})));

    const { pattern } = found!.endpoint;
    const address = servedAt(type)?.split("/").filter(Boolean).slice(skip) ?? [];
    const shared = address.findIndex((part, i) => part !== pattern[i] || part === "*");
    const folder = address.slice(0, -1).map((part, i) => (part.startsWith(":") || part === "*" ? i < shared ? found!.segments[i] : undefined : part));
    const other = folder.includes(undefined) ? undefined : await locate(list, folder as string[], address.at(-1) ?? "");

    if (!other?.fn || heldBy(other.fn)?.type !== type) throw unreached(type);

    return gated(request, type, run, inside => inFolder({ request, found: other.found, seats }, inside, error => { throw error; }));
  };

  return answer(request, found!.endpoint.signatures[name], true, fail, args =>
    inFolder({ request, found, seats }, async () => respond(await attempt(() => invoke(fn, args, reach), list, dev, ERRORS)), fail).catch(fail));
}

type Fetch = (request: Request, ...rest: any[]) => Response | undefined | Promise<Response | undefined>;

/**
 * An app's server entry with its `fetch` run as one layer of the request's scope: `Current` and
 * `Cookies` work in its routes as in a call, `send`, `json` and `text` too, and the headers and cookies
 * they set join the route's response. `next` throws, and returning nothing passes `undefined` on.
 */
export function scoped<A extends { fetch?: Fetch }>(app: A): A {
  const fetch = app?.fetch;

  if (typeof fetch != "function") return app;

  ensureInstalled();

  const run: Fetch = (request, ...rest) => within(request, [], () => pass(() => fetch.call(app, bodyOf(request), ...rest)));

  return Object.assign(Object.create(Object.getPrototypeOf(app)), app, { fetch: run });
}

export function failure(error: unknown, endpoints: Endpoint[], dev: boolean, headers?: Record<string, string>): Promise<Response> {
  return failed(error, endpoints, dev, ERRORS, headers);
}

async function failed(error: unknown, endpoints: Endpoint[], dev: boolean, errors: Record<string, unknown>, headers?: Record<string, string>): Promise<Response> {
  return respond(await fault(error, endpoints, dev, errors), headers);
}

function respond(outcome: Outcome, headers?: Record<string, string>): Response {
  if ("value" in outcome)
    return outcome.value === undefined ? new Response(null, { status: 204, headers }) : reply(200, outcome.value, "application/json", headers);

  const { error: type, message: detail, ...fields } = outcome.error;
  const status = statusOf(outcome.status);
  const own = outcome.status ?? (type === undefined ? status : undefined);

  return reply(status, { ...fields, ...(type !== undefined && { type }), ...(own !== undefined && { status: own }), detail }, "application/problem+json", headers);
}

function statusOf(status?: number): number {
  if (status !== undefined && status >= 300 && status < 400) return 400;

  return status !== undefined && status >= 400 && status < 600 ? status : 500;
}

function reply(status: number, value: unknown, type: string, headers: Record<string, string> = {}): Response {
  return new Response(stringify(value), { status, headers: { ...headers, "content-type": type } });
}
