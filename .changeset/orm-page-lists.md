---
"@expressive/orm": minor
---

A page can hold lists of an entity class it imports from a server module. `where()`, `count()` and `many()` relations work there as on the server: `await claim.statuses` loads, `claim.statuses.insert()` fills the key and adds the entity, and a component follows both. The related class's own `read` and `write` rules decide which rows, whether the page imports it or not.

An entity inserted through a list is placed by every order the list has. It used to go first when there was more than one.
