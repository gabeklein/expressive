---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A `Query` built on a page with a class from a server module runs on the server, reads only.

- Selections, counts, relations, joins, groups, order, limit, templates, math and `now` run. Writes, raw SQL and in-memory tables throw on the page.
- The server checks the query against its own classes and builds its own: each table is scoped by its class's `read` rule and subset, `internal` properties are unknown, every value is bound, and a select sends 1000 rows at most.
- Limits: 8 tables, each joined by an equality to one named before it; 1000 listed values; no limit or offset on a count.
- `Type.serve(body, reach)` takes the host's `reach`, running another class's gates before a query joins it.
- A stand-in asks for its shape as its module loads, and the shape now names the class and the classes its relations reach.
