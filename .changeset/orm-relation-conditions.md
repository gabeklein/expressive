---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

Fix `Query` conditions on a relation's columns, and relations read through a left join.

- A table joined by a nullable relation takes only its row: `where(user.id).equal(post.editor.id)`. Before, `Memory` took every row, `update` and `delete` included, and Postgres threw.
- Comparing a relation's column to another column filters: `where(post.title).equal(post.editor.name)`. Before, a nullable one matched every row.
- A required relation read through a left join is left joined: `post.editor.team` is empty where there is no editor. Before, it dropped the row. Its columns are typed as possibly `undefined`.
- On SQL, a table tied to the others only by a computed value joins: `where(user.rank).equal(add(post.rank, 1))`. One compared only to itself now throws `has no joins`.
- On SQLite, an `update` joining one class twice runs. Before, it was an error.
