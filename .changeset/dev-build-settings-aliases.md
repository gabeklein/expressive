---
"@expressive/dev": patch
---

`expressive dev build` resolves `index.ts`'s imports with the app's `resolve` options, so aliases and `tsconfigPaths` work there as they do in dev.
