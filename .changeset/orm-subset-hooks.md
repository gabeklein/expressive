---
"@expressive/orm": patch
---

Hooks of a class with a `subset` run for every row inside it. Before, a subset holding an operator, a list or `null` - `{ role: notEqual("guest") }`, `{ deleted: null }` - silently skipped them, so a hook used as a guard let the write through.

- An update or delete by id selects the row by the subset, as a query would - one select for each class with a subset and hooks.
- An insert is checked by its values. Where only the database can tell - a column it fills, JSON, text compared by order or differing in case, a pattern with a backslash or over anything but plain text - the hook runs.
- A subset that can't scope, as with an `undefined` value, now makes the write throw - one through a parent class too. Before, the hook was skipped.
- A list holding `undefined`, as `isIn([undefined])`, can't scope either. Before, it matched nothing on `Memory` and Postgres and was a binding error on SQLite.
