---
"@expressive/dev": patch
---

A file in `api/` that awaits at its top level after making its connection, as to seed it, no longer runs twice where a page sends several requests at once. The second run failed with `Type Project already has assigned connection.`, as did every request after.
