---
"@expressive/dev": minor
"@expressive/web": minor
---

`expressive dev openapi [file]` writes an OpenAPI 3.1 document for the routes in `api/`, `openapi.json` by default. `@expressive/dev/openapi` (`@expressive/web/openapi` in a web app) exports a function returning the same document, for a route that serves it - nothing does otherwise.

Paths, params, bodies, replies, error statuses and descriptions are read from the code as it is: the files' names, the types, the check passed to `json()`, the `HttpError`s thrown and JSDoc. A check whose library supports Standard JSON Schema gives its own schema. `@security`, `@throws` and `@internal` in JSDoc state what code can't. What can't be read is left open, and the command lists it.

Needs `typescript` in the project, 5, 6 or 7.1 and later. A built server doesn't load it.
