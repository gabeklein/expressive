---
"@expressive/rpc": minor
---

Removed `ttl` - a class gate's instance now always ends with the last call holding it, and `install()` takes no options. Calls that overlap with the same `key()` still share one instance. Keep state meant to outlive a call in a cache or service the app owns, keyed by what later requests carry.
