---
"@expressive/postgres": minor
---

`sync(true, true)` refuses to convert a column while a value would lose something, reporting how many rows - it truncated text to a shorter `varchar`, rounded numbers and dropped a timestamp's time, and reported success. A value Postgres can't cast is reported with the column. `timestamp` and `timestamptz` convert in UTC, as fields read them, rather than in the session's time zone; no other type gains or loses one. A `real` or `double` converts by its shortest decimal, so `0.1` stays `0.1`.
