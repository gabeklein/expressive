# Route naming and the call wire

A design note on how `@expressive/dev` reads names in `app/` and `api/`, and on what a call looks like on the network. It follows the `feat/dev-serve` trunk: calls already live in `/api` ([api-calls.md](api-calls.md)), and `app/` is frontend only ([route-defaults.md](route-defaults.md)).

## The recipe

What a new user reads once this lands.

```
app/
  index.tsx           /
  about.tsx           /about
  blog.tsx            /blog and /blog/:slug     export function Page({ slug }: { slug?: string })
  me/
    index.tsx         /me
  _ui/                private: components, helpers, fixtures
  format.test.ts      never a route

api/
  account.ts          calls: POST /api/account/rename/:id, POST /api/account/remove/:id
  account/
    index.ts          verbs: GET /api/account; its default is the gate for account/ and account.ts
    avatar.ts         verbs: GET /api/account/avatar/:id
  _db.ts              private helper
```

A **gate** is an `index.ts` `default` in `api/` that runs before every request into its folder and can refuse it.

```ts
// api/account.ts - calls
export async function rename(id: string, name: string) {}   // POST /api/account/rename/42  { "name": "bob" }
export async function remove(id: number) {}                 // POST /api/account/remove/42

// api/account/avatar.ts - verbs
export async function GET(id: string) {}                    // GET /api/account/avatar/42
```

```tsx
// app/me/index.tsx
import { Component } from "@expressive/mvc";
import * as account from "../../api/account";

export default class Me extends Component {
  id = "42";

  rename(name: string) {
    return account.rename(this.id, name);
  }
}
```

- **A plain name is a route.** No parens.
- **`_` makes a file or folder private,** along with everything below it.
- **A module in `api/` serves verbs or calls, never both.** Mixing them is a build error.
- **A first parameter named `id` goes in the URL.** Everything else goes in the body.
- **A call is an ordinary request.** It has a path of its own, a JSON body, and a JSON reply. Nothing on the wire names the framework.

`expressive routes` prints the URL table.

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
- **`name.tsx` beside `name/index.tsx`:** both serve `/name`, so having both is a build error. The same goes for two `api/` verb modules.
- **The same `_` rule covers MDX:** every `.mdx` file is a page unless it, or a folder above it, starts with `_`.

Why `_` and not parens: it's the familiar opt-out (Next private folders, Astro, Jekyll, Sass partials), it's rare where parens were on every route, and it carries over to MDX, where `(about).mdx` can't.

## `api/` modules

