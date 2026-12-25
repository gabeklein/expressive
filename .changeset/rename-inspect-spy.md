---
"@expressive/spy": minor
"@expressive/dev": minor
---

`@expressive/inspect` is now `@expressive/spy`. Replace the dependency and every `@expressive/inspect` import path - `/install`, `/http`, `/bridge`, `/vite` and `/vite/client` keep their subpaths. An entry that imports `virtual:expressive-inspect` imports `virtual:expressive-spy`, and the Vite plugin's `name` is `expressive-spy`. The exports, the `__EXPRESSIVE_INSPECT__` global and the `/__inspect` endpoint are the same.

The skill is `expressive-spy`, at `node_modules/@expressive/spy/skills/expressive-spy/`. Update `AGENTS.md` pointers, `--preload` and `--import` flags, and Vite config entries that name the package.

`@expressive/dev` depends on `@expressive/spy`: an app that imports the inspector through it changes those import paths, and a hand-written Vite config takes `inspect()` from `@expressive/spy/vite`. The `--no-inspect` flag is the same.
