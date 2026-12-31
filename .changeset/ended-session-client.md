---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A session given a client ends once its function settles, and a statement begun in it after that throws.

Such work kept the client. Where a pool had lent it to another request by then, it read that request's rows, or every row between requests. Await everything inside the session, keep it open until handed-over work settles, or run that work in its own: `db.session(work, client)`. A transaction still open as the session ends rolls back before `session` resolves; a statement already sent finishes. Sessions without a client are unchanged.
