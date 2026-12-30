---
"@expressive/react": patch
---

Fix a Component rendering over and over, thousands of times a second, when it receives new props while content in the same Suspense boundary or transition is loading. It hit React 19, and transitions on React 18. Components reading a field set by a prop now update once the render which set it commits, so a transition no longer shows the new value early.
