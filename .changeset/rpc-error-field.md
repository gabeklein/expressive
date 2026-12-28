---
"@expressive/rpc": patch
---

An error class's own field named `error` reaches the client - the class's name overwrote it. A field declared as `stack` no longer leaves the server.
