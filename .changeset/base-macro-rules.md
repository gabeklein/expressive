---
"@expressive/jsx": patch
"@expressive/dom": patch
---

A style macro used at the top of a `style()` map applies the rules it returns, where they were silently dropped. Later keys, layers and subclasses override them, and a `_Title` among them throws like any misplaced subcomponent key.
