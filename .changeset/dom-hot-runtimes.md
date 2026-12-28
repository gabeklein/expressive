---
"@expressive/dom": patch
"@expressive/mvc": patch
"@expressive/react": patch
---

Hot reload updates function components in place in an app whose JSX runtime re-exports dom's, such as one on `@expressive/dev` - every edit reloaded the page. An unnamed `export default` component or class updates in place too, and an export that changes kind or name updates its importers - beside another component, both left the page stale.

Under `@expressive/react/vite`, an unnamed `export default class` is patched in place, keeping its state. In a module declaring a class, an unnamed default helper or value, a class that isn't a `Model`, or a default given a name updates its importers instead of going stale.
