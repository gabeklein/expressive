---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

`View` is a base for a class of columns taken from others - some of one table's, or a join's.

- `#post = join(Post)` in the class body, then `title = this.#post.title` or, through a relation, `by = this.#post.author.name`. A second argument adds conditions, to the columns of an earlier join too.
- It has no table and stays out of the connection. Statics, entities and `Query` read it as any class.
- Served to a page, its own `read` decides alone, so a page can have an author's name while `User` stays private.
- It is read-only. Write to a class it joins.

The docs and the error for listing one now call a subclass with no fields of its own an alias, not a view.
