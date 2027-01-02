---
"@expressive/dev": minor
---

`expressive dev build` writes `dist/openapi.json`, an OpenAPI 3.1 document of the routes in `api/`, where there are any. `--no-spec`, or `spec: false` to `runBuild`, skips it. `expressive dev build spec [file]` writes it without a build and lists what it leaves open.

Paths, params, bodies, replies, error statuses and descriptions are read from the code as it is: the files' names, the types, the check passed to `json()`, the `HttpError`s thrown and JSDoc. A check whose library supports Standard JSON Schema gives its own schema. `@security`, `@throws` and `@internal` in JSDoc state what code can't.

Needs `typescript` in the project, 5, 6 or 7.1 and later - without it a build warns and writes none. A built server doesn't load it.
