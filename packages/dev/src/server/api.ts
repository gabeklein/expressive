import { Current, Forbidden, NotFound } from "@expressive/rpc";
import { dispatch, failure, layer, serverFor, within, type Endpoint, type Seats } from "@expressive/rpc/protocol";

export type Exports = Record<string, unknown>;

/** One module under `api/`: its path from the folder (`photo`, `:id`, `*`), and what it is - a folder's `index` gate, a `(name)` route or a plain module of calls. */
export interface ApiRoute {
  name: string;
  path: string[];
  kind: "gate" | "route" | "call";
  /** The calls the client may make, each export's parameter names - `...name` a rest one, `name=` one defaulted, `null` (`"="` defaulted) one destructured. */
  calls?: Endpoint["signatures"];
  /** The error classes a call may throw to the client, export name by id. */
  classes?: Record<string, string>;
  /** The classes the client may call, export name by the segment each is served at. */
  remotes?: Record<string, string>;
  /** The name a `[...name]` route takes the rest of the path as. */
  rest?: string;
  load(): Exports | Promise<Exports>;
}

/** The `api/` folder's routes, served under `prefix`. */
export interface Api {
  prefix: string;
  routes(): ApiRoute[] | Promise<ApiRoute[]>;
  /** In dev, the classes set up last - one that goes missing is shut out of the others. */
  last?: Map<string, [name: string, type: unknown]>;
  /** Why no route serves `segments`, in place of the generic 404 message. */
  missing?(segments: string[], pathname: string): string | undefined;
}

interface Node {
  gate?: ApiRoute;
  route?: ApiRoute;
  fixed: Map<string, Node>;
  param?: { name: string; node: Node };
  splat?: ApiRoute;
}

type Gate = { route: ApiRoute; params: Record<string, string> };

export const VERBS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

const SAFE = ["GET", "HEAD", "OPTIONS"];

const trees = new WeakMap<ApiRoute[], Node>();

/** The params a module's handler or gate sees as `this` - each `[name]` matched on its path, a rest as its segments, `tail`. */
export function thisOf(params: Record<string, string>, rest?: string, tail: string[] = []): Record<string, string | string[]> {
  const { "*": _, ...named } = params;

  return rest ? { ...named, [rest]: tail } : named;
}

/** Whether `pathname` belongs to the folder: `prefix` itself or below it. */
export const owns = ({ prefix }: Api, pathname: string) => pathname === prefix || pathname.startsWith(prefix + "/");

function treeOf(routes: ApiRoute[]): Node {
  let root = trees.get(routes);

  if (root) return root;

  trees.set(routes, (root = { fixed: new Map() }));

  for (const route of routes) {
    if (route.kind === "call") continue;

    let node = root;
    const path = [...route.path];
    const splat = path.at(-1) === "*" && path.pop();

    for (const segment of path)
      if (segment.startsWith(":")) node = (node.param ??= { name: segment.slice(1), node: { fixed: new Map() } }).node;
      else node = node.fixed.get(segment) ?? (node.fixed.set(segment, { fixed: new Map() }).get(segment)!);

    if (splat) node.splat = route;
    else node[route.kind] = route;
  }

  return root;
}

type Below = { route: ApiRoute; params: Record<string, string> };

interface Match {
  gates: Gate[];
  route?: ApiRoute;
  params?: Record<string, string>;
  // A rest route's segments, decoded one by one.
  tail?: string[];
  /** Modules above an unmatched path, deepest first, whose `default` may answer it. */
  below?: Below[];
}

function match(root: Node, segments: string[]): Match {
  const params: Record<string, string> = {};
  const gates: Gate[] = [];
  const gate = ({ gate }: Node) => gate && gates.push({ route: gate, params: { ...params } });
  const above: (Below & { at: number })[] = [];
  let node = root;

  const fall = (at: number): Match => ({
    gates,
    below: above.filter(up => at > up.at).reverse().map(({ route, at, params }) => ({ route, params: { ...params, "*": segments.slice(at).join("/") } })),
  });

  gate(node);

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (node.route) above.push({ route: node.route, at: i, params: { ...params } });
    if (segment === "") return fall(i);

    const fixed = node.fixed.get(segment);

    if (fixed) node = fixed;
    else if (node.param) {
      params[node.param.name] = segment;
      node = node.param.node;
    } else if (node.splat) {
      params["*"] = segments.slice(i).join("/");
      return { gates, route: node.splat, params, tail: segments.slice(i) };
    } else return fall(i + 1);

    gate(node);
  }

  return node.route ? { gates, route: node.route, params } : fall(segments.length);
}

