---
"@expressive/sql": minor
"@expressive/postgres": minor
---

`sync` adds `unique` to a column that already exists, where it was ignored. Repeated values are reported with the count of extra rows and nothing changes, `force` included - awaiting that connection throws until they are resolved. It throws too where a partial index alone makes the column unique - remove `unique` from the field to keep that rule, or create a full unique index - and where Postgres can't hold the constraint - a foreign table, or one partitioned by another column. `sync(false)` throws for a missing `unique`.
