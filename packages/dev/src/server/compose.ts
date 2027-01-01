import { AsyncLocalStorage } from "node:async_hooks";
import { HttpError, Redirect, type Env, type ExecutionCtx } from "@expressive/rpc";
import { bind, failure } from "@expressive/rpc/protocol";

import { NUMBER } from "../number";
import type { App, AppOptions, HandleArgs, Settings } from "../settings";
import { callApi, endpointsOf, isCall, owns, serveApi, type Api } from "./api";
import { check } from "./check";

export interface Parts {
  api?: Api;
  pages?: Pages;
  /** `app/`'s `_` modules, their calls a POST to a page path. */
  server?: Api;
  dev?: boolean;
}

/**
 * A build's page routes, for the shell fallback.
 *
 * With it, other methods than GET and HEAD skip `assets` for a bare 404.
 * Without `patterns` (a single-file app), every navigation is a page; `false` is no app, where no path is.
 * Dev and the public `compose` leave it out.
 */
export interface Pages {
  patterns?: string[] | false;
  /** `build.assetsDir`, never answered with the shell. Default `"assets"`. */
  assetsDir?: string;
}

type Assets = NonNullable<AppOptions["assets"]>;

const noop = () => {};

/** The app from an entry's settings and the `api/` routes a host composes it with. */
export function compose(settings: Settings = {}, { api, pages, server, dev = false }: Parts = {}): App {
  const { env: _, ...read } = settings;
  const { handle } = check(read);
  let warn = dev;

  const failed = (reply: Response) => {
    if (warn && reply.status >= 500) {
      warn = false;
      console.warn(UNWRAPPED);
    }

    return reply;
  };

  return async (request, { env = {}, ctx, assets } = {}) => {
    const filled = fill(ctx);

    const below = async (forward: Request) => Object.assign(await answered(forward), { [BOUND]: true });

    const answered = async (forward: Request): Promise<Response> => {
      bind(forward, env as Env, filled);

      const owned = api && owns(api, new URL(forward.url).pathname);

      if (owned && (await isCall(api!, forward))) return callApi(forward, api!, dev).then(mutable);
      if (owned) return serveApi(forward, api!, dev).catch(error => refuse(error, dev)).then(reply => headless(forward, reply));
      if (await called(server, forward)) return callApi(forward, server!, dev).then(mutable);
      if (!assets) return new Response("Not found.", { status: 404 });

      try {
        const file = mutable(await (pages ? page(forward, assets, pages) : assets.fetch(forward)));

        FILES.add(file);
        return file;
      } catch (error) {
        return refuse(error, dev);
      }
    };

    if (!handle) return below(request);

    try {
      return await around(handle, { request, env: env as Env, ctx: filled }, below, failed);
    } catch (error) {
      const calls = (api && (await isCall(api, request)) && api) || ((await called(server, request)) && server);

      return calls ? failure(error, await errorsOf(calls), dev) : refuse(error, dev);
    }
  };
}

async function around(handle: NonNullable<Settings["handle"]>, args: Omit<HandleArgs, "next" | "settle">, below: (request: Request) => Promise<Response>, failed: (reply: Response) => Response): Promise<Response> {
  let taken: Promise<Response> | undefined;
  let returned = false;
  let settling = false;
  let answer!: (reply: Response | Promise<Response>) => void;

  const { ctx } = args;
  const { waitUntil } = ctx;
  const tasks: Promise<unknown>[] = [];
  const settled = new Promise<Response>(resolve => (answer = resolve));

  ctx.waitUntil = task => {
    const work = Promise.resolve(task);

    tasks.push(Promise.allSettled([work]));
    waitUntil(work);
  };

  const take = (request: Request) => (taken = below(request));

  const next = (request?: Request) => {
    if (returned) throw new Error(`next() was called after ${settling ? "settle() sent the reply" : "handle returned - await it inside handle"}.`);
    if (taken) throw new Error("next() runs once per request.");
    if (request !== undefined && !(request instanceof Request))
      throw new TypeError(`next() forwards a Request, not ${kind(request)} - to wrap it, pass a function that calls it: () => next().`);

    return take(request ?? args.request);
  };

  const settle = async (from: Response | Promise<Response>) => {
    if (settling) throw new Error("settle() runs once per request.");
    if (returned) throw new Error("settle() was called after handle returned - await it inside handle.");

    settling = true;

    const sending = (async () => {
      const reply = await from;

      if (!(reply instanceof Response)) throw new TypeError(`settle() sends a Response, not ${kind(reply)} - pass it next(), called: settle(next()).`);

      returned = true;
      void taken?.then(unused => discard(unused, reply), noop);

      return args.request.method === "HEAD" ? headless(args.request, reply) : FILES.has(reply) ? reply : watched(reply, tasks);
    })();

    answer(sending);
    await sending;

    while (tasks.length) await tasks.pop();
  };

  try {
    const handled = (async () => handle({ ...args, next, settle }))();
    const result = await Promise.race([settled, handled]);

    if (settling) {
      waitUntil(handled.then(late => void (late instanceof Response && discard(late)), error => console.error(error)));
      return await settled;
    }

    returned = true;

    if (result === undefined) return taken ? await taken : failed(await take(args.request));
    if (!(result instanceof Response)) throw new TypeError(`handle returned ${kind(result)} - return a Response, or nothing to pass.`);

    void taken?.then(reply => discard(reply, result), noop);

    return result;
  } catch (error) {
    returned = true;
    void taken?.then(reply => discard(reply), noop);
    if (settling) void settled.then(reply => discard(reply), noop);
    throw error;
  }
}