/** The deepest module in `below` with a `default`, and its exports. */
async function catchAll(below: Below[]) {
  for (const up of below) {
    const exports = await up.route.load();
    if (exports.default) return { ...up, exports };
  }
}

/** Answer a request under the folder: its gates outermost first, then the matching module's verb or catch-all. */
export async function serveApi(request: Request, api: Api, dev: boolean): Promise<Response> {
  const { pathname } = new URL(request.url);
  const { method } = request;

  if (!SAFE.includes(method) && request.headers.get("sec-fetch-site") === "cross-site") throw new Forbidden(`${method} ${pathname} is refused from another site.`);

  const segments = (pathname === api.prefix ? [] : pathname.slice(api.prefix.length + 1).split("/")).map(decoded);

  const { gates, route, params, tail, below = [] } = match(treeOf(await api.routes()), segments);
  const loaded = await Promise.all(gates.map(async gate => ({ ...gate, run: (await gate.route.load()).default as Function | undefined })));
  const active = loaded.filter(gate => gate.run);
  const exports = route && (await route.load());
  const verbs = exports ? VERBS.filter(verb => verb in exports) : [];
  const caught = await catchAll(below);
  const handler = exports ? (VERBS.includes(method) && exports[method]) || (method === "HEAD" && exports.GET) || exports.default : caught?.exports.default;

  const last = async (): Promise<Response> => {
    if (handler) {
      const at = caught ?? { route: route!, params: params! };
      return layer(() => (handler as Function).call(thisOf(at.params, at.route.rest, tail)), undefined, { params: at.params, dev });
    }
    if (!verbs.length) throw new NotFound(api.missing?.(segments, pathname) ?? `No route in api/ serves ${pathname} - paths under ${api.prefix} belong to api/.`);

    const allow = verbs.flatMap(verb => (verb === "GET" ? [verb, "HEAD"] : [verb])).join(", ");
    const reply = Response.json({ message: `${pathname} does not answer ${method}.` }, { status: 405 });

    reply.headers.set("allow", allow);
    return reply;
  };

  const chain = (at: number): Promise<Response> =>
    at < active.length ? layer(() => active[at].run!.call(thisOf(active[at].params)), () => chain(at + 1), { params: active[at].params, dev }) : last();

  return within(request, [], () => chain(0));
}

const pick = (names: string[], exports: Exports) => Object.fromEntries(names.map(name => [name, exports[name]]));

const same = (a: string[], b: string[]) => a.length === b.length && a.every((part, i) => part === b[i]);

/** Whether decoded `path` fits a module's `pattern` - each `:name` taking one segment, the rest as written. */
export const fits = (pattern: string[], path: string[]) => pattern.length === path.length && pattern.every((part, i) => part.startsWith(":") || part === path[i]);

/** A function run with the params the request matched on its path as `this`. */
const bound = (fn: Function) =>
  function (...args: unknown[]) {
    return fn.apply(thisOf(Current.get().params), args);
  };

/** A path segment decoded - as written when it isn't valid. */
export const decoded = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const takes = (part = "") => part === "*" || part.startsWith(":");

/** The folders on `at` that have a gate or take a param, as addresses under `prefix`, outermost first. */
function gatesOn(at: string[], routes: ApiRoute[], prefix: string): string[] {
  return ["", ...at]
    .map((_, depth) => at.slice(0, depth))
    .filter(folder => takes(folder.at(-1)) || routes.some(({ kind, path }) => kind === "gate" && same(path, folder)))
    .map(folder => (folder.length ? `${prefix}/${folder.join("/")}` : prefix || "/"));
}

const addressOf = (path: string[], id: string, prefix: string) => `${prefix}/${[...path, id].join("/")}`;

/** The call answering for each class a module serves, by the segment it is served at. */
function classesOf(path: string[], remotes: Record<string, string>, exports: Exports, routes: ApiRoute[], prefix: string) {
  return Object.fromEntries(Object.entries(remotes).map(([id, name]): [string, (body: unknown) => unknown] => {
    const address = addressOf(path, id, prefix);

    try {
      return [id, serverFor({ [address]: { [name]: exports[name] } }, { [address]: gatesOn(path, routes, prefix) })[address]];
    } catch (error) {
      return [id, () => {
        console.error(error);
        throw error;
      }];
    }
  }));
}

