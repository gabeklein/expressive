---
"@expressive/jsx": patch
"@expressive/dom": patch
"@expressive/web": patch
---

A `Portal`, `<title>`, `<meta>` or `<link>` which first appears while a `fallback` covers it stays off the page until the content shows, then takes its place among the others. A tag was missing from the head until the next render, and a portal showed early. Portals of nested boundaries, and of a fallback, now follow the boundary around them.
