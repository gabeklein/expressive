---
"@expressive/orm": minor
---

A page can hold lists of an entity class it imports from a server module. `where()`, `count()` and `many()` relations work there as on the server: `await claim.statuses` loads, `claim.statuses.insert()` fills the key and adds the entity, and a component follows both. The related class's own `read` and `write` rules decide which rows, whether the page imports it or not.

This lets a request read and write a class that only a `many()` relation leads to, by its rules and without its folder's gate, as a `one()` relation already did. Check that no `write` rule of such a class counts on a gate.

An entity inserted through a list is placed by every order the list has. It used to go first when there was more than one.

A list whose load fails gives a reader its error. A component or effect reading it used to ask again without end.
