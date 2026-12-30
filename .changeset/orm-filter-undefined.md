---
"@expressive/orm": patch
---

A filter matching a relation by nothing throws. `{ author: { name: undefined } }` picked whichever author came first, usually the newest, so a read, `count`, `update` or `delete` reached that author's rows. So did `{}`, an undefined `id`, a property the class doesn't have, and an order alone.

At the top level of a filter, `undefined` still drops its condition.

A filter is its own properties, inherited ones ignored, wherever it is read: a write by `Object.create({ title: "a" })` throws. Before, one was checked but not applied, so the statement ran without it.
