---
"@expressive/rpc": patch
---

Refuse gated calls and routes where a second copy of `@expressive/mvc` is loaded, naming it. A function gate that started a Model of the other copy let the request through before the Model's async `new()` could refuse it.
