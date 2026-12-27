---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

An entity class a client module imports from a server module works on the client, under `@expressive/dev` or `@expressive/rpc`.

- Each package gains an `rpc-runtime` entry, imported only by generated code - the stand-in's base class. The class body, fields and methods stay on the server.
- `Type.serve(body)` answers a stand-in's request as `Remote.handle` does - validation, rules, hooks - for a class a rule covers.
- The stand-in asks the server for its class's shape once, then runs `load`, `one`, `query`, `insert`, `update` and `delete` by id, and an entity's `set` and `delete`.
