---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

A query runs in the transaction and session it was made in.

- `db.session(() => User.query(), client)` ran on the connection's own client instead of `client`. It did wherever `fn` returned a query rather than awaiting it.
- On Bun, a transaction hung for good at `count()`, or where its async function returned a query after awaiting something else.
- A query made in a session with a client, and first awaited after it ended, throws. It ran on the connection's own client.
