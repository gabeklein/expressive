---
"@expressive/router": patch
---

`NavLinks` follows the declared order of routes when it changes, or one is added between others. A Route overriding `children` to leave a route out no longer blanks where a later one matches. In an `@expressive/dev` app, it renders a labelled folder without a page of its own through `Group`, not as a link.
