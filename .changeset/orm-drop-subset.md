---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

**Breaking:** `static subset` is removed. A class that has one throws when it is bound or first used, rather than reach the whole table; a page asking for it gets `Request failed.` In its place:

- `User.where({ role: "admin" })` reads those rows, and its `insert` fills `role`.
- A `read` and `write` rule returning the same filter holds a page's requests to them. A rule never fills an insert - the page sends the value, or the field has a fallback.
- `many(Post, "author", { draft: true })` filters a relation's list.

A `Query`, a `one()` relation and `get(id)` have no filter of the class to apply - give a `Query` its own condition. A hook registered on a subclass sharing its parent's table runs for every row of it - check the row in the handler.
