# Route naming, params and the call wire

A design note on how `@expressive/dev` reads names in `app/` and `api/`, how a route declares its URL params, and what a call looks like on the network. It follows the `feat/dev-serve` trunk: calls already live in `/api` ([api-calls.md](api-calls.md)), and `app/` is frontend only ([route-defaults.md](route-defaults.md)).

## The recipe

What a new user reads once this lands.

```
app/
  index.tsx           /
  about.tsx           /about
  blog.tsx            /blog/:slug               export const Params = { slug: "" }
  room/
    index.tsx         /room and /room/:id       export const Params = { id: "new" }
    notes.tsx         /room/:id/notes
  convoy/
    index.tsx         /convoy                   the list
    maker/index.tsx   /convoy/maker/:id         export const Params = { id: "" } - a static name wins
  convoy.tsx          /convoy/:id               export const Params = { id: "" } - the detail, under convoy/index
  _ui/                private: components, helpers, fixtures
  format.test.ts      never a route

api/
  account.ts          calls: POST /api/account/rename
  account/
    index.ts          verbs: GET /api/account; its default is the gate for account/ and account.ts
    avatar.ts         verbs: GET /api/account/avatar/:id
  _db.ts              private helper
```

A **gate** is an `index.ts` `default` in `api/` that runs before every request into its folder and can refuse it.

```tsx
// app/room/index.tsx
import { Model } from "@expressive/mvc";
import { enter } from "../../api/room";

/** URL params for everything in room/. */
export const Params = {
  /** The room's id - "new" at the bare /room. */
  id: "new"
};

export default class Room extends Model {
  name = "";

  protected async new() {
    this.name = await enter(Params.id);
  }
}

export function Page() {
  const { name } = Room.get();

  return <h1>{name}</h1>;
}
```

```tsx
// app/room/notes.tsx
import { Params } from ".";

export function Page() {
  return <h1>Notes for room {Params.id}</h1>;
}
```

```ts
// api/account.ts - calls
export async function rename(name: string) {}         // POST /api/account/rename  { "name": "bob" }

// api/account/avatar.ts - verbs
export const Params = { id: "" };
export const GET = () => avatar(Params.id);           // GET /api/account/avatar/42
```

- **A plain name is a route.** No parens or brackets.
- **`_` makes a file or folder private,** along with everything below it.
- **A route's URL params are its `Params` export,** read by importing it.
- **A module in `api/` serves verbs or calls, never both.**
- **A call is an ordinary request:** a path of its own, a JSON body, a JSON reply. Nothing on the wire names the framework.

A planned `expressive routes` command will print the URL table.

## Names

| Name | Meaning |
| --- | --- |
| `name.tsx` / `name.ts` | A route at `name`, if its exports make it one |
| `index.tsx` / `index.ts` | The folder's own path. In `api/`, its `default` is the folder's gate |
| `name/` | A folder of routes below `name` |
| `_name`, `_name/` | Private, at and below. Never a route, never callable, never importable by the client from `api/` |
| `*.test.*`, `*.spec.*`, `*.d.ts` | Never routes |

- **`app/`:** a file is a route when it exports a route role (`default`, `Page`, `Layout`, `Loading`, `Catch`). A plain `format.ts` that exports none of them is a support module, so `_` is only needed where a file looks like a route but shouldn't be one.
- **`api/`:** a file is a verb module, a call module, or, with `_`, a helper.
- **`name.tsx` beside `name/index.tsx`:** both serve `/name`, so having both is a build error - unless `name.tsx` declares a required param, which puts it below the folder (see Params). The same goes for two `api/` verb modules.
- **The same `_` rule covers MDX:** every `.mdx` file is a page unless it, or a folder above it, starts with `_`.

Why `_` and not parens: it's the familiar opt-out (Next private folders, Astro, Jekyll, Sass partials), it's rare where parens were on every route, and it carries over to MDX, where `(about).mdx` can't.

