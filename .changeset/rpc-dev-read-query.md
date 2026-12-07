---
"@expressive/rpc": patch
---

The dev server loads a folder whose gate extends a Model from a pre-bundled dependency. The gate check resolved `@expressive/mvc` to Vite's optimized copy, `.vite/deps/@expressive_mvc.js?v=…`, and read that path with its query, failing with ENOENT on every page.
