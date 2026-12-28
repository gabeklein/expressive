---
"@expressive/rpc": patch
"@expressive/dev": patch
---

An unexpected error a call or its gate throws is logged with `console.error` on the server, in dev and in a build. It was lost behind a build's generic 500. Errors the client receives by class - an `HttpError`, an exported `Error` class - are not logged, so `@expressive/dev` no longer logs an exported class `handle` throws on a call.