## Params

A route declares its URL params as an exported object literal. Each key is a segment, in order, and each value sets the type and default.

```ts
export const Params = { id: "" };                 // required: /room/7 → "7"; /room is a 404
export const Params = { id: "new" };              // /room/7 → "7"; /room → "new"
export const Params = { page: 1 };                // /list → 1; /list/3 → 3; /list/x is a 404
export const Params = { year: "", month: "01" };  // /blog/2024 → month "01"
export const Params = { path: [] as string[] };   // rest: /docs → []; /docs/a/b → ["a", "b"]
```

**Values:**
- **An empty value, `""` or `0`, means the URL must supply the segment.** So `{ page: 0 }` can't mean "default to page 0".
- **Any other value is what the bare path gets.**
  - A default doesn't redirect: `/room` and `/room/new` render the same thing. A page that wants one canonical URL throws a `Redirect`.
  - They're still different paths, so moving between them rebuilds the default, as any param change does.
- **The value's type is the param's type.**
  - A string or number value converts the segment.
  - A string array is a rest param: last, and never required.
  - Any other value is a build error.
- **Only trailing params can have defaults.** `{ year: "2024", month: "" }` is a build error, since a missing middle segment can't be told apart from a missing last one.
- **The build reads the object literal from the route file.** A spread, a computed key or an imported object is a build error.
- **Named params aren't on the root `index`,** which has no segment of its own - a build error. A rest param is (see below).

**Where it applies:**
- **On a leaf,** `blog.tsx` with `{ slug: "" }` serves `/blog/:slug`.
- **On a folder's `index`,** the whole folder moves below its params. `room/index.tsx` with `{ id: "new" }` serves `/room` and `/room/:id`, and `notes.tsx` beside it serves `/room/:id/notes`. A folder with params doesn't also serve children without them, so `/room/notes` is room "notes".
- **Beside a folder of its name, a leaf with params nests in it.** `convoy.tsx` with `{ id: "" }` serves `/convoy/:id` under `convoy/index.tsx`'s `default`, `Layout` and `Catch`, and the index's `Page` is the list at `/convoy`. Every `/convoy/*` URL passes through `convoy/index`.
  - A detail with routes of its own (`/convoy/:id/log`) still needs the param on the index, which moves the folder below it.
  - A folder index that declares `Params` too is a build error: `/convoy/…` would be either.
  - A leaf with no required key (none, or all defaulted) beside an index page is the `name.tsx` beside `name/index.tsx` error - both serve `/convoy`.
- **A static name wins over a param at its level.** Matching tries static names first, in the router and the server's page match alike, so a param never takes a static sibling's name. Beside `convoy/maker/index.tsx` with `{ id: "" }`, `/convoy/maker/3` is the maker, and `/convoy/maker` is a 404 in `convoy/index`'s `Catch` - never convoy "maker".
  - The trade-off: a param can't take a static sibling's name. An id that might collide needs a prefix or another level.
  - A default still covers a single fixed value (`{ id: "new" }` instead of `room/new.tsx`).
- **A rest param on an `index`, the root's included,** gets what the routes below leave. The routes below match first; the index's `Page` gets the rest:

  ```tsx
  // app/index.tsx
  export const Params = { path: [] as string[] };
  export const Page = () => Params.path.length ? <Legacy/> : <Home/>;
  ```

  - That serves a 200 and needs no `Catch`. Only a path no route fits reaches it: one that fits a param route but fails it - a non-number, a static sibling's name - still 404s in the parent's `Catch`.
  - A folder below with a `Catch` keeps its unmatched paths, unless a param sits on or above it - the router's 404 route doesn't claim under a param, so those reach the rest page.
  - The rest stands alone in the index's `Params`, and the index must export `Page` - otherwise a build error.
  - Only the `Page` reads it, being the route it's bound to. The index's `default` and `Layout` sit above the routes below, so the rest isn't theirs.
