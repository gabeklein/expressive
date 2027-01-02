---
"@expressive/mvc": patch
"@expressive/dom": patch
---

A mounted Component takes less memory - about 8% less on dom for a table row of four cells. Collections an instance or element may never use are made when first needed, and an element without inline styles no longer has its `style` read.
