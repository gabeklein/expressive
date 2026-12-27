---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

An entity class a client module imports from a server module works on the client, under `@expressive/dev` or `@expressive/rpc`.

- Each package gains an `rpc-runtime` entry, imported only by generated code - the stand-in's base class. The class body, fields and methods stay on the server.
- `Type.serve(body)` answers a stand-in's request as `Remote.handle` does - validation, rules, hooks - for a class with a `read` or `write`.
- The stand-in asks the server for its class's shape once, then runs `load`, `one`, `query`, `insert`, `update` and `delete` by id, and an entity's `set` and `delete`.
- A column says what clients may do with it, through `serve` or `Remote.handle`: `{ write: false }` is sent but never taken from a request, `{ read: false }` is taken but never sent or filtered by, and the `internal` modifier - `hash = str(null, internal)` - is both, so the property stays on the server.
- A read through `serve` sends 1000 rows at most, and refuses one matching more as `invalid`.
