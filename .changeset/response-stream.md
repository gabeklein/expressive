---
"@expressive/rpc": minor
"@expressive/dev": minor
"@expressive/orm": minor
---

A stream that leaves a database session given a client no longer queries on the connection's own handle, past that client and any row security set on it.

- A `Response` a gate, route or fetch handler builds has its body read in the session open around it, as a returned stream already was. A query in it runs on the session's client, or throws once the session has ended, which breaks off the reply.
- `db.session(fn, client)` reads a `ReadableStream`, async generator or streaming `Response` that `fn` resolves to in that session, so a query in it throws. **Breaking:** one that queried after `fn` returned it must query first, or keep `fn` open until it ends - `settle(next())` in an app's `handle` does.

Not caught: a stream that leaves through an outer variable, inside another object, or from `db.transaction` outside such a session - and a handler of Bun's `HTMLRewriter`, which Bun runs in no session.

Such a `Response` is a new one, sent in chunks, without the `Content-Length` a runtime adds for a body it knows; one you set is kept, except on Workers. Replies outside a session given a client, `fetch`ed ones returned as they are, and files from `assets` are untouched.

In a session given a client, and under `settle` there, bytes are read in larger chunks where the runtime allows, up to 256 KB on Node and Workers. Workers gave 4 KB, which made large replies slow.

A gate that answers with a stream in place of one from below also releases its request's scope now.
