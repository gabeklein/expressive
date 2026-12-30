---
"@expressive/react": patch
---

Fix a Component rendering over and over, thousands of times a second, when it receives new props while content in the same Suspense boundary or transition is loading. It hit React 19, and transitions on React 18. An update caused by new props now waits until the render which passed them commits. Any other update to the Component still renders at once, and shows the new props too.
