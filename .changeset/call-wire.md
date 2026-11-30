---
"@expressive/rpc": minor
"@expressive/dev": minor
---

Calls are plain REST requests. A call is `POST <module path>/<name>` (`/api/account/rename`) with `content-type: application/json` and a JSON object keyed by parameter name, read from the source at build: one destructured parameter is the body itself, a rest parameter is one key holding an array, no parameters send no body. The reply is the value as JSON, 204 for `undefined`, or `application/problem+json` with `status`, `detail` and a `type` naming the error class, its own fields beside. A call URL answers its own refusals: 405 for another method, 415 for another content-type, 403 for `Sec-Fetch-Site: cross-site`; dev's verbs other than `GET`, `HEAD` and `OPTIONS` refuse cross-site requests too.

Breaking: the `x-expressive-call` header, the `{ value }` envelope, the `codec=expressive` content-type parameter and `protocol`'s `isCall` are gone, and so are rpc's `opaque` option and dev's `remote` setting - a call is named by its path on every build. Parameter names are now part of the wire. A test double answers `application/json` with the bare value. rpc's plugin stubs call `call(path, name, body)` and no longer take `.with()` - use the `api` tree for `signal` and `timeout`. A body may also be a JSON array by position - provisional, for `client().api`, which has no build to read names from; `handler(tree)` takes arrays only.
