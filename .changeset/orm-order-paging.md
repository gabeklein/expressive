---
"@expressive/orm": patch
---

Paging by a nullable column reads every row. Before, `for await (const batch of User.query({ nick: asc() }, 2))` left out the rows without a `nick`, with no error, where the database sorts them last - ascending on Postgres, descending on SQLite and `Memory` - and threw where it sorts them first. It now reads them at the end the database does, resuming after a row the same way, also when the rows read are deleted meanwhile. A list ordered by one column places an inserted row without a value where a read would.

An order by a composite key's own columns holds with a `limit`. Before, on SQLite and Postgres, `Pair.query({ a: asc(), b: desc() }, 2)` read `b` ascending.
