# Server entry, your own server, deploy

## Server entry

To put routes beside the calls - cookies, uploads, downloads, streams, a `scheduled` handler or Durable Object classes - write the server yourself and name it:

```ts
// vite.config.ts
export default defineConfig({ plugins: [rpc({ entry: "server.ts" })] });
```

```ts
// server.ts
import { handle } from "@expressive/rpc/calls";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/health") return Response.json({ ok: true });

    return (await handle(request)) ?? env.ASSETS.fetch(request);
  },
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {},
};

export { Room } from "./room";   // a Durable Object, say
```

- `handle(request)` answers a call and gives anything else `undefined`. Pass the request as received - under `rpc({ base })` it matches the prefix itself.
- The entry and the calls share one copy of every module, in dev and in the build.
- The entry's `fetch` runs in the request's scope, as a call does: `Current.get()` is the request and a `Cookies` subclass reads and sets cookies in any route, what it sets joining the route's response. `json`, `text` and `send` work there ([Replying](gates.md#replying-from-a-gate-or-route)); returning nothing passes on, and `next` throws. A folder's gate is the calls' - a route checks its own access.
- `vite build` bundles the entry as `dist/server/index.js`, its other exports included.
- In dev the entry's `fetch` runs on every request before Vite, with `ctx.waitUntil` logging a rejection. `env` is `rpc({ env })`'s result (say, wrangler's `getPlatformProxy().env`) plus an `ASSETS` that hands the request back to Vite.
- In Hono, `handle` is middleware - `undefined` falls through to `next()`. Hono's `mount()` would strip the prefix and wants a handler that always returns a `Response`; neither fits, so skip it:

  ```ts
  const app = new Hono<{ Bindings: Env }>();

  app.use(async (c, next) => (await handle(c.req.raw)) ?? next());
  app.get("/api/health", c => c.json({ ok: true }));
  app.notFound(c => c.env.ASSETS.fetch(c.req.raw));

  export default app;
  ```
- `@expressive/rpc/calls` is the server's: a client import fails the build, and a call to `handle` outside a server the plugin builds or runs throws. One rpc dev server per process serves it.
- `@expressive/rpc/protocol`, and `@expressive/rpc/vite`'s named exports beside the plugin, are for hosts and generated code, not app API.

## Your own server

Where the app already runs a server - Bun, Node, a Worker - the calls can live in it, and the plugin is not needed. `route(gate, children)` from `@expressive/rpc/http` is a gated layer, a plain object a path segment, a function a call; `handler(tree)` answers them:

```ts
// server/api.ts
import { route } from "@expressive/rpc/http";

export const api = route(() => void Session.new(), {
  claim: { search, create },
  admin: route(Admin, { users: { ban } }),
});
```

```ts
// server/index.ts - Bun
import { handler, scoped } from "@expressive/rpc/http";
import { api } from "./api";

const calls = handler(api, { base: "/api", errors: { Duplicate } });

Bun.serve(scoped({
  port: 8787,
  async fetch(request: Request) {
    return (await calls(request)) ?? routes(request);   // streams, uploads, files
  },
}));
```

```ts
// client
import { client } from "@expressive/rpc";
import type { api as Api } from "../server/api";

export const { api } = client<typeof Api>({ base: "/api", errors: { Duplicate } });

await api.admin.users.ban(7);
```

- `handler(tree)` gives a request that is not a call `undefined`. It knows calls by position only: the typed `api` client sends arrays, and an object body gets a 400 (provisional). `Current`, `Cookies` and gates work in its calls as under the plugin; `scoped(app)` gives the app's own routes the same scope, what they set joining their response.
- The process loads its call modules itself - a long-lived job queue, db handle or `bun:sqlite` is shared with the calls.
- Import the tree as a type only - a value import ships server code to the client. Error classes come from a module both sides import.
- In dev, proxy the base to the server: `server: { proxy: { "/api": "http://localhost:8787" } }` in `vite.config.ts`.
- A gate is a function or Model class; it runs before every call beneath it.
- After the first `handler` or `scoped`, a static `Model.get()` outside a call throws - instructions (`get(JobManager)`) and Models' own lookups are unaffected.

## Build and deploy

Under the plugin, `vite build` emits `dist/client` and `dist/server/index.js`, a self-contained bundle holding only the calls the client imported - the app's entry, or by default `export default { fetch(request, env) }`, which hands non-call requests to `env.ASSETS` when bound, else 404. `cloudflare:` imports stay external. A server-side `import()` of a bundled module is inlined, still evaluated on first use.

It runs anywhere `fetch(request)` does - Workers is one target, not the default.

- **Cloudflare Workers:** `main: "dist/server/index.js"`, `compatibility_flags: ["nodejs_compat"]` (required), `no_bundle: true`, `assets: { directory: "dist/client", binding: "ASSETS", run_worker_first: true }`.
- **Node:** `toNode(server.fetch)` from `@expressive/rpc/http` is a `(req, res, next?)` handler - `next` gets what the server answers `undefined`; serve static files yourself.
  - It mounts in Express (or Firebase Functions' `onRequest`) like any middleware: `app.use(toNode(server.fetch))`.
  - To keep `node_modules` installed rather than bundled - native or heavy packages like `pg` and `firebase-admin` - set the server environment's own externals; rpc then bundles only the calls and what you name:

    ```ts
    export default defineConfig({
      plugins: [rpc()],
      environments: { rpc: { resolve: { noExternal: [] } } },   // or ["@expressive/rpc"] to bundle rpc too
    });
    ```

- **Bun:** `Bun.serve({ port, fetch: server.fetch })`, or call it from your own `fetch` and serve `dist/client` beside it. `env.ASSETS` is unbound, so a non-call is a 404 unless your `fetch` answers it.
