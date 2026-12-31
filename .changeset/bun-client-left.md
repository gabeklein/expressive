---
"@expressive/rpc": patch
---

A client which leaves mid-reply aborts the request and cancels its stream on Bun too, for a request without a body. Bun reports it on the connection, not the response; for a request whose body was read it reports nothing.