/** Whether `request` is a call to a `_` module - a POST to its path. */
const called = async (server: Api | undefined, request: Request) => !!server && request.method === "POST" && (await isCall(server, request));

async function errorsOf(api: Api) {
  try {
    return endpointsOf(await api.routes(), [], [], api.prefix);
  } catch {
    return [];
  }
}

const UNWRAPPED = "handle returned nothing, so the app ran after it, and failed. If handle wraps the app in something (a session, a transaction), it must return next() inside the wrapper - the app otherwise runs outside it.";

const SHELLS = ["/200.html", "/index.html"];
const CONDITIONAL = ["if-none-match", "if-modified-since", "if-match", "if-unmodified-since", "if-range", "range"];

/**
 * Whether `pathname` reaches a page as the router matches it: literals case-insensitively, `:param` one segment - `:#param` a number - a trailing `*` the rest.
 * A static name wins over a param beside it, so the param never takes that name. A path no fixed pattern fits goes to the deepest `*`.
 * Without `rest`, a `*` takes nothing.
 */
export function routed(patterns: string[], pathname: string, rest = true): boolean {
  const path = segments(pathname);
  const all = patterns.map(pattern => {
    const parts = segments(pattern);
    const rest = parts.at(-1) === "*";

    return { rest, parts: rest ? parts.slice(0, -1) : parts };
  });
  const fits = (parts: string[], to: number) => parts.slice(0, to).every((part, i) => part.startsWith(":") || part.toLowerCase() === path[i].toLowerCase());
  const covers = ({ rest, parts }: (typeof all)[number]) => (rest ? path.length >= parts.length : path.length === parts.length) && fits(parts, parts.length);
  const taken = (i: number) => all.some(({ parts }) => i < parts.length && !parts[i].startsWith(":") && fits(parts, i + 1));
  const valid = (parts: string[]) => parts.every((part, i) => !part.startsWith(":") || (!taken(i) && (!part.startsWith(":#") || NUMBER.test(path[i]))));
  const fixed = all.filter(one => !one.rest && covers(one));
  const [deepest] = all.filter(one => one.rest && covers(one)).sort((a, b) => b.parts.length - a.parts.length);

  return fixed.length ? fixed.some(({ parts }) => valid(parts)) : rest && !!deepest && valid(deepest.parts);
}

function segments(path: string) {
  const trimmed = path.replace(/^\/+|\/+$/g, "");
  return trimmed === "" ? [] : trimmed.split("/");
}

async function page(request: Request, assets: Assets, { patterns, assetsDir = "assets" }: Pages): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not found.", { status: 404 });

  const reply = await assets.fetch(request);
  const { pathname } = new URL(request.url);

  if (reply.status !== 404 || patterns === false || pathname.startsWith(`/${assetsDir}/`)) return reply;
  if (patterns && routed(patterns, pathname, false)) return (await shell(request, assets, 200, reply)) ?? reply;

  const navigation = request.headers.get("accept")?.includes("text/html");
  const answer = (navigation && (await shell(request, assets, !patterns || routed(patterns, pathname) ? 200 : 404, reply))) || new Response(reply.body, reply);

  answer.headers.append("vary", "accept");

  return answer;
}

