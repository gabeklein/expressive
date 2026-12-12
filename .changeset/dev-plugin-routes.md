---
"@expressive/dev": minor
---

A Vite plugin can add route file types under `app/` by declaring `api.expressive.routes` (`extensions`, `compile`). Such files route by their plain name with their `default` export as the page, and `compile` can give each route a `label` and `meta` (`meta.order` sorts siblings). With no Vite config, an installed `@expressive/mdx` is added automatically.