/**
 * The routes with calls or error classes, as rpc endpoints - the one at `path` under its `raw` segments.
 * A class answers through its static `server`, at its address under `prefix`.
 */
export function endpointsOf(routes: ApiRoute[], path: string[], raw: string[], prefix: string): Endpoint[] {
  const serving = routes.filter(route => Object.keys({ ...route.calls, ...route.classes, ...route.remotes }).length);

  return serving.map(({ path: at, calls = {}, classes = {}, remotes = {}, load }) => ({
    pattern: fits(at, path) ? at.map((part, i) => (part.startsWith(":") ? part : raw[i])) : at,
    signatures: { ...calls, ...Object.fromEntries(Object.keys(remotes).map(id => [id, ["body"]])) },
    exports: async () => {
      const exports = await load();
      const found = Object.entries(pick(Object.keys(calls), exports)).filter(([, fn]) => typeof fn == "function");

      return {
        calls: {
          ...Object.fromEntries(found.map(([name, fn]) => [name, bound(fn as Function)])),
          ...classesOf(at, remotes, exports, routes, prefix),
        },
        classes: Object.fromEntries(Object.entries(classes).map(([id, name]) => [id, exports[name]])),
      };
    },
  }));
}

const GATE = "a `_` module's default is its gate - a function: export default () => { Session.new() }";

/** Why `_` module `name`'s default, of kind `kind`, is no gate. */
export const notGate = (name: string, kind: string) => `${name}: its default is ${kind}, but ${GATE}`;

/** Throw if a loaded `_` module's default is no function, naming its file. */
export function verifyGate(name: string, exports: Exports): void {
  if ("default" in exports && typeof exports.default != "function") throw new Error(notGate(name, typeof exports.default));
}

/** Whether `request`'s path names a call: a call module's path, then the call. */
export async function isCall(api: Api, request: Request): Promise<boolean> {
  const { pathname } = new URL(request.url);

  if (!owns(api, pathname)) return false;

  const path = pathname.slice(api.prefix.length).split("/").filter(Boolean).map(decoded);
  const name = path.pop() ?? "";

  try {
    return (await api.routes()).some(route => Object.hasOwn({ ...route.calls, ...route.remotes }, name) && fits(route.path, path));
  } catch {
    return false;
  }
}

/** Set up every class `api` serves, so what one learns of another is the same whichever is called first. */
async function ready(api?: Api) {
  if (!api) return;

  const { prefix, last } = api;
  const classes: Record<string, Record<string, unknown>> = {};
  const gates: Record<string, string[]> = {};

  try {
    const routes = await api.routes();

    await Promise.allSettled(routes.map(async ({ path, remotes = {}, load }) => {
      if (!Object.keys(remotes).length) return;

      const exports = await load();

      for (const [id, name] of Object.entries(remotes)) {
        const address = addressOf(path, id, prefix);
        const one = { [address]: { [name]: exports[name] } };
        const behind = { [address]: gatesOn(path, routes, prefix) };

        try {
          serverFor(one, behind);
          Object.assign(classes, one);
          Object.assign(gates, behind);
        } catch {}
      }
    }));
  } catch {}

  serverFor(classes, gates, last);
}

/**
 * Answer a call to a module under the folder: its folder gates outermost first, then the export its path names.
 * A route matches its decoded path, as in `serveApi`. A call to a class first sets up every class of `api` and `beside`.
 */
export async function callApi(request: Request, api: Api, dev: boolean, beside?: Api): Promise<Response> {
  let endpoints: Endpoint[] = [];

  try {
    const routes = await api.routes();
    const skip = api.prefix.split("/").filter(Boolean).length;
    const raw = new URL(request.url).pathname.split("/").filter(Boolean).slice(skip);
    const name = raw.pop()!;
    const path = raw.map(decoded);

    endpoints = endpointsOf(routes, path, raw, api.prefix);

    if (routes.some(({ remotes, path: at }) => Object.hasOwn({ ...remotes }, name) && fits(at, path)))
      await Promise.all([ready(api), ready(beside)]);

    const gates: Seats = async pattern => {
      const gate = routes.find(route => route.kind === "gate" && same(route.path, pattern.map(decoded)));
      const run = gate && ((await gate.load()).default as () => unknown);

      if (run) return bound(run) as () => unknown;
    };

    return await dispatch(request, () => endpoints, dev, gates, skip);
  } catch (error) {
    return failure(error, endpoints, dev);
  }
}
