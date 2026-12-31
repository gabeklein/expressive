---
"@expressive/dom": patch
"@expressive/web": patch
---

`!important` works in `style()` maps and an element's `style` in the browser. The whole declaration was dropped there, while server output kept it.
