---
"@expressive/orm": minor
"@expressive/sql": patch
---

A `bigint` number past `Number.MAX_SAFE_INTEGER` either way throws `Value ... out of range for bigint.` before it reaches the database, in a write or a filter. JavaScript can't hold it exactly, and under Node a SQLite row holding one could no longer be read. Keep larger ids as `str`.
