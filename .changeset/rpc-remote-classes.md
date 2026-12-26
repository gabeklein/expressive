---
'@expressive/rpc': minor
---

Add classes from a package: a server module may export a class extending a package's export, and the client imports a stand-in the package makes. The base's `static remote({ address, name, send })` returns the client's class; its `static serve(body)` answers each `send` on the server, as one gated call named after the class.

Breaking: a class extending a package's export no longer fails the build when it is not an Error - it stays on the server and its client export throws on use. An error class extending a package's Error (`extends ZodError`) now imports that base into the client and is rebuilt extending it; its `type`/`detail` fields and duplicate name are refused when the server loads.
