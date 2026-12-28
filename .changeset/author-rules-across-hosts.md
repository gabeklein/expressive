---
'@expressive/jsx': patch
'@expressive/dom': patch
---

Elements passed to another host's render, such as `renderToString` inside a page, keep the `style()` rules of the component that wrote them.
