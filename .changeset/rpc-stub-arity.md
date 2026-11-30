---
'@expressive/rpc': patch
'@expressive/dev': patch
---

Client stubs for server calls declare the server function's parameters, defaults included, so a stub's `length` equals the source's. `set(load)` for `load(id)` now builds a computed, as its types say, instead of running as a one-shot factory that sends the field name as `id`; `set(list)` for `list(page = 1)` stays a factory on both client and server.
