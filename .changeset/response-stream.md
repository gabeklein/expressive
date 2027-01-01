---
"@expressive/rpc": minor
"@expressive/orm": minor
---

A `Response` a gate, route or fetch handler builds has its body read in the database session open around it, as a returned stream already was. A query made while it streamed ran on the connection's own handle, past the session's client and any row security set on it. It now runs on that client, or throws once the session has ended, which breaks off the reply: use `settle(next())` in `handle` to keep the session open until the body ends.

Such a body is sent in chunks, without the length a runtime gives one it knows. Replies outside a session, and files from `assets`, are untouched.

A gate that answers with a stream in place of one from below also releases its request's scope now.
