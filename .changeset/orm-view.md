---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

`View` is a base for a class of columns taken from others - some of one table's, or a join's.

- `private post = join(Post)` in the class body, then `title = this.post.title` or, through a relation, `by = this.post.author.name`. A second argument adds conditions, to the columns of an earlier join too.
- It has no table and stays out of the connection. Statics, entities and `Query` read it as any class.
- Served to a page, its own `read` and `write` decide alone, so a page can have an author's name while `User` stays private.
- One class joined whole takes writes, through to its table. Any other View is read-only.

Fixed, in any `Query`:

- A join on a nullable relation read after the joined table was added - `where(user.id).equal(post.editor.id)` - matched every row of that table.
- A required relation read through a left-joined table, such as `post.editor.team` with no editor, dropped the row. Its columns are now `undefined`.
