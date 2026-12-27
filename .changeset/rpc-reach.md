---
"@expressive/rpc": minor
"@expressive/dev": patch
---

A remote class's static `serve` gets a second argument, `reach(Other, run)` - it runs `run` inside the gates of another class a call serves, for a request that names more than its own class. A class beside the call in its module runs at once. Otherwise it rejects when the class is not served at one address or its gates answer the request themselves, and drops what those gates add to the reply. One reach runs at a time.
