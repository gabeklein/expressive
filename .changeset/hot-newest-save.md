---
'@expressive/dom': patch
'@expressive/react': patch
---

Fix the `/vite` plugins showing an older save after several in quick succession. The browser may run modules loaded together newest first, and each patched the classes as it ran, so the oldest was left in place until the next edit.
