# @expressive/mdx

`.mdx` pages for an [`@expressive/dev`](https://www.npmjs.com/package/@expressive/dev) app, unstyled or on a ready-made look for articles and documentation.

```bash
npm install @expressive/dev @expressive/web @expressive/mdx @expressive/mvc vite
```

```tsx
// app/(docs)/index.tsx - /docs, and the frame of the pages beside it
import { Docs } from "@expressive/mdx";

export default class Guide extends Docs {
  site = "Acme";
}
```

```mdx
---
title: Setup
description: From install to first page
---

## Install it

> [!TIP]
> Any package manager works.
```

That page, saved as `app/(docs)/setup.mdx`, is `/docs/setup` - in the sidebar, in search, and prerendered by `expressive dev build`.

- `Mdx` is a Route that adds no markup or styles of its own. Its fields replace markdown elements, and its PascalCase members are components a page uses without importing.
- `Prose` adds a look for reading, with tabs, cards, callouts, steps and code blocks.
- `Docs` adds a sidebar, page contents, search, a light and dark switch, and links between pages.

An app that imports only `Mdx` ships none of the rest. Every piece is a field or method to override, and colors are CSS variables.

The full guide is `skills/expressive-mdx/SKILL.md` in this package.
