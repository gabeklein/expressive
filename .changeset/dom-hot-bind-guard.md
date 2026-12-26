---
'@expressive/dom': patch
'@expressive/react': patch
---

Fix the `/vite` plugins cross-linking a class module loaded twice on a dev server - under `@expressive/dev`, one both a page and server code import. Classes now bind for patching only where the module can be hot-updated, so a copy loaded without hot updates no longer hands its class to the next.
