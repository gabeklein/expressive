---
"@expressive/dev": minor
---

Routes are explicit. This is a breaking change; the build names each rename as it fails.

- `app/`: `(name).tsx` and `(name)/` route, and plain files and folders are code. A name starting with one `_`, in parentheses too, is reserved and fails; rename it. `__snapshots__` and other `__` names are left alone. A route module's `default` is its route - a function, a `Component`, or a `Route` class with `params`, `label`, `static paths()` and the `Index`, `Layout`, `Default`, `Fallback` and `Catch` hooks. The named `Page`, `Layout`, `Loading`, `Catch`, `Params`, `label`, `paths` and `Router` exports are gone. In development, a function frame or a `Layout` that ignores its `children` while a file route below matches warns once.
- Beside an `api/` folder, `app/(api).tsx` and `app/(api)/` fail in any case - they would serve `/api`; a plain `app/api.tsx` or `app/api/` is code.
- `<Route to="name" />` places a file route inside a Route's `Layout` or `render()`. Code routes belong in an overridden `render()`.
- Paths are files. Any other navigation gets the app with a 404 status, and the nearest `Default` renders it.
- Generation now runs the app's Vite plugins: in dev under the whole config, in a build those a build applies, less the host's own.
- `api/`: `(name).ts` is an HTTP route, `index.ts` only gates its folder, and any other module is plain code - `_` means nothing. A gate or route may export helpers and classes beside what it serves; none of them is served, and the client imports only their types - an `Error` class a gate or route throws still crosses by id. An export that differs from a served name only by case, or `HEAD`, fails. Only the async functions the client imports from a plain module are served as calls, in dev too, and importing any other runtime name but an `Error` class fails. A client import of a `_` api module used to fail; now it opens a call like any other. Move verbs from `x.ts` to `(x).ts`, and from `x/index.ts` to `(x).ts` beside the folder.
