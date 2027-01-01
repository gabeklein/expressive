import { argsOf, fault, inFolder, locate, refusal, type Endpoint, type Failed, type Seats, type Signature } from "../call";
import { stringify } from "../codec";
import { bodyOf } from "../body";
import { addressesOf } from "../remote";
import { ensureInstalled, pass, within } from "../context";
import { ERRORS, MethodNotAllowed, NotFound } from "../errors";
import { undo } from "../reply";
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
 * arguments a JSON array. An error thrown that is no `HttpError` and not listed in `errors` is logged and
 * replies 500 with a generic message - its own under the plugin's dev server. Throws if any name in the
 * tree is `with` or `then`.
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

    const undone = undoing(fail);

    return answer(request, Object.hasOwn(signatures, key) ? signatures[key] : undefined, false, fail, args =>
      within(request, path.slice(0, -1), () => ran(() => found.fn(...args), [], undone), found.seats, undone));
  };
}

type Fail = (error: unknown, headers?: Record<string, string>) => Promise<Response>;

/** `fail` for a throw by a gate or call, rather than a request neither ran for. */
const undoing = (fail: Fail): Fail => error => {
  undo(error);
  return fail(error);
};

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

async function ran(run: () => unknown, endpoints: Endpoint[], fail: Fail): Promise<Response> {
  let value: unknown;

  try {
    value = await run();
  } catch (error) {
    return fail(error);
  }

  return value === undefined ? new Response(null, { status: 204 }) : reply(200, await written(value, endpoints), "application/json");
}

const SOUGHT = new WeakMap<Function, Promise<unknown> | true>();

/** `value` as a reply's text - every endpoint is loaded, once a class, to learn whether one serves an instance in it. */
async function written(value: unknown, endpoints: Endpoint[]): Promise<string> {
  const unknown = new Set<Function>();

  const text = stringify(value, item => {
    const found = addressesOf(item);

    if (!found && typeof item.constructor == "function" && SOUGHT.get(item.constructor) !== true) unknown.add(item.constructor);

    return found;
  });

  if (!endpoints.length || !unknown.size) return text;

  const news = [...unknown].filter(type => !SOUGHT.has(type));

  if (news.length) {
    const loading = Promise.all(endpoints.map(({ exports }) => exports().catch(() => {})));

    for (const type of news) SOUGHT.set(type, loading.then(() => SOUGHT.set(type, true)));
  }

  await Promise.all([...unknown].map(type => SOUGHT.get(type)));

  return stringify(value, addressesOf);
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

  const undone = undoing(fail);

  return answer(request, found!.endpoint.signatures[name], true, fail, args =>
    inFolder({ request, found, seats }, () => ran(() => fn(...args), list, undone), undone).catch(undone));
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
  try {
    return respond(await fault(error, endpoints, dev, errors), headers);
  } catch (cause) {
    console.error(error);
    return respond(await fault(cause, [], dev, {}), headers);
  }
}

function respond({ error, status: given }: Failed, headers?: Record<string, string>): Response {
  const { id: type, message: detail, fields } = error;
  const status = statusOf(given);
  const own = given ?? (type === undefined ? status : undefined);

  return reply(status, stringify({ ...fields, ...(type !== undefined && { type }), ...(own !== undefined && { status: own }), detail }), "application/problem+json", headers);
}

function statusOf(status?: number): number {
  if (status !== undefined && status >= 300 && status < 400) return 400;

  return status !== undefined && status >= 400 && status < 600 ? status : 500;
}

function reply(status: number, body: string, type: string, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { ...headers, "content-type": type } });
}
