---
"@expressive/orm": minor
---

A statement begun in a transaction after its function settled throws. It ran on the connection's own handle before, past the transaction and any row security set in it. So does one called inside without `await` and not yet sent by then - uncaught, that rejection ends a Node process. It also covers a background task or timer started inside, and a query in a stream, async generator or `Response` the function resolves to. Await it inside, or start it outside. Live rows are unaffected.
