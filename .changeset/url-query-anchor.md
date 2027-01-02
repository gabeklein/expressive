---
"@expressive/url": patch
---

A link or `go` to only a query keeps the route's path as it is. `?tab=b` at `/posts/1` went to `/posts/1/?tab=b`. At `/posts/1/` it now drops the trailing slash, as a hash does, and the `href` is canonical: `?a=1&a=2` renders as `?a=2`.
