---
"@expressive/mvc": patch
---

An upstream `get(Type)` or `get(Model)` field which resolves to the instance's owner is no longer enumerable, like any other `get` field - `Object.keys`, spread and `ref(this)` listed it.
