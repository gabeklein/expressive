---
"@expressive/orm": minor
---

A class's `protected static read` and `write` are the rules for who may read and write it through `Remote.handle`.

- Each is called per request, returning `true`, a filter or nothing - an empty filter refuses; `write` receives the operation. A filter joins reads, refuses an insert whose row falls outside it, and limits updates and deletes by id to rows inside it. An update or upsert may write a property a filter names only with a value matching it.
- A filter's type names the entity's own properties and `id`, no longer the members every `Type` has.
- A read or write a rule refuses rejects with a new `Remote.Error` code, `denied`.
- Breaking: `Remote.handle` serves a class by these rules, and one with neither is not served. Give it `protected static read(){ return true }` and `protected static write(){ return true }` to keep serving it whole.
- `Memory` no longer treats a missing or `null` conflict key as a match on upsert, as SQL doesn't.
- `Memory` rejects an insert whose id is already taken, as SQL does.
- An upsert whose conflict key is empty in the row to write is sent as a plain insert.
- Breaking: `Remote.handle` refuses an upsert whose conflict target isn't the id - every part of a composite key - or one `unique` property, as `invalid`.
