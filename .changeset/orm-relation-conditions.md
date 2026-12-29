---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

Fix `Query` conditions on a relation's columns matching every row where the relation is empty.

- A table joined by a nullable relation takes only its row: `where(user.id).equal(post.editor.id)`. Before, it took every row, for `update` and `delete` too on `Memory`.
- Comparing a nullable relation's column to another column filters: `where(post.title).equal(post.editor.name)`.
- A required relation read through a left join is left joined, so its columns are `undefined` where the join is empty. Before, `post.editor.team` dropped the row.
- On SQL, a table no condition ties to the others throws `has no joins`, also when one of its relations is read.
- On SQLite, an `update` joining one class twice runs. Before, it was an error.
