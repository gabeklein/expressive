---
"@expressive/orm": minor
---

A filter no longer reaches rows it doesn't name.

- A filter naming a related row that doesn't exist matches nothing on every driver, `notEqual` and `notIn` included; `isIn` still matches by the rest of its list. Before, on `Memory`, `notEqual({ name: "Nobody" })` matched every row with a value, and `update` or `delete` by `{ editor: { name: "Nobody" } }` wrote the rows with no editor; on SQLite the read failed, and on both SQL drivers a write by a required relation threw.
- A property which isn't a column throws, even as `undefined`: `User.nmae isn't a column, so a filter can't name it. To match an entity, give its id.` Before, a read ignored it and returned every row. An entity given as the filter itself throws this way when its class has a getter or any other property which isn't a column - give `{ id: user.id }`. On a page, a property the server doesn't share is refused before a request is sent, with the server's own message.
- An order given only for a column the filter fixes to one value falls back to the newest first. Before, `User.query({ role: ["admin", desc()] })` read in no set order. Paging no longer needs such a column in the row it resumes after, so `{ editor: [null, asc()] }` can be read in batches.
- Of two orders on one column the first holds. Before, `User.query({ name: [asc(), desc()] }, 2)` could repeat a row and skip another on SQL, and `User.where({ name: asc() }).query({ name: desc() })` read in opposite orders on `Memory` and SQL.
- `Remote.handle` no longer takes a class for exposed, or a key part for given, by a name every object has, such as `toString`.
