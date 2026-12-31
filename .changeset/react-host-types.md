---
"@expressive/react": patch
---

Calling `setState` or `forceUpdate` on a Component is a type error. Neither has ever existed at runtime; they stay declared because React's JSX types ask for them. A Component may now declare methods of its own by those names.
