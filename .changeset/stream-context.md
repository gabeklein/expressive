---
"@expressive/rpc": patch
---

A streamed reply reads its source in the async context it was sent in, such as the database session its request runs in.

Before, a query made while streaming ran outside `db.session(() => next(), client)`: on the connection's own handle, past any row security set on the request's client. A stream inside a `Response` the app builds itself is still read by the host, in no session.
