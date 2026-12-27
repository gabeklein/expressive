---
"@expressive/dev": minor
---

`expressive dev` and `expressive dev build` take a project with only an `api/` folder - no `app/` or `app.tsx`. It serves its HTTP routes, gates, `handle` and `public/` files, and builds no client code. Calls still need a client that imports them.
