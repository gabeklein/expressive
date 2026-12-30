---
"@expressive/sql": minor
"@expressive/postgres": patch
---

`sync` adds a missing `unique` column on SQLite, where it was reported as impossible. One with a `fallback` is still reported, as on Postgres - every existing row would share it. On Postgres, `sync(true, true)` reports `unique` or `id` values that repeat once their column's type is converted, where it failed with the raw constraint error.
