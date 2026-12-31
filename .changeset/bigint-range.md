---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A `bigint` number past `Number.MAX_SAFE_INTEGER` either way throws `Value ... out of range for bigint.` before it reaches the database, in a write or a filter. JavaScript can't hold it exactly, and under Node a SQLite row holding one could no longer be read. Keep larger ids as `str`.

On SQLite an integer past that limit throws for `numeric` and `decimal` too. `sync(true, true)` refuses to convert a column to `bigint`, or on SQLite to any integer, `numeric` or `decimal`, while a value is past it.
