---
"@expressive/react": patch
"@expressive/mvc": patch
---

A component reading only a computed value that makes a new object no longer re-renders without end while something beside it is suspended.

`@expressive/mvc/host` exports `cause` for adapters: `cause(by, work)` names what caused the updates `work` queues, and `cause()` reads it.
