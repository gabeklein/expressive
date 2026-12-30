---
"@expressive/sql": minor
"@expressive/postgres": minor
---

`sync` adds `unique` to a column that already exists, where it was ignored. Rows that repeat a value are reported with their count and nothing changes, `force` included - awaiting that connection throws until they are resolved. `sync(false)` throws for a missing `unique`.