async function shell(request: Request, assets: Assets, status: number, reply: Response): Promise<Response | undefined> {
  const headers = new Headers(request.headers);

  for (const name of CONDITIONAL) headers.delete(name);

  for (const path of SHELLS) {
    const found = await follow(assets, new Request(new URL(path, request.url), { method: request.method, headers }));

    if (found.ok) {
      discard(reply);
      return new Response(found.body, { status, headers: found.headers });
    }

    discard(found);
  }
}

async function follow(assets: Assets, request: Request): Promise<Response> {
  const reply = await assets.fetch(request);
  const location = reply.status >= 300 && reply.status < 400 && reply.headers.get("location");
  const to = location ? new URL(location, request.url) : undefined;

  if (!to || to.origin !== new URL(request.url).origin) return reply;

  discard(reply);

  return assets.fetch(new Request(to, request));
}

/** Replies from `assets`, their bodies no part of the app's work. */
const FILES = new WeakSet<Response>();

/** Marks a reply whose body a database session need not read itself - a file, or one `@expressive/rpc` reads in it. */
const BOUND = Symbol.for("@expressive/orm.bound");
/** How `@expressive/orm` reads a body in the session open here. */
const SESSION = Symbol.for("@expressive/orm.session");
/** Rolls back the transactions `@expressive/orm` has open here. */
const FAILED = Symbol.for("@expressive/orm.failed");

const undo = () => (globalThis as { [FAILED]?: () => void })[FAILED]?.();

type Source = { next(): Promise<{ done: boolean; value?: any }>; stop(reason?: unknown): Promise<void> };

function sourceOf(body: ReadableStream): Source {
  const read = (globalThis as { [SESSION]?: () => ((body: ReadableStream) => Source | undefined) | undefined })[SESSION]?.();
  const source = read?.(body);

  if (source) return source;

  const reader = body.getReader();

  return { next: () => reader.read(), stop: reason => reader.cancel(reason) };
}

/** `reply` read in the current async context, its body's end added to `tasks`. */
function watched(reply: Response, tasks: Promise<unknown>[]): Response {
  if (!reply.body) return reply;

  const within = AsyncLocalStorage.snapshot();
  const source = sourceOf(reply.body);
  let cancelled = false;
  let end!: () => void;

  tasks.push(new Promise<void>(resolve => (end = resolve)));

  return new Response(new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await within(source.next);

        if (cancelled) return;
        if (!done) return controller.enqueue(value);

        controller.close();
      } catch (error) {
        within(undo);
        controller.error(error);
      }

      end();
    },
    cancel(reason) {
      cancelled = true;
      return within(() => source.stop(reason)).finally(end);
    },
  }, { highWaterMark: 0 }), reply);
}

const mutable = (reply: Response) => (reply.status === 101 ? reply : new Response(reply.body, reply));

function headless(request: Request, reply: Response): Response {
  if (request.method !== "HEAD") return mutable(reply);

  discard(reply);
  return new Response(null, reply);
}

function discard(reply: Response, kept?: Response) {
  if (reply === kept) return;

  const { body, bodyUsed } = reply;

  if (body && body !== kept?.body && !bodyUsed && !body.locked) body.cancel().catch(noop);
}

const kind = (value: unknown) => (value === null ? "null" : typeof value == "object" ? "an object" : typeof value);

function fill(ctx: Partial<ExecutionCtx> = {}): ExecutionCtx {
  const { waitUntil, passThroughOnException, props = {} } = ctx;

  return {
    waitUntil: waitUntil ? promise => waitUntil.call(ctx, promise) : promise => void promise.catch(error => console.error("waitUntil:", error)),
    passThroughOnException: passThroughOnException ? () => passThroughOnException.call(ctx) : noop,
    props,
  };
}

/** A throw outside a call as a reply - an `HttpError`'s status as JSON `{ message }`, else a logged 500. */
export function refuse(error: unknown, dev: boolean): Response {
  undo();

  if (error instanceof Redirect) return Response.json({ message: error.message }, { status: error.status, headers: { location: error.location } });
  if (error instanceof HttpError && error.status >= 400 && error.status < 600) return Response.json({ message: error.message }, { status: error.status });

  console.error(error);

  return Response.json({ message: dev && error instanceof Error ? error.message : "Internal error." }, { status: 500 });
}
