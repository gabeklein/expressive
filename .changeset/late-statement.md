---
"@expressive/orm": minor
---

A statement begun in a transaction after its function settled throws. It ran on the connection's own handle before, past the transaction and any row security set in it. That covers a promise not awaited, a background task or timer started inside, and a query in a stream, async generator or `Response` the function resolves to. Await it inside, or start it outside. Live rows are unaffected.
