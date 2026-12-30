---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

A `Query` keeps a class with a `static subset` to its rows. Before, `where(Admin)` and `Admin.query(callback)` reached every row of the table: a select or count returned rows outside the subset, and an `update` or `delete` wrote them. They no longer do, on every connection.

- A left-joined table is scoped in its join, so a row without a match is kept. No group of alternatives widens it.
- A `one()` relation to such a class finds only rows inside the subset. One outside is missing, as when an entity loads it: a required relation drops the row from the query, a nullable one reads `undefined`.
- `where(Admin, { ... })` inserts the subset's values, as `Admin.insert` does - over any given for the same property.
- A `Query` throws for a subset naming an `undefined` value or a property which isn't a column.
- A `Query` on a page takes a subset holding `isNull()`, `greaterThan()` or another operator. Before, its request failed.
