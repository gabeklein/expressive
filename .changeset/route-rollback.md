---
"@expressive/orm": patch
"@expressive/rpc": patch
"@expressive/dev": patch
---

`db.transaction(() => next())` in `handle` or a gate rolls back when a gate, route or call below throws. Its writes were committed before, as the throw reached the transaction as an error reply. The client gets the same reply as before. A query in the transaction after that throws. A thrown `Redirect` still commits, and so does a returned `Response`, whatever its status.
