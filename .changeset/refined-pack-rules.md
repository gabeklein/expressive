---
"@expressive/jsx": patch
---

A component that adds to a pack's rule no longer resets what the pack's other rules set. With `_button` and `_primary` from `App.use()`, a component's own `_button: { marginTop: 8 }` left a `<button _primary>` in the plain button colors. Now the component outranks the pack only on what it declares.
