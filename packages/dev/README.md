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
npx expressive dev          # a server edit reloads all of the app's server modules, state included
npx expressive dev build    # dist/server/index.js
node dist/server/index.js
```

Any address that is neither a route nor a file is a 404. Calls - functions served because a client imports
them - need pages, so only `@expressive/web` has them.

Routes, gates, settings, `server.ts` and hosts work as in
[`@expressive/web`'s guide](https://github.com/gabeklein/expressive/tree/main/packages/web#server), with
imports from this package.

Agents: the condensed guide is `skills/expressive-dev/SKILL.md` in this package.

## Another platform

`@expressive/dev/command` exports `Platform` and `Dev`, for a package that shows an app's pages its own way,
as `@expressive/web` does. Its command file registers a `Platform` with `Dev.for()` and ships `Dev` -
unstable, and not for apps.

## Example

`example/` serves an `api/` alone. After `bun run build` at the repo root, `bun run example`,
`bun run example:build` and `bun run example:start` here run it, and `bun run example:e2e` its specs.
