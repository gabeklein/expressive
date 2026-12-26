---
"@expressive/dev": patch
---

A page may extend a class it imports from a server module. `class TooLate extends Late {}` at a route module's top level, with `Late` an Error class from `api/` or a `_` module, failed the build and the dev server's route generation with "Class extends value undefined": generation loads server modules empty. They now load with a blank class for each class they export.
