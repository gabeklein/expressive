---
"@expressive/dev": minor
---

`_` modules in `app/` hold a route's server code beside it. In a route folder or `app/`, `_.ts` or `_/index.ts` is the folder's server module and `_name.ts` or `_name/index.ts` a named one; anything else under a `_` folder is a server-only helper. The async functions the client imports from a `_` module are calls, as from a plain `api/` module, at `POST <route path>/<function>` - a named module adds its name as a segment. A `_` module's `default` is a gate: the folder module's runs before every call in its folder and below, a named module's before its own, outermost first. `_` modules and helpers never reach the client bundle or a worker and are importable only from their own folder and below. A `_` name that is no module, `(_name)`, a `_` module below params or named like a route beside it, one at `app/` serving `/api` or `build.assetsDir`, a gate with no call to gate, and any link under `app/` - file or folder, wherever it points - fail generation.

Workers now import `api/` and `_` calls as stubs under the client's rules, where a worker build used to bundle their source; a style's `@import` from `api/` or a `_` folder fails.
