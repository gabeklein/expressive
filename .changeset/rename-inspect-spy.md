---
"@expressive/spy": minor
"@expressive/dev": minor
---

`@expressive/inspect` is now `@expressive/spy`. Replace the dependency and every `@expressive/inspect` import path - `/install`, `/http`, `/bridge`, `/vite` and `/vite/client` keep their subpaths, and the exports are the same, `inspect` included.

Names outside the imports change too, with no fallback to the old ones:

- The global `__EXPRESSIVE_INSPECT__` is `__EXPRESSIVE_SPY__`. A script that presets `record` under the old name is ignored.
- The Vite relay's endpoint `/__inspect` is `/__spy`.
- `virtual:expressive-inspect` is `virtual:expressive-spy`, and the Vite plugin's `name` is `expressive-spy`.
- In `@expressive/dev`, `expressive dev --no-inspect` is `--no-spy`.

The skill is `expressive-spy`, at `node_modules/@expressive/spy/skills/expressive-spy/`. Update `AGENTS.md` pointers, `--preload` and `--import` flags, and Vite config entries that name the package.

`@expressive/dev` depends on `@expressive/spy`: an app that imports the inspector through it changes those import paths, and a hand-written Vite config takes `inspect()` from `@expressive/spy/vite`.