**A verb module** exports uppercase verbs (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`) or a `default`, plus `Error` subclasses and types.
- **In an `index`,** `default` is the folder's gate and sits beside the verbs.
- **Elsewhere,** `default` answers every method for the module's path and everything below it, which replaces `[...].ts`. A module exports verbs or that `default`, not both, as today.
- It is server only: the client importing anything from it is a build error.

**A call module** exports async functions, `Error` subclasses and types.
- Each function is a call. The client imports it and gets a typed stub.
- Only functions the client build imports are endpoints, as today.
- It has no `default`, and an `index` is never a call module.
- Calls live on static paths only. A call module under a folder param is a build error, so a call that needs an id takes it as `id`.

**Mixing is a build error:** "`api/account.ts` exports both verbs (`GET`) and calls (`rename`). Move the verbs to `api/account/index.ts` and keep the calls here." Keeping them apart buys:
- **One argument convention per file.** Verbs take `id` from the path and read anything else from the request. Calls take every parameter from the request.
- **A plain client rule:** everything a call module exports is importable, nothing a verb module exports is.

**A call file beside a folder of the same name belongs to it.** `api/account.ts` is in `api/account/`'s scope, so the folder's gate covers its calls. This lets one resource have `GET /api/account` (in `account/index.ts`) and calls under `/api/account/…` (in `account.ts`).
- **Calls take their URLs first.** `POST /api/account/rename/42` is always the call, never `POST(id)` in `account/index.ts` with `id = "rename"`. A request to a call URL that the call refuses (wrong method or content-type) is answered there, not passed to a verb.
- **A call name that matches a route in the folder is a build error,** for example `rename` beside `account/rename.ts`.
- **Root-level calls need a file:** `api/session.ts` serves `/api/session/<fn>`.

## The call wire

```
POST /api/account/rename/42
content-type: application/json

{ "name": "bob" }
```

- **Path:** the module's path, then the function's name, then the `id` when there is one.
- **`id`:** a first parameter named exactly `id`, annotated literally `string` or `number`, is the last segment.
  - **Only that name.** `postId` or `slug` goes in the body. The module path already names the resource, so `/api/post/remove/42` doesn't need `postId`.
  - **Required.** An optional `id` on a call is a build error, so a call's URL has one shape.
  - **Annotated literally.** An alias (`id: UserId`) or a union is a build error, since the build reads the source and can't resolve types.
  - **Encoding:** the value is URL-encoded. An empty string, `.` or `..` is refused before it's sent. A `number` must be finite and is converted back on the server.
  - **Object `id`:** typed as an object it's a build error, kept for multiple ids if nested resources ever need them.
- **Body:** a JSON object keyed by parameter name, for every parameter after the `id`.
  - **A single destructured parameter is the body itself:** `create({ title, done })`, or `rename(id, { name })`.
  - **A destructured parameter beside other body parameters is a build error,** since it has no name to key.
  - **A rest parameter is one key holding an array.**
  - **An `undefined` argument is left out,** and the server fills by name.
  - **No parameters after the `id`: no body.**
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

**Parameter names are now part of the wire.** Renaming `name` to `title` changes the request, as reordering parameters did before. For an app built with its server this is invisible. For a client that must outlive a deploy (what `opaque: false` was for), it's a breaking change, as it would be in any REST API.

**Standalone `@expressive/rpc`** takes the same wire. Its Vite plugin already scans every call module, so the manifest gains parameter names. Its client proxy has no build step to read them from, so PR 2 decides between generating the stubs, as dev does, or dropping the proxy.

### Cross-site requests

The custom header has been forcing a CORS preflight, which stops another site from triggering a call with the user's cookies. A JSON content-type does the same job.

- Browsers send "simple" requests cross-origin without asking: a form-encoded, multipart or `text/plain` POST.
- `application/json` isn't one of those, so the browser asks first. Nothing in dev answers that preflight, so the browser never sends the call.
- **So the server refuses a call without `content-type: application/json`, including one with no body.** The client always sends it.
- **`Sec-Fetch-Site: cross-site` is refused** for calls and for verbs other than `GET`, `HEAD` and `OPTIONS`.
  - An absent header passes: older browsers, and server-to-server traffic such as webhooks.
  - `same-site` (a sibling subdomain) passes and relies on the content-type check.
- **Cross-origin calls are always refused for now.** An allow-list setting arrives with headless clients.
- Same-origin requests never preflight, so an app calling its own `/api` pays nothing.

## Params

### Verbs

The same `id` rule as calls, except that `id` may be optional: `GET(id: string)` serves `/api/account/avatar/:id`, and `GET(id?: string)` serves both `/api/account/avatar` and `/api/account/avatar/:id`.
- **Static beats param:** `avatar/new.ts` serves `/api/account/avatar/new` ahead of `GET(id)`.
- **Dispatch is by method plus segment count.** A count no verb takes gets a 405 when another verb fits it, otherwise a 404.
- **Read at build time, from the source.** A runtime `fn.length` misses optional and rest parameters, and a wrapper hides them.
- **A wrapped verb** (`export const GET = staff(handler)`) with parameters is a build error ("declare them on the function, or read `Current.get().params`").
- **Deeper shapes come from folder params,** below.

### Pages

A page's params are its props.
- **What `Page` destructures becomes path segments, in order,** except `children`. An optional prop is an optional segment. A `string[]` prop, last, takes the rest.
- **They're read from `Page`, or a function `default`, in the route file itself.** An imported page has no signature to read, so a build error says to declare it there.
- **A class `default` has no signature,** so a page that needs params beside class state declares them on its `Page`.
- **Values are strings, typed as declared.** Parsing to a number or a date stays the page's job.
- **An optional segment is emitted as two routes** sharing one page, so the router needs no optional-param syntax. Static children come before params.

Pages take any prop name, not just `id`. A page URL is the app's own address bar (`/blog/:slug`), and the browser history and links to it are made of the param, so the name is the page's business.

## Open questions

1. **Folder params: an `index` signature, or keep `[id]/` for folders.** This is what a folder needs when every route in it sits below an `:id`.
   - An `index` whose default declares `id` keeps the tree free of brackets and puts the param where the folder's state lives. It costs visibility: the folder name alone no longer shows a param.
   - Keeping `[id]/` for folders only is more visible, but one bracket form survives.
   - Retiring `[id]` everywhere hangs on this.
   - **Recommend the `index` signature,** with `expressive routes` and dev's 404 hints covering visibility. Undecided.
2. **Page params: props, or positional arguments.**
   - Positional (`Page(slug?: string)`) reads most directly. But dom and React call a function component with props first, so a positional page stops being a component, and a test can't render `<Page slug="x"/>`.
   - **Recommend props.**
3. **Callable set for clients outside the app.** Today only functions the app imports are endpoints. A headless client package has no importing build, so there, every export of a call module would be public. That arrives with moving `@expressive/rpc` to `/api`, which is deferred until headless clients, api as a package, or a standalone `expressive dev` with no `app/`.

## How it lands

These are trunk PRs after `feat/dev-serve` reaches `main`, each reviewed before merge:

1. **The module split:** verb and call modules kept apart, the mixing error, a call file joining its folder's scope, `default` as the catch-all, and verb `id` params. It lands first, so calls never get their own paths while a module can still mix both kinds.
2. **The call wire:** paths, the `id` rule, keyed bodies, bare replies, problem+json, the content-type and `Sec-Fetch-Site` checks. Drops the header, the envelope and `opaque`, and settles standalone rpc's client.
3. **Names:** plain names, `_` private, tests and `.d.ts` skipped, and page params from props, in `app/` and `api/`.
   - Old names fail generation and say what each became: `(about).tsx` → `about.tsx`, `[id].tsx` → a prop, `[...].ts` → a `default`.
   - A bare file changes meaning under plain names, so generation fails on each one with a message offering both outcomes. This covers a bare `api/store.ts` helper (which would become a call module) and a bare `app/Button.tsx` with a `default` (which would become `/Button`): rename to `_store.ts`, or confirm it as a route.
4. **Folder params,** once question 1 is settled.

The README, skill and example app move with each PR.

## What this replaces

- `api-calls.md`'s wire (the header and the argument array) and its provisional verb params.
- The first draft of this note:
  - The `+` server marker: `app/` holds no server code.
  - Any name as a verb param, in favour of `id`.
