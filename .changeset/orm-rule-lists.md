---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A `read` or `write` rule may return a list of filters, allowing the rows any of them matches: `[{ owner: user }, { shared: true }]`. `true` in a list allows every row, and falsy entries are skipped. An update keeps a row inside a filter it already matches.

For drivers: `Connection.select` may get an `OR` constraint, whose value is lists of constraints, and a left join's `joins` may hold a group of conditions.
