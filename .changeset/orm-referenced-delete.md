---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A client's delete of a row others still refer to is refused with the code `referenced` instead of `failed`, so a page can say why. It covers `Remote` and entity classes imported from a server module, on SQLite and Postgres.

For an imported class this is a refusal like `denied`, answered without a server error, so it no longer appears in the server's log.
