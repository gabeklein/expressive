---
"@expressive/dom": patch
"@expressive/react": patch
---

Hot reload works in a module that declares its own `URL`, `location` or other name matching a browser global. `const URL = "..."` beside a class or component threw as the module loaded in dev.
