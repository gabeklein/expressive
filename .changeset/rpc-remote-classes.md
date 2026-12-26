---
'@expressive/rpc': minor
---

Add classes from a package: a package opts in with an `rpc-runtime` path in its `exports` - as with `jsx-runtime`, only generated code imports it - and a server module may then export a class extending an export of that module. The client's stub imports the base from `<pkg>/rpc-runtime`, whose `static remote({ address, name, send })` returns the client's class; the `static serve(body)` of the base the server imports answers each `send`, as one gated call named after the class. The rpc-runtime's exports are the remote bases - the package's other exports, and the app's own imports of the package, are as before.

Fix a stub's own names colliding with a module's exports: a call or error class named `call`, `at` or `define` no longer breaks its stub.
