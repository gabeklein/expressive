---
"@expressive/sql": minor
"@expressive/postgres": minor
---

`sync` and `plan` report a `unique` column that has no unique index in an existing table, where they ignored it. Awaiting such a connection now throws, `force` included - create a unique index on the column.
