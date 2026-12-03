---
"@expressive/react": minor
---

Style React components with `style()` maps and `_rule` attributes. Set `jsxImportSource: "@expressive/react"` (React 19) and import `style`, `Style` or `Css` from `@expressive/react`. Server rendering emits React's precedence `<style>` groups and hydrates with plain `hydrateRoot`; components from other libraries receive the rules as `className`. `@expressive/react/vite` keeps one copy of the style engine and registers styled components with React Refresh. Apps without the styled runtime render as before.
