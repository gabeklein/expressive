---
"@expressive/dom": patch
"@expressive/mvc": patch
"@expressive/url": patch
---

A field bound to the route's query keeps what was typed under a router whose `navigate` applies its work later, as inside `document.startViewTransition`. It went back to the old value first, which broke input methods and moved the caret. Needs all three packages.

Refused input is put back at once where a component around the field happens to have a deferred render queued.
