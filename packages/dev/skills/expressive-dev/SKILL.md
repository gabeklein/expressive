---
name: expressive-dev
description: The base of an Expressive app over Vite (@expressive/dev) - expressive dev and dev build serving an api/ folder alone, with routes, gates, settings and a server entry. Use when a project installs @expressive/dev without @expressive/web, or when writing a package that shows an app's pages its own way.
---

# @expressive/dev

`expressive dev` and `expressive dev build` for a project with only `api/`. An app with pages installs `@expressive/web`, which brings this package - its skill is `expressive-web`, and its app imports nothing from here. `app/` or `app.tsx` without it stops both commands.

```bash
npm install @expressive/dev @expressive/mvc
```

tsconfig `include`: `["api", "index.ts", "index.dev.ts", "env.d.ts"]`.

## Layout

```
api/                 (name).ts is a route, anything else plain code
  (hello).ts         /api/hello
  photo/[id].ts      /api/photo/:id    a param - no parentheses
  files/[...rest].ts /api/files/*
  admin/index.ts     default: the gate for admin/ and what is below
  store.ts           plain code, never served
index.ts             optional settings
index.dev.ts         optional, dev only: settings plus env()
server.ts            optional server entry
public/              static files
```

Any address that is neither a route nor a file is a 404. Calls - `api/` functions a client imports - need pages, so they are `@expressive/web`'s.

## Routes and gates

A route exports a function per method. It returns a `Response`, or a value sent as JSON. Params are strings on `this`; the request is on `Current`.

```ts
// api/photo/[id].ts
import { Current, NotFound } from "@expressive/dev/server";

export async function GET(this: { id: string }) {
  const size = Current.get().url.searchParams.get("size");
  const photo = await find(this.id, size);

  if (!photo) throw new NotFound();
  return photo;
}
```

- A thrown `HttpError` (`BadRequest`, `Unauthorized`, `Forbidden`, `NotFound`, …) answers its status with `{ message }`. Anything else is logged and answers 500.
- A method the module lacks replies 405; `HEAD` runs `GET`. A verb other than `GET`, `HEAD` or `OPTIONS` from another site is a 403. `OPTIONS` is not answered for you - CORS goes in `handle` or a gate; dev turns off Vite's unless your Vite config sets `server.cors`.
- A `default` in place of verbs answers every method on its path and below. Return a fetch handler to mount an app there: `export default () => legacy.fetch` in `api/(legacy).ts` - the path is not rewritten.
- `Current.get()` also has `json(check?)`, `text()`, `cookies`, `setHeader()`, and `send(status, body?)`, after which the function keeps running once the reply has left. `Cookies` declares cookies as fields. Both: `expressive-rpc/gates.md#replying-from-a-gate-or-route`.
- A folder's `index.ts` default export is its gate, run before everything below it, outermost first. Throw to refuse:

```ts
// api/admin/index.ts
import { Current, Unauthorized } from "@expressive/dev/server";

export default () => {
  const key = process.env.ADMIN_KEY;

  if (!key || Current.get().request.headers.get("authorization") != `Bearer ${key}`) throw new Unauthorized();
};
```

- An `index.ts` without a `default` fails the build, and dev refuses its folder's requests - put helpers in another file.
- Returning nothing passes. A returned `Response` or fetch handler answers, anything else (`true`, `false`, a Model) refuses with a logged 500; `await Current.get().next()` runs everything below and resolves its reply.
- A Model a gate activates (`Session.new()`) is found by `Session.get()` below it until the request ends; its async `new()` may throw to refuse.

## Settings

```ts
// index.ts
import { config } from "@expressive/dev";

export default config({ port: 8080, handle: ({ next }) => db.session(() => next()) });
```

- `target`: `"node"` (default) or `"fetch"`, which bundles every dependency.
- `port`: dev and the default node server.
- `handle({ request, env, ctx, next, settle })`: middleware around every request. Return a `Response`, or nothing to pass. One that wraps the app returns the wrapper's result, with `next()` called inside.
- `settle(next())` in `handle` sends the reply at once and resolves when its body and all after-work (`send`, `Current.get().background(task)`, `ctx.waitUntil`) are done. Use it wherever the session gets its own client: `db.session(() => settle(next()), client)`.
- `env` from `@expressive/dev` reads `.env` files. `expressive env` writes its types to `env.d.ts`. `index.dev.ts` sets `settings.env`, the bindings `handle` gets in dev.

