---
"@expressive/dev": patch
---

A page may extend a class it imports from a server module. `class TooLate extends Late {}` at a route module's top level, with `Late` an Error class from `api/` or a `_` module, failed route generation with "Class extends value undefined", breaking `expressive dev build`: generation loads server modules empty. They now load with a blank class for each class they export, refreshed in the dev server when the module is edited.
