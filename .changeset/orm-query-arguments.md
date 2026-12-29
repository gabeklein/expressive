---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

Accept a `Query` template's arguments wherever a single value goes, on every connection.

- Math takes them: `where(vote).update({ score: add(vote.score, n) })`. Before, `Memory` wrote the argument's source code into the column, and SQL was a syntax error. One that isn't a number throws.
- `update`, an insert and `in([a, b])` take them, checked and encoded by their column. Before, they threw, or for a relation were a syntax error on SQL. An `undefined` one throws rather than being skipped.
- An argument given as a limit, an `orEqual` flag, a whole list or row, text, or inside a JSON value or in-memory rows throws a clear error. Before, `match(argument)` matched every row, and a JSON value lost it.