## Commands

```
expressive dev                 dev server; an edit runs that file and its importers again, keeping Models
expressive dev --port <n>
expressive dev build           dist/server/index.js
node dist/server/index.js      run it - on the variable PORT, else index.ts's port, else 3000
```

Where no AGENTS.md, CLAUDE.md or installed `expressive` skill points to the guides in `node_modules`, `expressive dev` asks at the terminal, each start until answered, whether to add a note to AGENTS.md. With no terminal or answer it prints the guide to read and changes nothing. A no stops both, as does CI.

### Server edits in dev

A save runs that file again and the files importing it. Variables and static fields there start over. A Model made at a file's top level with `X.new()` keeps its state, runs edited methods, and has its listeners registered once.

A Model starts over - destroyed, then made again - when:

- its fields, constructor or `new()` changed, or what a field reads did - a value, a method it names even in a callback, a statement changing that value. Methods match by name, and any edit to the file of an imported class counts where a field calls one of its methods. A function or `import *` from a file that ran again counts as changed;
- it holds an instance of a class that started over, in a field or an array, plain object, `Map`, `Set` or class of the app's own there. Its file runs again for it. A holder keeping it in a `#private` field, a closure or a package's object goes on with a destroyed one;
- a field reads an object, array, `Map` or the like which a file that ran again makes, alike or not - the old one would no longer be the one others change. `max = limits.max` reads the number alone, `() => limits.max` and `kinds.map(…)` the object. So one naming an object of its own file starts over on every edit there - move that to a file of its own;
- its arguments changed, or include a function or a variable's object. Data written in the call compares by content;
- its file runs again and its class has `#private` members, or is a `const X = class` or an unnamed default export.

The terminal names what started over. An edit to a method `new()` calls starts nothing over. Nor does one to a statement changing data another file declares. After that, or wherever state looks wrong, type `r` and enter in the terminal - the server restarts with all of it made again, files on disk and database servers aside.

Models of one class in a file are told apart by the variable each is made for - a renamed one starts over - and by order within one variable, or without any.

- Keep state in a Model - a `Map` or variable at a file's top level starts over with it, and so does `new X()`.
- Start a timer, socket or listener in an effect declared in `new()`, returning its cleanup - else each start over leaves one more running. One outside a Model stops with `import.meta.hot?.dispose(() => clearInterval(timer))`.

```ts
class Feed extends Model {
  rows: Row[] = [];

  protected new() {
    this.get(() => {
      const poll = setInterval(() => this.load(), 5000);

      return () => clearInterval(poll);
    });
  }
}
```

- An edit to a table's fields makes its connection again. Rows stay. An in-memory SQLite or PGlite copies them as the new connection is awaited, and starts empty, saying why, where one no longer fits - as with a new column which is neither nullable nor has a default. A transaction open at that moment fails and rolls back, and its function's later statements throw.
- A file renamed, deleted or no longer imported ends its Models.
- A file first imported during a request runs outside it: `Current` and any `AsyncLocalStorage` read in its functions, not at its top level.
- While a file fails to run, routes using it fail and all state stays.
- A change to `.env` or the Vite config restarts the server, state included; an installed package needs that done by hand. `server.hmr: false` in a Vite config turns all of this off.

A root `server.ts` replaces the built entry. It imports the app from `@expressive/dev/fetch` (`{ fetch(request, env?, ctx?) }`) or `@expressive/dev/node` (a Node listener), which exist only in a build.

`expressive()` from `@expressive/dev/vite` is the same host for a hand-written Vite config; under `expressive dev` it gives way to the command's.

## Another platform

For a package that shows pages its own way, never an app. Unstable.

```ts
// the package's command file, its "expressive" bin
import { main } from "@expressive/cli";
import { Dev, Platform } from "@expressive/dev/command";

class Native extends Platform {
  name = "@acme/native";
}

Dev.for(Native);

export default main(import.meta, Dev, { as: "expressive", name: "dev" });
```

`Platform`'s members and what the package must export are JSDoc on hover. The scan of `app/`, its route rules, `Route` and `Router` stay this package's. A project takes one platform - a second fails `dev` and `dev build`.
