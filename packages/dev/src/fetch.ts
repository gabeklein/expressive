import type { Env, ExecutionCtx } from "@expressive/rpc";

const UNBUILT = "@expressive/dev/fetch is the built server app - `expressive dev build` makes it for server.ts. Dev serves the app itself and never runs server.ts.";

/**
 * The built server app as a fetch handler, for `server.ts`.
 *
 * Covers `handle`, then `api/` calls and routes, then pages and static files - `env` is the request's bindings, `ctx` the host's execution context.
 * The name is the interface, not the deploy target: Bun imports it on the node target too.
 * Pages and files come from `env.ASSETS` on the fetch target, from `dist/client` on node, where `env` - a plain object - layers over `process.env` and the `.env` files.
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
