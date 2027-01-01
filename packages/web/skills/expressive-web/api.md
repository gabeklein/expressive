# api/ - routes, gates, calls and entities

Details beyond [SKILL.md](SKILL.md#calls-routes-and-gates), which has the basic shapes.

## Files

- `(name).ts` is an HTTP route - verbs or a `default` - and the only module in the URL tree: `api/(logout).ts` → `/api/logout`, `api/photo/[id].ts` → `/api/photo/:id`. It may export helpers for other server modules. An export differing from a served name only by case (`post`), or `HEAD`, fails.
- Any other file is plain code - a helper, a store, calls - and exports anything; nothing but the calls the client imports is served. An `index.ts` is plain too, but for its `default`, its folder's gate; its calls are at the folder's path (`api/account/index.ts` → `/api/account/<name>`).
- Folders are plain - `api/account/` holds `(me).ts` at `/api/account/me`; the route at `/api/account` is `api/(account).ts` beside it. A `(name)/` folder fails, naming `(name).ts` beside a plain `name/`. `_` means nothing here.
- No name holds `"`, `:`, `*`, `#`, `?`, `%` or `\`.
- `api/` with no `app/` or `app.tsx`: a server alone - routes, gates, `handle`, `public/`; other paths 404, `dist/client` holds only `public/`'s files. No client imports a call, so none is served - write `(name).ts` routes. On the fetch target without `public/`, leave `assets` out of `wrangler.jsonc`.

## Params

- A `[name]` file is a route at that param, a `[name]/` folder holds the routes, calls and gate below it, `[...name].ts` a route taking the rest - a rest folder fails. One param per folder - `[id].ts` and `[id]/` are one - none named twice on a path, each an identifier.
- Handlers and gates get the params matched on their path as `this`, theirs and those above, typed by the author: `export function GET(this: { id: string })` - a function, not an arrow. Every value is a decoded string, a rest a `string[]` of decoded segments: no numbers, no defaults - check a number and throw `NotFound` yourself, and serve a bare path from its own route (`api/(page).ts` beside `api/page/[n].ts`).
- `Current.get().params` stays the raw, untyped match - a catch-all's rest in `"*"`.
- A stale `export const Params` on a route or gate fails, naming the `[name]` that replaced it.

```ts
// api/store.ts - plain code
export const photo = (id: string) => db.photos.find(id);

// api/photo/[id].ts
import { photo } from "../store";

export function GET(this: { id: string }) {
  return photo(this.id);
}

// api/account/(me).ts - behind account/index.ts's gate
export const GET = () => Session.get().user;

// api/(legacy).ts - mount a fetch handler (Hono, an auth library) on /api/legacy and below
export default () => legacy.fetch;
```

## Routes

- `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS` answer that method on the module's path. Other methods: 405 with `Allow`. HEAD runs `GET`, side effects included, without the body. OPTIONS is never synthesised - CORS and preflight go in `handle` or a folder gate. Logout is `POST`.
- Verbs other than `GET`/`HEAD`/`OPTIONS` refuse `Sec-Fetch-Site: cross-site` with 403.
- A throw other than `HttpError` in a route or gate: logged 500, message in dev only.
- `default` in a route: catch-all for every method on its path and below it where no deeper route matches - the rest in `Current.get().params["*"]`. Routes take no arguments, so return the handler - a returned function (from a verb too) is called with `(request, env, ctx)`. The path is not rewritten - give the mounted app its base path (`basePath("/api/legacy")`). Bind a `fetch` that needs `this`.
- No route for the path - a gate's or a plain module's included: JSON 404, never the shell.
- Exact, case-sensitive, on decoded segments (`/api/caf%C3%A9` → `api/(café).ts`); fixed beats a param beats a rest or `default`, no backtracking - `/api/admin/users` 404s under `api/admin/` without `(users).ts`. So `api/convoy/[id].ts` serves `/api/convoy/:id` under `api/convoy/index.ts`'s gate, and `api/convoy/(maker).ts` keeps `maker` from ever being an id. A bad `%` escape is 400; an empty segment never matches, except inside a rest after its first.
- Params arrive decoded, slashes included - never join one onto a file path.

## Gates

- A gate runs before every route and call below, and the route named for the folder beside it, on unmatched paths too. A thrown `HttpError` is its status as JSON `{ message }`, any other error a logged 500. Return a `Response` or fetch handler to answer, `Current.get().next()` to wrap. Sees its own folder's params; routes see the full match's.
- An index is `index.ts`, `.tsx`, `.js` or `.jsx`. `index.mjs`, `index.cjs` or `Index.ts` fails, and dev refuses every `api/` request until it's renamed.
- Verbs in an `index.ts` fail, and so does one with no `default` that exports anything but calls, classes and types (`export const gate`, `defualt`) - dev refuses the folder's requests until fixed. One with calls alone, or re-exporting from another module, has no gate - a misnamed async or re-exported gate passes unnoticed.
- More - what counts as a gate's Model, wrapping, replying: `expressive-rpc/gates.md`.

## Calls

- A call is `POST /api/<module>/<name>`, `content-type: application/json`, its body an object keyed by parameter name - one destructured parameter is the body itself, a rest one a key holding an array, none no body (an array by position also works - provisional). Reply: the value as JSON, 204 for `undefined`, or `application/problem+json` with `type` naming the error class.
- A call URL is always the call's: another method is 405, another content-type 415, `Sec-Fetch-Site: cross-site` 403. Parameter names are part of the wire. Always `POST` - export `GET` from a route to serve a GET. A route may export `Error` subclasses and types too.
- A plain module beside a same-named folder belongs to it: the folder's gates run before its calls. Its path is never a route - `(name).ts` beside it serves that. An imported call named like a route in the folder fails dev and the build.
- Folder gates run before a call as before a verb - a refusal rejects it with the gate's error, gate Models are `X.get()`-able in it, `next` wraps it.
- An `Error` subclass a plain module exports rejects on the client as the same class, fields kept - a gate's too. Any other error a call or its gate throws is a logged 500, message in dev only. A gate answering a call with its own `Response` - not JSON 2xx or 204 - rejects it with an `HttpError` of that status and its body text. An `Error` class only a route exports arrives as a plain `Error` with its message and fields - declare one the client must catch in the call file and import it into the gate. `type` and `detail` are the reply's: an error class declaring either fails the build.
- Only the calls client code imports are callable, in dev too - registered as the importing module is transformed, so a call nothing imports 404s. A namespace import, `export *` or a dynamic `import()` of the module takes all of its calls. The server build holds a plain module only through what reaches it - a route's or gate's import, or the client's calls and error classes by name - so one nothing reaches (fixtures, dev tooling) never ships.
- Static paths only: an imported call below a `[name]` folder fails dev and the build - take the id as an argument, or move the call to a `_` module, which takes params.
- The client may import a plain module's async functions, `Error` subclasses, [remote classes](#remote-classes) and types - importing any other name fails; only types from a route.
- Re-exports of other `api/` modules' calls and classes cross: `export * as orders from "./orders"`, `export { search } from "./catalog"`, `export *`. Each is served at its declaring module's path, under its gates, once the client imports it.
- A page guarded by a call in a required field: a `Redirect` subclass navigates too; any other error, 3xx `status` included, reaches `catch()`, and settling what it returns builds the route again. Every call still runs its gates.

## Remote classes

A plain `api/` module, an `index.ts` or a `_` module may export a class extending one a package's `rpc-runtime` exports. The page imports it and gets the package's client class; each use is one call to the server's class. `@expressive/orm`, `sql` and `postgres` entities are such classes - `api/notes.ts` in [SKILL.md](SKILL.md#database-classes), on a page:

```tsx
// app/(notes)/index.tsx
import { Route } from "@expressive/web";
import { set } from "@expressive/mvc";
import { Note } from "../../api/notes";

export default class Notes extends Route {
  notes = set(() => Note.query({}, 20), true);

  async add() {
    await Note.insert({ text: "Hello" });
    this.reset();
  }

  Index() {
    return (
      <>
        <button onClick={this.add}>Add</button>
        <ul>{this.notes.map(note => <li key={note.id}>{note.text}</li>)}</ul>
      </>
    );
  }
}
```

For a package's own classes: `expressive-rpc/classes.md#classes-from-a-package`.

- The package must export `./rpc-runtime`. Without one a class is as before: an `Error` subclass crosses, any other stays on the server.
- Served as `POST /api/<module>/<class>`, the name in kebab case (`UserProfile` at `user-profile`) - a `_` module's at its own path - under the folder's gates, as a call is: a refusal rejects with the gate's error. Another export, module or folder at that path fails dev and the build.
- Only a class client code imports by name is served, in dev too; a namespace import, `export *` or dynamic `import()` takes every one, and in dev so does a page of a plugin's file type (`.mdx`) importing the module directly. An import nothing uses still serves its class - take one used as a type with `import type`. The build drops the client class of one nothing uses.
- Plain modules, an `index.ts` and `_` modules - one in a route stays on the server, as all its exports do. Re-exported by another `api/` module, it is served where it is declared, under that folder's gates.
- Static paths only in `api/`: an imported class below a `[name]` folder fails dev and the build. In a `_` module of a `[name]/` folder its calls fill params from the page, as that module's do.
- Generation loads the class blank: extend it or build a `Query` on it at module scope, call its statics and await the query from methods. One read or awaited as a route module loads, or in a route's field initialiser, fails generation.
- Prerendering loads the client class from `rpc-runtime`. A send during a page's render is a call - that page stays in the browser.
- A class whose base has no `static server`, or whose `server` throws, is async or returns no function, answers its own calls 500 - naming it in dev - at the first call, not at startup. The module's other calls run.
- Dev follows edits to the class's module. Restart after changing a package's `rpc-runtime` or `package.json`.

## What fails

- Fail dev and the build: a route with no verbs and no `default`, or both; a class gate; verbs in a plain module or an `index.ts`; an `export const Params`; `export *` in a route (build only - list verbs by name); a `(name)/` folder, a `[...name]/` folder, a param it can't name, a name starting with `:` or `*`; two of a kind on one path (`api/(dev).ts` + `api/(dev).tsx`); one error class name exported by a gate and a route on one path (build; dev logs on save); `app/api/`, `app/api.tsx`, `public/api/` beside `api/`, any case; a client import - through aliases too - of anything but types from a route, or of a plain module's name that isn't a call or `Error` class, a call under a param, a call named like a route in its folder, or an error class or call another module on its path exports too.
- Dev loads routes per request on the module runner - edits to routes and their helpers, and added, removed or renamed files, land on the next one. A server edit runs that file and its importers again; Models made at a file's top level with `X.new()` keep their state (`expressive-dev/SKILL.md#server-edits-in-dev`). A page open stays as it is, and calls run the new code; it updates as calls, their signatures or served classes are added, removed or changed. A save logs these errors; a broken route's requests answer a 500 naming it; a helper that doesn't parse fails only the routes importing it. Never prerendered.
