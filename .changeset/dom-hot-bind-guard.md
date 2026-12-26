---
'@expressive/dom': patch
'@expressive/react': patch
---

Fix the `/vite` plugins cross-linking a module loaded twice on one dev server, as `@expressive/dev` loads a module that a page and server code both import: the second copy was handed the first copy's classes. Classes, and dom's function components, now bind only where the module can be hot-updated.

A server module runner with hot updates off (`hmr: false`) therefore loads plain classes - no patching and no `hot.replaced` events.
