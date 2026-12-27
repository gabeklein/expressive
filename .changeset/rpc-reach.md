---
"@expressive/rpc": minor
"@expressive/dev": patch
---

A remote class's static `serve` gets a second argument, `reach(Other, run)` - it runs `run` inside the gates of another class a call serves, for a request that names more than its own class. It rejects when no call serves the class or its gates answer the request themselves.
