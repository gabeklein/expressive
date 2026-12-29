---
"@expressive/env": minor
---

`expressive env` writes the keys to a global type, `Expressive.Env`, which `Env` extends. An app gets them typed however `@expressive/env` was installed, where pnpm needed it as the app's own dependency. An `env.d.ts` from before still works, and the next run replaces it:

```diff
- import "@expressive/env";
-
- declare module "@expressive/env" {
+ declare namespace Expressive {
```
