---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

Run `Query` writes and joins on SQLite and Postgres that worked only on `Memory`.

- A `delete` with a join or a followed relation runs: `where(item.by.name).equal("x"); where(item).delete()`. Before, it was a syntax error.
- An `update` through a left-joined table runs, writing rows with no match too. Before, it threw.
- On SQLite, updating the second of two tables of one class runs. Before, it was an error.
- On Postgres, in-memory rows join wherever they are added. Before, a `select` naming them after an entity table was an error.
- A table given as a value stands for its key: `where(item).match({ by: user })` joins `user`. Before, it matched nothing on `Memory`, and on SQL a left-joined table was filtered, not joined. A table without a single `id` throws.
- On SQL, a query writing to two tables throws `A query can write to only one table.` Before, a second write could be dropped or land on the first table.
- On SQL, an `update` or `delete` with a limit or order throws a clear error rather than a syntax error.
