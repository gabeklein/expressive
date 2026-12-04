---
"@expressive/jsx": patch
---

- `<Component for={context}>` renders its children in the given `Context`; changing `for` to, from or between contexts throws.
- When a `catch` boundary handles a component's render error, content inside it no longer renders before the error reaches `catch` or while it recovers - updates queued inside wait until it renders again.
- A transition no longer runs a scope ahead of an enclosing scope leaving in the same update, so content on its way out does not render against the next state.
