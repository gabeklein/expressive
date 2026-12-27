---
"@expressive/dev": minor
---

Serve classes from a package in `api/` and `_` modules. A plain `api/` module, an `index.ts` or a `_` module may export a class extending one a package's `rpc-runtime` exports (`@expressive/rpc`'s classes from a package): the page imports it and gets the package's client class, in dev, the build and prerendering, on the node and fetch targets. Each use is one call at the module's path under the class's name in kebab case, behind the folder's gates, and only a class client code imports by name is served.

One another `api/` module re-exports is served where it is declared, under that folder's gates. A remote class in a route stays on the server, as its other exports do. One imported from below an `api/` `[name]` folder fails dev and the build.
