---
"@expressive/rpc": patch
---

`toNode` answers a request it cannot read, such as one with a malformed `Host`, with 400 - it threw out of the listener, crashing the Node server.
