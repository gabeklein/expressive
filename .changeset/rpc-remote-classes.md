---
'@expressive/rpc': minor
---

Add classes from a package: a package opts in with a `remote` condition in its `exports`, and a server module may then export a class extending that package's export. The client's stub imports the base from the remote entry, whose `static remote({ address, name, send })` returns the client's class; the normal entry's `static serve(body)` answers each `send` on the server, as one gated call named after the class. Only the stub resolves `remote` - the app's own imports of the package are untouched.
