---
'@expressive/rpc': patch
'@expressive/dev': patch
---

Client stubs for server calls declare one parameter per argument, so a stub's `length` matches the server function's. `set(load)` for `load(id)` now builds a computed, as its types say, instead of running as a one-shot factory that sends the field name as `id`.
