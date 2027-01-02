---
"@expressive/dom": patch
"@expressive/jsx": patch
---

A controlled field keeps what was typed while the render it caused is still to come, as with an input bound to the route's query. It went back to the old value in between, which dropped fast keystrokes, moved the caret to the end and broke input methods.
