---
"@expressive/dev": minor
---

A `Platform` can run its own dev server: with a `dev({ port })` method, `expressive dev` calls it in place of this package's.

Where a workspace holds several platforms, `expressive dev` and `dev build` take the one the app's `index.ts` imports `config` from, where any second one failed before. `api/` without pages runs without one.
