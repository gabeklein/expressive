---
"@expressive/dev": minor
---

`pages` on a folder's Route lists the files and folders it routes, in order - plain names included, so they need no parentheses. A listed name without a page, or a route left out, fails generation. Set at runtime, it reorders or withholds pages. An `index.json` with `label`, `meta` and `pages` stands in for an `index.tsx` in a folder without a page of its own. A Route class already using a `pages` field, or a `[pages]` param, needs a rename; an `index.json` in a route folder is now read as this.
