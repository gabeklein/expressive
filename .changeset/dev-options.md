---
"@expressive/dev": minor
"@expressive/web": minor
---

Dev passes `OPTIONS` to the app, as the build does. Vite answered it first, so a route's `OPTIONS`, a gate or `handle` never saw a preflight, and pages on other localhost ports could read replies the built server would keep from them.

A page on another local port that calls the dev server needs CORS headers from the app, or `server.cors` in your Vite config.
