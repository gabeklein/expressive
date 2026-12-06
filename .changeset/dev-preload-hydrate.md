---
"@expressive/dev": patch
---

A prerendered page now loads the route code its render used before hydrating, so a lazy page or layout renders without suspending mid-hydration. A layout part that reads state its page sets during render - a table of contents or heading beside the page - adopts the server markup instead of emptying and refilling it on load.
