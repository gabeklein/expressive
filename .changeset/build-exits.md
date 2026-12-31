---
"@expressive/cli": patch
"@expressive/dev": patch
"@expressive/web": patch
---

`expressive dev build` exits when a page's module starts a timer as it loads, or a failed build leaves something running. It printed "Prerendered" and hung, stalling a CI deploy. What still runs gets five seconds to finish, then a line on stderr says it was cut off; a build that leaves nothing running exits at once, as before. A build that Vite's `build.watch` keeps going is left alone, and `runBuild` never ends its caller's process.
