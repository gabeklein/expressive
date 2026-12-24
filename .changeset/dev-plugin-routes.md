---
"@expressive/dev": minor
---

A Vite plugin can add route file types under `app/` by declaring `api.expressive.routes` (`extensions`, `describe`). Such files are named as `.tsx` routes are - `(guide).mdx`, `index.mdx` - with their `default` export as the page, and `describe` can give each route a `label` and `meta` from its loaded module (`meta.order` sorts siblings, a Route class's own `meta` included). An `index` of such a type shows inside the Route of an `index.tsx` beside it. With no Vite config, an installed `@expressive/mdx` is added automatically.
