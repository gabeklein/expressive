---
"@expressive/rpc": patch
---

A seat with `static ttl = Infinity`, or any ttl past about 24 days, now stays until it ends instead of being dropped right after its call.
