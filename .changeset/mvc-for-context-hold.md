---
"@expressive/mvc": minor
---

`<Component for={context}>` renders its children in an existing `Context`, which the host neither registers nor pops. `hold()` on `@expressive/mvc/host` activates an instance with its effects and `ready` handlers parked until released.
