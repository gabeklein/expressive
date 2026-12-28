---
"@expressive/dom": patch
---

Hot reload updates function components in place in an app whose JSX runtime re-exports dom's, such as one on `@expressive/dev` - every edit reloaded the page. An unnamed `export default` component or class updates in place too, and an export that changes kind or name updates its importers - beside another component, both left the page stale.
