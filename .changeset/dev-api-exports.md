---
"@expressive/dev": minor
---

Every module in `api/` but a `(name).ts` route follows one export rule. An `index.ts` may export calls beside its gate, and needs no gate. A module may re-export calls and `Error` classes of other `api/` modules, so an `api/index.ts` can collect them for the app - each is served where it is declared, under that module's gates. As before, only what the client imports is served.

An index exporting a call that a module on its path also exports, such as `api/orders/index.ts` and `api/orders.ts`, now fails when the client imports it. An index with no gate fails only if it exports nothing or misspells `default`, and dev refuses its folder's requests until it is fixed.
