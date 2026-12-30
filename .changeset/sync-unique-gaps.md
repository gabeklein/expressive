---
"@expressive/sql": minor
"@expressive/postgres": patch
---

`sync` adds a missing `unique` column on SQLite, where it was reported as impossible. One with a `fallback` is still reported, as on Postgres - every existing row would share it. `sync(true, true)` reports `unique` values on Postgres, and `id` values on both, that repeat once their column's type is converted, where it failed with the raw constraint error.

Where two classes share a table on SQLite, a column both declare is added once, and a forced rebuild for one no longer drops a column the other adds - unless both need a rebuild.
