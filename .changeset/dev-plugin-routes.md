---
"@expressive/dev": minor
---

A Vite plugin can make a file type it compiles into pages, by declaring `api.expressiveRoutes` (`extensions`, `describe` - `RouteType` from `@expressive/dev/vite`). In a route folder each such file is a page by its plain name, with its `default` export as the page; a `_name` is a partial to import. `describe` can give each route a `label` and `meta` from its loaded module. An `index` of such a type shows inside the Route of an `index.tsx` beside it. Sibling routes sort by `meta.order`, a Route class's own `meta` included.
