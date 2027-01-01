---
"@expressive/orm": patch
"@expressive/rpc": patch
"@expressive/dev": patch
---

`db.transaction(() => next())` in `handle` or a gate rolls back when a gate, route or call below throws. Its writes were committed before, as the throw reached the transaction as an error reply. The client gets the same reply as before. A thrown `HttpError` or `Redirect` rolls back too; a returned `Response` commits, whatever its status.
