---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A delete of a row others still refer to rejects with the same `code`, `referenced`, on the server as on a page - by id, filter, entity or `Query`, on SQLite and Postgres. The driver's error, which it used to throw, is now its `cause`: code matching `23503` or `FOREIGN KEY constraint failed` on a delete should check `code` instead.
