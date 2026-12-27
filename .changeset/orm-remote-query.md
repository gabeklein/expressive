---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A `Query` built on a page with a class from a server module runs on the server, reads only.

- Selections, counts, relations, joins, groups, order, limit, templates, math and `now` run. Writes, raw SQL and in-memory tables throw on the page.
- The server checks the query against its own classes and builds its own: each table is scoped by its class's `read` rule and subset, `internal` properties are unknown, every value is bound, and a select sends 1000 rows at most.
- Limits: 8 tables, each joined by an equality to one named before it; 1000 listed values; no limit or offset on a count.
- A query is one request, to the class deepest in the server's folders among those it names. `Type.serve(body, passed)` takes the host's `passed`: a query names another class only behind gates that request passed, and no gate runs twice.
- A stand-in asks for its shape as its module loads, and the shape now names the class and the classes its relations reach.
- A property the client doesn't have - `internal`, a getter, a misspelling - throws where a page's `Query` reads it.
- A page importing from `@expressive/sql` no longer prints Vite warnings about Node modules.
