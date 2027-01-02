# @expressive/dev

The base of an Expressive app over Vite: `expressive dev`, `expressive dev build`, and an `api/` folder of
HTTP routes behind gates.

**For a web app, install [`@expressive/web`](https://www.npmjs.com/package/@expressive/web) instead.** It
brings this package, with pages from files and calls from them to the server. A project with `app/` or
`app.tsx` and only this package stops, and says so.

```bash
npm install @expressive/dev @expressive/mvc
```

```
api/              served under /api
  (hello).ts      /api/hello      an HTTP route
  photo/[id].ts   /api/photo/:id  a param, on this in the handler
  admin/index.ts  -               default: the gate for admin/
  store.ts        -               plain code
index.ts          optional settings: export default config({ port, handle, target })
index.dev.ts      optional, dev only: index.ts's settings plus env(), the bindings a host would pass
server.ts         optional server entry over @expressive/dev/fetch or /node
public/           static files
vite.config.ts    optional, merged under the host's
```

```ts
// api/(hello).ts
import { Current } from "@expressive/dev/server";

export const GET = () => ({ hello: Current.get().url.searchParams.get("name") ?? "world" });
```

```bash
npx expressive dev          # an edit runs that file and its importers again, keeping Models
npx expressive dev build    # dist/server/index.js
npx expressive dev openapi  # openapi.json, describing api/
node dist/server/index.js
```

Any address that is neither a route nor a file is a 404. Calls - functions served because a client imports
them - need pages, so only `@expressive/web` has them.

Routes, gates, settings, `server.ts` and hosts work as in
[`@expressive/web`'s guide](https://github.com/gabeklein/expressive/tree/main/packages/web#server), with
imports from this package.

Agents: the condensed guide is `skills/expressive-dev/SKILL.md` in this package.

## OpenAPI

`expressive dev openapi [file]` writes an OpenAPI 3.1 document of the routes in `api/`, read from the code as
it is: file names, types, the check given to `json()`, the errors thrown and JSDoc. It prints what it had to
leave open. To serve the document too, give it a route:

```ts
// api/(openapi.json).ts
import spec from "@expressive/dev/openapi";

/** @internal */
export const GET = () => spec();
```

Where a check's library supports [Standard JSON Schema](https://standardschema.dev/json-schema), as Zod 4.2
does, the document has its schema, limits and formats included. JSDoc states what code can't:

```ts
// api/admin/index.ts
/** @security bearer */
export default () => {
  if (!signedIn()) throw new Unauthorized();
};
```

`@throws {Conflict} why` adds an error thrown where it can't be read, such as in a package, and `@internal`
leaves a route out. Every other route is listed, gated ones included, so gate the route serving the document where
that matters.

The project's own `typescript` does the reading - 5, 6, or 7.1 and later, which needs the command to run on
Node rather than Bun. A built server has the finished document and no TypeScript.

The document has no operations for a `default` route, and no schema for a stream or a reply typed `any`.
Headers read and what `handle` does are not in it.

## Another platform

`@expressive/dev/command` exports `Platform` and `Dev`, for a package that shows an app's pages its own way,
as `@expressive/web` does. Its command file registers a `Platform` with `Dev.for()` and ships `Dev` -
unstable, and not for apps.

## Example

`example/` serves an `api/` alone. After `bun run build` at the repo root, `bun run example`,
`bun run example:build` and `bun run example:start` here run it, and `bun run example:e2e` its specs.
