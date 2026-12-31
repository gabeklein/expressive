import type { Env as Dotenv } from "@expressive/env";
import type { Env, ExecutionCtx } from "@expressive/rpc";

/** The request's `env`, with the keys `expressive env` declares. Augment it through the package the app installs: `declare module "@expressive/web" { interface Env { DB: … } }`. */
export type { Env } from "@expressive/rpc";

declare module "@expressive/rpc" {
  interface Env extends Dotenv {}
}

/** The app below `handle`: `api/` calls and routes, then pages and static files. */
export type App = (request: Request, options?: AppOptions) => Promise<Response>;

/** What a host passes the app for one request. */
export interface AppOptions {
  /** This request's bindings, as `handle` and `Current.get().env` read them. Default `{}`. */
  env?: Partial<Env>;
  /** The host's execution context. Default: a stand-in whose `waitUntil` runs the promise and logs a rejection. */
  ctx?: Partial<ExecutionCtx>;
  /**
   * Serves pages and static files - the last step of the chain. Default: a 404. The built app passes `env.ASSETS` on the fetch target, `dist/client`'s files on node.
   *
   * In a build, its 404 for a GET or HEAD outside `build.assetsDir` falls back to the shell - its `/200.html`, else `/index.html` - with 200 on a page route's path and 404 for a navigation no route matches; other methods skip it for a 404.
   * The public `compose(settings)` has no shell rule - it returns this reply as is.
   * `<path>/index.html` is its own to resolve.
   */
  assets?: { fetch(request: Request): Promise<Response> };
}

/** What `handle` gets for each request. */
export interface HandleArgs {
  request: Request;
  env: Env;
  ctx: ExecutionCtx;
  /**
   * The app below: `api/` calls and routes, then pages and static files. Resolves a `Response` with mutable headers.
   *
   * Forwards `request` if given, else the original; anything other than a `Request` throws.
   * Once per request, and only until `handle` returns. A throw below resolves its error reply.
   */
  next(request?: Request): Promise<Response>;
  /**
   * Send `reply` now, and resolve once its body has ended and all work handed to `background` or `waitUntil` has settled.
   *
   * Keeps what wraps it open for work after the reply, such as a database session on its own client - release the client once that session settles.
   * A body the client stops reading ends there - on Bun, only for a request without a body. A static file's body isn't waited for.
   * Once per request; what `handle` returns after it is ignored, and a throw is logged.
   * Not for a transaction: it would commit after the reply has left.
   *
   * @example
   * config({ handle: ({ next, settle }) => db.session(() => settle(next()), client) });
   */
  settle(reply: Response | Promise<Response>): Promise<void>;
}

/** Server settings - the default export of the app's `index.ts`. */
export interface Settings {
  /**
   * How the server builds - default `"node"`: dependencies stay installed, and the app serves `dist/client`.
   *
   * `"fetch"` bundles every dependency, and the app serves pages from `env.ASSETS`.
   * Without a root `server.ts`, `dist/server/index.js` is a server on `PORT` or `port` (node), or a module exporting the app and `index.ts`'s named exports (fetch).
   */
  target?: "node" | "fetch";
  /** Port for dev and the default node server - production defaults to 3000, where the variable `PORT` wins; dev to Vite's, where `--port` wins. A `server.ts` listens where it likes. */
  port?: number;
  /**
   * Dev only, set in `index.dev.ts`: what the host would pass as `env`, such as a local database for `DB`.
   *
   * Called once per dev server, again after it throws - a change to it needs a restart.
   * Its live objects always come through; `process.env` and `.env` override its strings. `null` or `undefined` binds nothing.
   * Set in `index.ts`, it fails the dev server and the build.
   *
   * @example
   * settings.env = async () => ({ DB });
   */
  env?(): Partial<Env> | null | undefined | Promise<Partial<Env> | null | undefined>;
  /**
   * Middleware around every request the host forwards - `api/` calls and routes, pages and static files.
   *
   * Return a `Response` to answer, or nothing to pass: through `next()`'s reply if it was called, else by calling it.
   * Runs outside the request's scope - `Current`, `Cookies` and `get(Model)` throw here, and work inside `next()`.
   * A thrown `HttpError` answers its status, anything else a logged 500 - on a call, as a call's error.
   *
   * @example
   * config({ handle: ({ next }) => db.session(() => next()) });
   */
  handle?(args: HandleArgs): Response | void | Promise<Response | void>;
}

/** Types the server entry's settings - returns them unchanged. */
export function config(settings: Settings): Settings {
  return settings;
}
