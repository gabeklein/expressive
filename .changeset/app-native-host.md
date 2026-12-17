---
"@expressive/app": minor
---

New package: render Expressive components to NativeScript views. `run(node)` starts an app and `render(node, view)` mounts into an existing layout. Tags are NativeScript view classes (`stackLayout`, `label`, `button`, …) and `on*` props attach their events. `style()` rules apply to `view.style`, and conditional rules are dropped with a dev warning. `@expressive/app/webpack` adds TSX and state-keeping hot reload to a NativeScript webpack config.
