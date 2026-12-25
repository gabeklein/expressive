---
"@expressive/dev": minor
---

A Vite plugin can add route file types under `app/` by declaring `api.expressive.routes` (`extensions`, `describe` - `RouteType` from `@expressive/dev/vite`). Every such file in a route folder is a page by its plain name - `guide.mdx`, `index.mdx`, but not a `_partial.mdx` - with its `default` export as the page, and `describe` can give each route a `label` and `meta` from its loaded module (`meta.order` sorts siblings, a Route class's own `meta` included). An `index` of such a type shows inside the Route of an `index.tsx` beside it. With no Vite config, an installed `@expressive/mdx` is added automatically; an `.mdx` file in a route folder with no plugin for it fails generation, naming the fix.
