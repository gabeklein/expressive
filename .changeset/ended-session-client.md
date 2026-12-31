---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A session given a client ends once its function settles, and a statement begun in it after that throws.

Such work kept the client. Where a pool had lent it to another request by then, it read that request's rows, or every row between requests. Await everything inside the session, or run work that outlives it in its own: `db.session(work, client)`. Sessions without a client are unchanged.
