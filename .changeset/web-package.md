---
"@expressive/web": minor
"@expressive/dev": minor
"@expressive/mdx": minor
---

`@expressive/web` is now the one package a web app installs: pages, `api/`, calls, the JSX runtime, the Vite plugins and `expressive dev`. `@expressive/dev` keeps the server, the build and the scan of `app/`, and serves an `api/` alone.

An app with pages moves by its imports. Replace `@expressive/dev` with `@expressive/web` in `package.json`, `jsxImportSource`, `declare module` and every file - each entry keeps its name:

```diff
- import { Link, Route } from "@expressive/dev";
+ import { Link, Route } from "@expressive/web";
```

- `expressive dev` and `expressive dev build` work as before. With pages and only `@expressive/dev` installed they stop, naming `@expressive/web`.
- `@expressive/dev` no longer exports `Link`, `NavLinks`, the styling and rendering names, `/jsx-runtime` or `/jsx-dev-runtime`, and no longer depends on `@expressive/dom`.
- `expressive()` from `/vite` includes hot reload. Remove `hot()` from `@expressive/dom/vite` beside it: with both, the page fails to load.
- `runBuild` from `@expressive/dev/vite` takes a platform in place of `html`, which moved to `@expressive/web/vite`'s.
- `@expressive/mdx` runs on `@expressive/web`, still picked up where it is installed.
