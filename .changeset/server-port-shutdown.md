---
"@expressive/dev": minor
"@expressive/web": minor
---

The built Node server listens on the variable `PORT`, as most hosts set it, over `port` from `index.ts`. On `SIGTERM` or `SIGINT` it takes no more requests, gives those it has up to five seconds, and exits. It died at once, and in a container, as process 1, ignored both. A root `server.ts` still does as it likes.