- **On an `api/` verb module,** the same way. Its verbs read `Params`.
- **Not on a call module.** Calls live on static paths, and their arguments go in the body.

**Matching and 404s:**
- **The server matches as the router does.** A page path is a 200 when a fixed pattern takes it, static names first. Otherwise the deepest rest pattern decides - a folder's `Catch` claiming its unmatched paths counts as one, and gives a 404, unless a param sits on or above the folder.
- **Conversion is part of matching.** A missing required segment or a non-number doesn't match the route, so the URL is unmatched in the parent folder, and the parent's `Catch` shows the 404. Nothing at the route's level loads, because a generated check runs ahead of the module's lazy loader.
- **The router stays as it is.** A defaulted param is generated as two routes sharing one set of modules, the bare path and the param path. The router gains no optional-segment syntax.
- **Relative navigation from a bare path fills the default.** On `/room`, a link to `notes` resolves to `/room/new/notes`, not to room "notes", and `goto({ … })` fills defaulted params the same way.
- **Prerender:** a defaulted bare path prerenders like a static one. A required or rest param still needs `paths()`.

**Reading:** `Params` is navigation info, not state - it says where the user is now. A Model digests it while it's built, and since the level's `default` is built once per visit (a param change is a new visit), what it digests is right for its lifetime. Reads that can't be tied to a visit throw instead of guessing.

- **Import it:** `import { Params } from "."` in the folder, or `from ".."` one level up. It's typed from the literal, and JSDoc on a key shows on hover where it's read.
  - dev's plugin redirects the import to a small generated module, so a child's chunk doesn't pull in the index's Model and calls.
- **It composes.** Each `Params` is bound to its own route level, so a page reads several levels side by side, even with the same key at two of them:

  ```ts
  import { Params as Org } from "../..";    // app/org/index.tsx: { id: "" }
  import { Params as Team } from "..";      // app/org/team/index.tsx: { id: "" }

  Org.id; Team.id;                          // /org/acme/team/core/members → "acme", "core"
  ```

- **In `api/`,** a verb's read resolves through `Current`, the request's scope, and holds across `await`.
- **In `app/`, in the browser and in prerender alike,** a read resolves through the route at that level, and only where that route is certain:
  - **During a render under the route.** That covers its `default`, `Layout`, `Loading`, `Page` and child routes.
  - **While dev builds the level's `default`:** its field initialisers and the synchronous part of its `new()`. Other Models don't have that window, because mvc has no "being built" scope to hook. They take the value from the default (`Room.get()`) or read it in render.
  - **Anywhere else it throws,** after an `await`, in an event handler or detached callback, or in a class `Page` or `Layout`'s field initialisers: "`Params` is read during a render or while the route's default is built - copy it then: `const { id } = Params`".
  - **From a module that isn't an ancestor of the reader,** it throws too. Each generated route carries its module's tag so the lookup can tell.
- **Which reads stay fresh:**
  - A read during a render subscribes like any other, so a param change re-renders.
  - On a param change, only the level's `default` is rebuilt. A class `Page` reconciles in place, so state that depends on a param belongs on the default, which digests it while it's built. Recipes put it there.
- **On a route that no longer matches,** such as a screen held during a transition, a read returns the last values it matched. A held screen never sees the next page's params, and never `undefined`.
- **A `Catch` at the level** reads that level's params when the error came from inside it. The 404 for an invalid segment shows in the parent's `Catch`, where this level isn't an ancestor, so a read there throws.

## `api/` modules

