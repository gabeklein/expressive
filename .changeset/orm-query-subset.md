---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

A `Query` keeps a class with a `static subset` to its rows. Before, `where(Admin)` and `Admin.query(callback)` reached every row of the table: a select or count returned rows outside the subset, and an `update` or `delete` wrote them. They no longer do, on every connection.

- A left-joined table is scoped in its join, so a row without a match is kept. No group of alternatives widens it.
- A `one()` relation to such a class finds only rows inside the subset. One outside is missing, as when an entity loads it: a required relation drops the row from the query, a nullable one reads `undefined`.
- `where(Admin, { ... })` inserts the subset's values, as `Admin.insert` does - over any given for the same property.
- A `static get subset()` is read for each run, so a template, or a query awaited again, uses the subset as it is then. The run throws when more than values changed since the query was built.

A subset with a value of `undefined` or an empty list, or naming a property which isn't a column, now throws, in a `Query`, in every static that applies it and in a page's request. Before, that part was dropped, so `Admin.query()` and `Admin.delete(filter)` reached rows outside it.

A relation in a subset takes an id or an entity. One given other fields to match, `{ team: { name: "Core" } }`, now throws. Before, an insert added a related row to match, and an `undefined` field matched an arbitrary one.

A subset holding an operator, such as `notEqual(1)` or `isNull()`:

- Scopes a page's requests as it does the server's. Before, one on a `one()` relation could read, update and delete rows outside the subset, and most others failed.
- Makes an insert throw. Before, one on a relation could insert a stray related row, and one on a `json` column stored the operator.

A page's requests for a class with a `null` in its subset now find its rows, where they found none.

On SQLite and Postgres, raw SQL in a `Query` condition stays within it: `where(user.age).equal(where("0 OR 1 = 1"))` renders in parentheses. Before, its `OR` applied to every other condition of the query too, a subset included.
