---
'@expressive/dev': patch
'@expressive/web': patch
'@expressive/sql': patch
---

Fix three snags in a new app. `expressive dev` prepares the entity runtime up front, so the first page load no longer fails its first server call and reloads. An app without a `tsconfig.json` no longer prints `Failed to run dependency scan`. `expressive sql check` and `sync` load any file `expressive dev` can on Node 22.15 or later: imports without an extension, and ES modules in a package whose type is `commonjs`.