**A verb module** exports uppercase verbs (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`) or a `default`, and may export `Params`, `Error` subclasses and types.
- **In an `index`,** `default` is the folder's gate and sits beside the verbs.
- **Elsewhere,** `default` answers every method for the module's path and everything below it, which replaces `[...].ts`. A module exports verbs or that `default`, not both, as today.
- **Dispatch:** a path that matches but has no verb for its method gets a 405.
- **It's server only:** the client importing anything from it is a build error.

**A call module** exports async functions, `Error` subclasses and types.
- Each function is a call. The client imports it and gets a typed stub.
- Only functions the client build imports are endpoints, as today.
- It has no `default` and no `Params`, and an `index` is never a call module.
- A call module below a folder with params is a build error: calls live on static paths, so a call that needs an id takes it as an argument.

**Mixing is a build error:** "`api/account.ts` exports both verbs (`GET`) and calls (`rename`). Move the verbs to `api/account/index.ts` and keep the calls here." Keeping them apart gives:
- **One argument convention per file.** Verbs read `Params` and the request; calls take their parameters.
- **A plain client rule:** everything a call module exports is importable, nothing a verb module exports is.

**A call file beside a folder of the same name belongs to it.** `api/account.ts` is in `api/account/`'s scope, so the folder's gate covers its calls. This lets one resource have `GET /api/account` (in `account/index.ts`) and calls under `/api/account/…` (in `account.ts`).
- **Calls take their URLs first.** `POST /api/account/rename` is always the call. It's never `account/index.ts` with `Params = { id: "" }` and `id = "rename"`. A request to a call URL that the call refuses (wrong method or content-type) is answered there, not passed on.
- **A call name that matches a route in the folder is a build error,** for example `rename` beside `account/rename.ts`.
- **Root-level calls need a file:** `api/session.ts` serves `/api/session/<fn>`.

## The call wire

```
POST /api/account/rename
content-type: application/json

{ "name": "bob" }
```

- **Path:** the module's path, then the function's name.
- **Body:** a JSON object keyed by parameter name. The build reads parameter names from the source.
  - **A single destructured parameter is the body itself:** `create({ title, done })`.
  - **A destructured parameter beside others is a build error,** since it has no name to key.
  - **A rest parameter is one key holding an array.**
  - **An `undefined` argument is left out,** and the server fills by name.
  - **No parameters: no body.**
- **Reply:** the value as JSON, or 204 for `undefined`.
- **Errors:** `application/problem+json` (RFC 9457).
  - It carries the status, a `detail` message, and a `type` naming the `Error` subclass, so the client rethrows the same class.
  - The error's own fields travel as extra members, as they do today.
- **Rich values:** JSON can't carry everything, so these travel as one-key objects: `$date`, `$map`, `$set`, `$bigint`, `$binary`, `$number` (`NaN`, `Infinity`) and `$undefined` (in arrays).
  - Plain data shaped like one of those is wrapped in `$escape`, so it never reads as a tag.
  - A client written by hand that sends `{ "$date": … }` gets a `Date`. That's part of the wire's contract.
- **Always `POST`.** A call's shape says nothing about whether it's safe. Export `GET` from a verb module to serve a GET.

**What goes:**
- The `x-expressive-call` header.
- The `codec=expressive` content-type parameter.
- The `{ value }` envelope.
- The positional argument array.
- The `remote.opaque` option. The URL sits in the client bundle either way, and only imported functions are endpoints, so hashing names hides nothing.

**Parameter names are now part of the wire.** Renaming `name` to `title` changes the request, as reordering parameters did before. For an app built with its server, this is invisible. For a client that must outlive a deploy (what `opaque: false` was for), it's a breaking change, as it would be in any REST API.

**Standalone `@expressive/rpc`** takes the same wire. Its Vite plugin already scans every call module, so the manifest gains parameter names. Its plugin generates keyed stubs, as dev does. Its `client().api` proxy has no build step to read names from, so a body may also be a JSON array by position - provisional, revisited when the client surface is pruned. A server that knows names (dev, the plugin) takes both; `handler(tree)` knows positions only and refuses an object with a 400.

### Cross-site requests

The custom header has been forcing a CORS preflight, which stops another site from triggering a call with the user's cookies. A JSON content-type does the same job.

- Browsers send "simple" requests cross-origin without asking: a form-encoded, multipart or `text/plain` POST.
- `application/json` isn't one of those, so the browser asks first. Nothing in dev answers that preflight, so the browser never sends the call.
- **So the server refuses a call without `content-type: application/json`, including one with no body.** The client always sends it.
- **`Sec-Fetch-Site: cross-site` is refused** for calls and for verbs other than `GET`, `HEAD` and `OPTIONS`.
  - An absent header passes: older browsers, and server-to-server traffic such as webhooks.
  - `same-site` (a sibling subdomain) passes. A call then relies on the content-type check; a verb has none, so a verb other than `GET`, `HEAD` or `OPTIONS` takes same-site and header-less requests.
- **Cross-origin calls are always refused in dev for now.** An allow-list setting arrives with headless clients. Standalone `@expressive/rpc` skips the `Sec-Fetch-Site` check and leaves CORS to the app.
- Same-origin requests never preflight, so an app calling its own `/api` pays nothing.

## Open questions

1. **Callable set for clients outside the app.** Today only functions the app imports are endpoints. A headless client package has no importing build, so there, every export of a call module would be public. That arrives with moving `@expressive/rpc` to `/api`, which is deferred until headless clients, api as a package, or a standalone `expressive dev` with no `app/`.

## How it lands

These are trunk PRs after `feat/dev-serve` reaches `main`, each reviewed before merge:

1. **The module split:** verb and call modules kept apart, the mixing error, a call file joining its folder's scope, and `default` as the catch-all. It lands first, so calls never get their own paths while a module can still mix both kinds.
2. **The call wire:** paths, keyed bodies, bare replies, problem+json, and the content-type and `Sec-Fetch-Site` checks. It drops the header, the envelope and `opaque`, and settles standalone rpc's client.
3. **`Params`:** the export in `app/` and `api/`, the scoped reads, and the 404s for a missing required segment or a non-number.
   - Spec tests pin composition, a defaulted bare path with a relative link, a non-number 404 in the parent's `Catch`, the last-matched read on a held screen, and the throw on a read after an `await`. Composition is a page reading three levels, one interleaved, with the same key at two of them.
   - A hot-probe case edits a `Params` default.
   - `[id]` and `[...]` keep working until PR 4.
4. **Names:** plain names, `_` private, and tests and `.d.ts` skipped, in `app/` and `api/`.
   - Old names fail generation and say what each became: `(about).tsx` → `about.tsx`, `[id].tsx` → `Params`, `[...].ts` → a `default` or a rest param.
   - A bare file changes meaning under plain names, so generation fails on each one with a message offering both outcomes. This covers a bare `api/store.ts` helper (which would become a call module) and a bare `app/Button.tsx` with a `default` (which would become `/Button`): rename to `_store.ts`, or confirm it as a route.

5. **Static wins:** a leaf with params nests under the folder of its name, static names win over a param in the router and the server's page match, and a rest param goes on an index, the root's included.
   - `[id].tsx` migrates to a module named for the folder, `[...].tsx` to a rest param on the index.
   - `api/` already matched fixed names first, so `api/convoy.ts` with `Params` beside `api/convoy/` serves the list/detail shape under the folder's gate. An `api/` index still takes no rest param, since its `default` is the gate - a `default` in a module named for the folder answers what's left when the folder has no index.

The README, skill and example app move with each PR.

## What this replaces

- `api-calls.md`'s wire (the header and the argument array) and its provisional verb params from signatures.
- The first draft of this note:
  - The `+` server marker: `app/` holds no server code.
  - Params as page props.
  - Folder params through `[id]/` or an `index` signature.
- Earlier rounds of this draft:
  - The call `id` rule, where a first argument named `id` went in the path: calls are functions, and URLs carry params through `Params` alone.
  - The `param()` instruction on a default Model: `Params` is declared up top, needs no class, and reads the same in `api/`.
