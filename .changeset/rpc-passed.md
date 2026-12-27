---
"@expressive/rpc": minor
"@expressive/dev": patch
---

A remote class's static `serve` gets a second argument, `passed(Other)` - whether the request already passed every gate before another class a call serves, for a request that names more than its own class. False for a class not served at one address, or behind a gate the call is not behind. It runs no gate.
