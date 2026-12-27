---
'@expressive/dom': patch
'@expressive/react': patch
---

Fix the `/vite` plugins showing an older save after several in quick succession. A module saved again as it loads can run after the newer version of itself, and patched its classes back to the older ones until the next edit. Classes, and dom's function components, now stay on the newest.
