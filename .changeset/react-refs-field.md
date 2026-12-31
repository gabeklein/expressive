---
"@expressive/react": patch
---

A Component field named `refs` keeps its value - `refs = ref(this)` works as it does on a Model. React wrote an empty object over it when the component mounted.
