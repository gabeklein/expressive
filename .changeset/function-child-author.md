---
'@expressive/jsx': patch
'@expressive/react': patch
---

Style rules on elements a function child creates resolve in the scope that wrote the function, not the component that calls it - `<List>{(item) => <li _row />}</List>` takes `_row` from the component rendering `<List>`.
