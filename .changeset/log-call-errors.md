---
"@expressive/rpc": patch
"@expressive/dev": patch
---

An unexpected error a call or its gate throws is logged with `console.error` on the server, in dev and in a build. A build answered its generic 500 and logged nothing. Errors the client receives by class - an `HttpError`, an exported `Error` class - are not logged, one `handle` throws on a call included.
