# Gates, Current and Cookies

Details beyond [SKILL.md](SKILL.md#gates).

## Model gates

An index's default Model gates every call in its folder and below. Each request builds its own instance, root first, and its `new()` refuses by throwing.

```ts
// api/index.ts
import { Model } from "@expressive/mvc";
import { Current, Unauthorized } from "@expressive/rpc";

export default class Session extends Model {
  token = "";

  protected new() {
    const token = Current.get().request.headers.get("authorization");
    if (!token) throw new Unauthorized("Sign in first.");
    this.token = token;
  }
}
```

Calls one request runs share its instances, which end with the request.

## Function gates

Run before each call in its folder and below, root first. Every Model it activates is this call's own: in reach of `.get()` in the call and in inner gates, waited on until ready, and destroyed when the call ends. For a check with no Model: `if (!isAdmin()) throw new Forbidden()`.

- A failed `new()` refuses with its own error and status, and is not reported elsewhere.
- A Model counts when it activates during the gate or while one it activated settles, after an `await` too - `X.new()`, or `new X()` then `.set()`.
- Two copies of `@expressive/mvc` in one server refuse every gated call and every route, once the second has made a Model, with a logged 500: a gate can't wait on the other copy's Models. `npm ls @expressive/mvc` shows them - install one version, and make it a peer dependency of any package of yours using it.
- Nothing is cached across calls - keep a costly check (verifying a token) behind a long-lived service, built at module scope: one first built inside a gate is the call's, and destroyed with it.
- Returning nothing passes. Returning a `Response`, or a fetch handler (`() => app.fetch`, called with `(request, env, ctx)`), answers instead and the call never runs - its reply goes out as is: a 2xx JSON reply resolves as the call's value, anything else rejects with an `HttpError` carrying its status. Any other return value - `true`, `false`, `null`, a Model - refuses with a logged 500 naming the gate, so `() => void Session.new()`, not `() => Session.new()`. A fetch handler that returns nothing passes.
- `Current.get().next()` wraps the call: it waits for the gate's Models (refusing if one failed), runs everything below once, and resolves with the call's reply - its error reply too, rather than rejecting. Returning nothing after it passes that reply on:

  ```ts
  export default async () => {
    const reply = await Current.get().next();
    if (reply.status >= 500) await audit(reply.status);
  };
  ```
- Share a gate by exporting it again: `export { default } from "../lib/guard"`, or an import as the default. `export *` carries no default, and fails where it leaves one out, as does a type-only or CommonJS one. An empty index fails too - delete it for no gate. One index per folder: `index.ts`, `.tsx`, `.js`, `.jsx`, `.mts` or `.mjs`. A gate that loads as no function or class refuses its folder - in a build, the server throws as it starts.

## Replying from a gate or route

In a gate, and in a [server entry](server.md#server-entry)'s routes, `Current.get()` also reads the body and decides the reply:

```ts
const { json, send } = Current.get();
const event = await json(Event.parse);   // the check types it; a throw refuses with BadRequest
await send(200);                         // the reply leaves
await process(event);                    // after-work
```

- `json(check?)` parses a `application/json` or `+json` body, `undefined` when empty; anything else, invalid JSON or a throwing `check` rejects with `BadRequest` (an `HttpError` from `check` keeps its status). `text()` reads it as a string. Both cap the body at 1 MB (`PayloadTooLarge`). `request` reads the same once-buffered body, uncapped.
- `send(body?)` or `send(status, body?)` decides the reply and resolves once it has left; code after it is after-work, handed to the host's `ctx.waitUntil`. A number is a status, a `Response` the whole reply; plain objects, arrays, numbers, booleans and `null` go as JSON, a string as text, bytes, `Blob`, `FormData`, `URLSearchParams` as `Response` takes them, a `ReadableStream` or async iterable streamed, each pull in the request's scope and the async context of the `send`, a database session included, the scope open until the stream ends - so is the body of a `Response` made in a database session given a client. That reads it through a stream of its own, without the length a runtime gives a body it knows - a `fetch`ed `Response` returned as is passes untouched; send other large downloads outside the session. In no such session, a `Response`'s own stream does not hold the scope, and may be pulled outside it: query before building it. Nothing is 204. A Model, a class instance, a `Map` or a `bigint` throws - send its values. `Current.send(...)` is sugar.
- Once a gate calls `send`, nothing below it runs. A second `send`, or `setHeader` or `next` after one, throws. In a call `send`, `json`, `text` and `next` throw - a call answers with its return value.
- `background(task)` keeps the request's scope, the host and, under `settle` on a dev app's `handle`, the database session open until `task` settles. It takes a promise already started and returns nothing, in calls, gates and routes; a rejection is logged. `ctx.waitUntil` does the same. Not durable - a host that stops drops it.
- `ctx` is the host's execution context, with stand-ins where it lacks a member - `waitUntil` logs a rejection. `params` is what the host matched, `{}` in a call.
- Headers and cookies join the reply of the layer that set them - a gate's set after `await next()` reach its own reply once.

## Cookies

```ts
// api/auth.ts
import { Unauthorized } from "@expressive/rpc";
import { AppCookies } from "../lib/cookies";

export async function login(user: string, password: string) {
  const session = await sessions.open(user, password);

  if (!session) throw new Unauthorized("Wrong password.");

  AppCookies.set({ session: session.id });
}

export async function logout() {
  AppCookies.set({ session: undefined });
}
```

- `AppCookies.get()` is this request's instance - one per request and class, built from its `cookie` header. Reads see this call's writes.
- `AppCookies.set({ ... })` is sugar for `AppCookies.get().set({ ... })`. When the call replies, each field that changed goes out as `Set-Cookie`, and one set to `undefined` is removed with the path and domain it was set with. It goes out on a failure too, and a gate's `new()` can use it.
- `static options` holds per-cookie options by field: `maxAge` (seconds), `expires`, `path`, `domain`, `secure`, `httpOnly`, `sameSite`, `partitioned`. Values are strings, URI-encoded on the wire.

Set-Cookie reaches a browser's cookie jar on its own; a cross-origin client needs `credentials: "include"` in its `transport`.

## Current

`Current` is the lower level, for adapters and libraries: `.request`, `.url`, `.cookies` (every cookie as sent, undeclared ones included), `.env` (the built server's second `fetch` argument, the plugin's `env` in dev, `{}` without; type it with `declare module "@expressive/rpc" { interface Env { API_KEY: string } }`), `.ctx` (the third) and `setHeader(name, value)` for any other reply header - the reply's own (`content-type` and the like) win; read one on the client through `configure({ reply })`.
