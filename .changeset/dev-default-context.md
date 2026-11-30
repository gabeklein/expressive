---
"@expressive/dev": minor
---

A route `default` class is state: `Layout`, the pages below and the folder's `Catch` render in the route's context, where the default and the Models it owns are found and stay current - a rebuilt default swaps in without remounting the content. A `Catch` for the route's own refused default renders without the previous one. Effects start only in the browser, never during server render or prerender. Its `render()` is no longer placed around the content; a leaf Component `default` still renders as the page. A Component index default no longer warns about unplaced children.
