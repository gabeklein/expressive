---
"@expressive/jsx": patch
"@expressive/dom": patch
"@expressive/react": patch
---

`style()` says so when the page's Content-Security-Policy blocks its stylesheet, rather than failing with `Cannot read properties of null (reading 'insertRule')`.
