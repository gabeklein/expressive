---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A `read` or `write` rule may return a list of filters, allowing the rows any of them matches: `[{ owner: user }, { shared: true }]`. `true` in a list allows every row, and falsy entries are skipped. An update must leave the row inside the rule.

Breaking for drivers: `Connection.select` may get `["", "OR", lists]`, matching rows that match all of any one list, and `joins` may hold a group of conditions. A driver that ignores an op it doesn't know would return rows outside the rule - throw instead.
