---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

An entity sent as JSON - returned from a server function, or given to `Response.json` or `JSON.stringify` - goes as its new `toJSON()`: its columns, less any marked `internal` or `{ read: false }`, an empty one as `null`, with a relation as its id. Before, it carried every column, every other property, and each related entity already loaded, whole.

Return a related entity beside it to send both, or override `toJSON()`. A row, as `query` and `insert` give, and a copy, as `{ ...entity }`, still carry every column. A property named `toJSON` or `columns` now throws - rename it; `{ column }` keeps a column's name.
