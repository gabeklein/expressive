---
"@expressive/mvc": patch
"@expressive/react": patch
---

Adding a Model to a `has` pool or a `map` no longer checks every member already there, which made filling one take time quadratic in its size. The React guide's row selection example passes `this.is` to `selected.has`, as `this` in a getter never matches a member.
