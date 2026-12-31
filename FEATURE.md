# @expressive/app

Trunk for native apps, on `feat/app` (PR 896). Experimental: a draft, unreleased, not coming to `main` until said so. This file does not land on `main`.

## Scope

- One install, `@expressive/app`: file routes from `app/`, server calls from `api/`, views rendered by NativeScript 9.2 or newer.
- A platform on `@expressive/dev`, as `/web` is. An app takes one platform. Where a workspace holds several, `expressive dev` takes the one `index.ts` imports `config` from; a web app may leave the file out otherwise.
- Vite only. No webpack, no compatibility code.
- An app imports from `@expressive/app` alone, besides `@expressive/mvc`.
- One command, `expressive dev [build]`. No `expressive app`.
- NativeScript stays out of sight, as REST does under rpc: the usual path never names it. The ways down to it carry its name - the `nativescript` setting and `expressive dev ns`.
- One config file, `index.ts`. A top-level setting means the same on any engine; NativeScript's own options go under `nativescript`.
- iOS simulator first. Android is untested.

Out: React Native, server rendering, publishing.

## Shape

- NativeScript's Vite server compiles the client and serves `api/`, through `@expressive/app/config`. One server sees both, so the rules for what `api/` serves are `/dev`'s own, unchanged.
- `expressive dev` starts the app through `App.dev`, over the optional `Platform.dev`: the project's own NativeScript CLI, on a simulator unless the network is opted into.
- `expressive dev build` compiles the client only to record its calls, then builds the server. With `--device`, NativeScript's CLI then builds the app.
- `config` from `@expressive/app` keeps `id` and `nativescript` under a symbol, so `/dev` reads only the server's settings. `index.ts` runs in a process of its own to read them, and NativeScript gets them through `NATIVESCRIPT_CONFIG_NAME`, which names a config file in this package.
- NativeScript doesn't notice a changed config, so `platforms/<device>` is removed for it to make again.
- The dev server answers this machine alone and no other origin. `NS_HMR_HOST` or `NS_HMR_PREFER_LAN_HOST` opts a device on the network in.
- `Link` and `NavLinks` stay out: they render HTML.

## Carried for `main`

Each touches one package and can land alone. Nothing changes on the web.

- `/url`: `BrowserRouter` keeps history in memory without a `window`.
- `/dev`: a host with no `window` sets `globalThis[Symbol.for("@expressive/dev#live")]` to a function returning its page's path. Without it, no `window` still means rendering for output. Hot updates reach routes through `Router`, not a window event.

## Open

- Views. They are NativeScript's own tags and properties, the largest part an app can't leave behind. To settle before a release.
- `main` in package.json and `App_Resources/` are still the app's to write.
- Where a build's API address is set. Now the `API_URL` variable.
- Redirects to another origin. Not supported yet.
- Installed apps calling functions a deploy removed.

## Release

`"private": true` and no changeset keep it unpublished. Before a release: drop both, npm trusted publisher, a real app, Android.
