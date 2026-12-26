---
'@expressive/dev': patch
---

Fix `expressive dev` cross-linking a class module both a page and server code import: the server's copy was handed the class of the copy route generation loaded, so module state keyed by the class went missing.
