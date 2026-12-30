---
"@expressive/sql": patch
"@expressive/postgres": patch
---

Raw SQL in a `Query` condition stays within it: `where(user.age).equal(where("0 OR 1 = 1"))` renders in parentheses. Before, its `OR` applied to every other condition of the query too.
