# @expressive/app

Trunk for native apps, on `feat/app` (PR 896). Experimental: a draft, unreleased, not coming to `main` until said so. This file does not land on `main`.

## Scope

- One install, `@expressive/app`: file routes from `app/`, server calls from `api/`, views rendered by NativeScript 9.2 or newer.
- A platform on `@expressive/dev`, as `/web` is. A project takes one platform.
- Vite only. No webpack, no compatibility code.
- An app imports from `@expressive/app` alone, besides `@expressive/mvc`.
- One command, `expressive dev [build]`. No `expressive app`.
- iOS simulator first. Android is untested.

Out: React Native, server rendering, publishing.

## Shape

- NativeScript's Vite server compiles the client and serves `api/`, through `@expressive/app/config`. One server sees both, so the rules for what `api/` serves are `/dev`'s own, unchanged.
- `expressive dev` starts the app through `App.dev`, over the optional `Platform.dev`: the project's own NativeScript CLI, on a simulator unless the network is opted into.
- `expressive dev build` compiles the client only to record its calls, then builds the server. NativeScript's CLI builds the app.
- The dev server answers this machine alone and no other origin. `NS_HMR_HOST` or `NS_HMR_PREFER_LAN_HOST` opts a device on the network in.
- `Link` and `NavLinks` stay out: they render HTML.

## Carried for `main`

Each touches one package and can land alone. Nothing changes on the web.

- `/url`: `BrowserRouter` keeps history in memory without a `window`.
- `/dev`: a host with no `window` sets `globalThis[Symbol.for("@expressive/dev#live")]` to a function returning its page's path. Without it, no `window` still means rendering for output. Hot updates reach routes through `Router`, not a window event.

## Open

- How a workspace holding `/web` and `/app` picks its platform, in place of reading package.json.
- Where a build's API address is set. Now the `API_URL` variable.
- Redirects to another origin. Not supported yet.
- A workspace with both platforms: `/app` registers only where the project's package.json lists it; `/web` always does.
- Installed apps calling functions a deploy removed.

## Release

`"private": true` and no changeset keep it unpublished. Before a release: drop both, npm trusted publisher, a real app, Android.
