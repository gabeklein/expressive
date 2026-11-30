---
"@expressive/dev": minor
---

Plain file names route in `app/` and `api/`: `about.tsx` serves `/about`, `api/hello.ts` serves `/api/hello`. A name starting with `_` is private, along with everything below it - never a route, never callable, and never importable by the client from `api/`. `*.test.*`, `*.spec.*` and `.d.ts` files are never routes, in `app/` too. In `app/`, a file is a route when it exports `default`, `Page`, `Layout`, `Loading` or `Catch`; any other module is support code. A file beside a folder whose `index` serves the same path fails generation. Parenthesised and bracketed names fail generation, naming what each became: `(about).tsx` is `about.tsx`, `[id].tsx` a `Params` export, `[...].ts` a module `default` or a rest param. While one remains, so does each plain file the old names left out that would now route - rename it `_name` to keep it private, or keep the name to route it once the old names are gone. Dev's 404 no longer names a helper at the path.
