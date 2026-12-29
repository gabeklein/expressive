---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

Fix `Query` conditions SQLite and Postgres dropped or loosened, matching more rows than asked for - `update` and `delete` included.

- A condition between two columns of the first table, or of the table written to, now filters: `where(item.a).equal(item.b)`. Before, the statement ran without it.
- So does one from the first table to a joined one, whichever side is written first.
- A group of alternatives followed by another condition is parenthesized: `(a OR b) AND c`. Before, it ran as `a OR (b AND c)`.
- An insert from joined tables keeps its joins.
- An `update` with both a join and a filter runs. Before, it was a syntax error.
- On `Memory`, two empty columns no longer compare equal, and an empty one is no longer unequal to a value - as in SQL.
