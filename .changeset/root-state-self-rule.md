---
"@expressive/jsx": patch
"@expressive/dom": patch
"@expressive/email": patch
---

A rule under a state at the top of a map applies to the component's root itself, not only to elements inside it. `':hover': { _row: … }` styles a root written `<div _row>`, and a pack's `$dark: { _button: … }` styles a component whose root is the button.

A tag rule meant only for inner elements now reaches a root of that tag: `':hover': { _div: … }` also styles a root `<div>`. Name the inner elements with a rule of their own to leave the root out.
