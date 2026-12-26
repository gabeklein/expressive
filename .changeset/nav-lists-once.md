---
"@expressive/router": patch
---

`NavLinks` lists each page once: a Route subclass rendered through `as` no longer adds a second level for its section once mounted, and an index page is left out where its section already links the same path, unless it has a label of its own.
