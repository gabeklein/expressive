---
"@expressive/router": patch
---

`NavLinks` follows the declared order of routes when it changes, or one is added between others. A Route overriding `children` to leave a route out no longer blanks where a later one matches.
