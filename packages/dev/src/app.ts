import type { Env, ExecutionCtx } from "@expressive/rpc";

const UNBUILT = "@expressive/dev/app is the built app - `expressive dev build` makes it for server.ts. Dev serves the app itself and never runs server.ts.";

/**
 * The built app for a root `server.ts`: `handle`, then `api/` calls and routes, then pages and static files.
 *
 * `fetch`'s `env` is the request's bindings and `ctx` the host's execution context - a host's `fetch(request, env, ctx)` passes both.
 * Pages and files come from `env.ASSETS` on the fetch target, from `dist/client` on node, where `env` layers over `process.env` and the `.env` files.
 * Only `expressive dev build`'s server bundle has it: a client import fails the build, any import fails `expressive dev`, and elsewhere - a unit test - `fetch` throws.
 *
 * @example
 * const worker = { ...app, scheduled: (event: unknown, env: Env) => sweep(env) };
 */
const app: { fetch(request: Request, env?: Env, ctx?: Partial<ExecutionCtx>): Promise<Response> } = {
  async fetch() {
    throw new Error(UNBUILT);
  },
};

export default app;
