---
"@expressive/dev": patch
"@expressive/web": patch
---

Security: dev refuses the requests of an `api/` folder whose `index.ts` exports a verb, or `Params`, and no `default`, as the build does. It served them ungated.
