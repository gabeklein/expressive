---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

Fix `Query` conditions SQLite and Postgres dropped or loosened, matching more rows than asked for - `update` and `delete` included.

- A condition between two columns of the first table, or of the table written to, now filters: `where(item.a).equal(item.b)`. Before, the statement ran without it.
- So does one between any two tables, whichever is written or added first.
- A group of alternatives followed by another condition is parenthesized: `(a OR b) AND c`. Before, it ran as `a OR (b AND c)`.
- An insert from joined tables keeps its joins.
- An `update` with both a join and a filter runs. Before, it was a syntax error. One through a left join throws - it ran as an inner join.
- On `Memory`, a comparison to an empty column, a `null` argument or an empty computed value matches nothing, as in SQL. A literal `null` still matches an empty column.
- On `Memory`, an `update` or `delete` of a left-joined table writes the rows matched. Before, an unmatched one made it throw.
