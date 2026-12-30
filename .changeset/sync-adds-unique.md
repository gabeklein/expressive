---
"@expressive/sql": minor
"@expressive/postgres": minor
---

`sync` adds `unique` to a column that already exists, where it was ignored. Repeated values are reported with the count of extra rows and nothing changes, `force` included - awaiting that connection throws until they are resolved. It throws too where Postgres can't hold the constraint - a foreign table, or one partitioned by another column. `sync(false)` throws for a missing `unique`.
