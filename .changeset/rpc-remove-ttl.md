---
"@expressive/rpc": minor
---

A class gate is now per request: each request builds its own instance, which ends with the request. `static ttl`, `static key()` and `install({ ttl })` are removed. Calls one request runs still share its instances, and a gate refuses by throwing from `new()`. A gate class that still declares `key` or `ttl` throws when seated. Keep state meant to outlive a request in a cache or service the app owns, keyed by what later requests carry.

Concurrent requests no longer share a gate instance by timing, so one user's gate state never reaches another's call, and a request through folders without a gate no longer leaves their layers in memory.
