---
"@expressive/postgres": patch
---

`raw.list([])` works against a column of any type on Postgres - `IN` matches nothing and `NOT IN` everything. It failed on all but text.
