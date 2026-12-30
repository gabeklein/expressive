---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

`Type.insert` on a page resolves the stored row, frozen, as its type says and a server does - it used to resolve an entity, whose relations read as entities where the type gave an id. For the entity, insert through a list: `Note.where({ owner }).insert({ text })`.

A page's `insert` and `set` take a row as a relation, as a server does: `Note.insert({ author: await Author.insert({ name }) })`.
