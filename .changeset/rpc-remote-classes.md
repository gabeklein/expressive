---
'@expressive/rpc': minor
---

Add classes from a package: a package opts in with a `remote` condition in its `exports`, and a server module may then export a class extending an export of that remote entry. The client's stub imports the base from the entry, whose `static remote({ address, name, send })` returns the client's class; the normal entry's `static serve(body)` answers each `send` on the server, as one gated call named after the class. The remote entry's exports are the remote bases - the package's other exports, and the app's own imports of the package, are as before.

Fix a stub's own names colliding with a module's exports: a call or error class named `call`, `at` or `define` no longer breaks its stub.
