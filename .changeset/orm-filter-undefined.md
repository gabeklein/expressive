---
"@expressive/orm": patch
---

A filter matching a relation by nothing throws. `{ author: { name: undefined } }` picked whichever author came first, usually the newest, so a read, `count`, `update` or `delete` reached that author's rows. So did `{}`, an undefined `id`, a property the class doesn't have, and an order alone.

`update` and `delete` by a filter of only `undefined` values, or `{}`, now also throw on a class with a `subset`, as on any other. Before, they wrote every row in the subset - write those with a `Query`, `where(where(Admin)).delete()`.

At the top level of a filter, `undefined` still drops its condition.

A filter is its own properties, inherited ones ignored, wherever it is read: a write by `Object.create({ title: "a" })` throws. A property a `subset` inherits now scopes reads and writes. Before, both were checked but not applied, so the statement ran without them.
