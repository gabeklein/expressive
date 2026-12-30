---
"@expressive/orm": minor
"@expressive/sql": minor
---

An order puts missing values last ascending and first descending on every driver, as Postgres does. On SQLite and `Memory` they move to the other end. SQLite needs 3.30 or later to order by a column which can be null. A driver of your own must sort the same way, in `select` and `prepare`.

Paging by a nullable column reads every row. Before, `for await (const batch of User.query({ nick: asc() }, 2))` left out the rows without a `nick`, with no error, or threw, by the driver. A list ordered by one column places an inserted row without a value where a read would.

An order by a composite key's own columns holds with a `limit`. Before, on SQLite and Postgres, `Pair.query({ a: asc(), b: desc() }, 2)` read `b` ascending.
