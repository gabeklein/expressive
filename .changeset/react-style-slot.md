---
"@expressive/react": patch
---

A `_rule` on a component inside a library slot applies - `<Dialog.Content _panel>` in Radix's `Dialog.Portal`. It threw `Failed to set an indexed property [0] on 'CSSStyleDeclaration'`, as the slot merges the `style` it finds there.
