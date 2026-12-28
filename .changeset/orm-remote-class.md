---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

An entity class a client module imports from a server module works on the client, under `@expressive/web` or `@expressive/rpc`.

- Each package gains an `rpc-runtime` entry, imported only by generated code - the stand-in's base class. The class body, fields and methods stay on the server.
- `Type.server()` returns the function answering a stand-in's requests as `Remote.handle` does - validation, rules, hooks - for a class with a `read` or `write`.
- The stand-in asks the server for its class's schema once, then runs `load`, `one`, `query`, `insert`, `update` and `delete` by id, and an entity's `set` and `delete`.
- A `one()` relation of an entity on the page loads on first read, suspending - for every entity that came with it, in one request, by the related class's own rules, whether or not the page uses that class - unless it is behind a further gate or has its own `static server`, where the page must. `columns` has its id without loading.
- A column says what clients may do with it, through its stand-in or `Remote.handle`: `{ write: false }` is sent but never taken from a request, `{ read: false }` is taken but never sent or filtered by, and the `internal` modifier - `hash = str(null, internal)` - is both. A row your own server function returns still carries every column.
- A stand-in's read gets 1000 rows at most, and one matching more is refused as `invalid`.
