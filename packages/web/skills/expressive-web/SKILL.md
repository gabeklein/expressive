---
name: expressive-web
description: Page imports for an @expressive/dev app (@expressive/web) - Route, Router, Link, NavLinks, styles, page errors and the JSX runtime. Use when writing files under app/, or choosing between importing from @expressive/web and @expressive/dev.
---

# @expressive/web

```bash
npm install @expressive/web    # beside @expressive/dev and @expressive/mvc
```

tsconfig: `"jsxImportSource": "@expressive/web"`.

## What to import from where

| Import | From |
| --- | --- |
| `Route`, `Router`, `Link`, `NavLinks` | `@expressive/web` |
| `render`, `style`, `Css`, `Style`, `Portal`, `Fragment`, `createElement`, `JSX` | `@expressive/web` |
| `Redirect`, `NotFound`, `HttpError` and its family, in a page | `@expressive/web` |
| The same errors in `api/`, `_` modules and `server.ts` | `@expressive/dev/server` |
| `config`, `env`, `Settings`, `Env` | `@expressive/dev` |
| `Model`, `Component`, instructions | `@expressive/mvc` |

The errors are the same classes from either package: a `NotFound` thrown on the server is `instanceof` the page's.

`@expressive/dev` exports the page names too, as the same values. Prefer `@expressive/web`; mixing the two in one app works.

```tsx
// app/(admin)/index.tsx
import { get } from "@expressive/mvc";
import { Link, Redirect, Route } from "@expressive/web";

import { Session } from "../session";

export default class Admin extends Route {
  session = get(Session);

  new() {
    if (!this.session.user) throw new Redirect("/login");
  }

  protected Index() {
    return <Link to="reports">Reports</Link>;
  }
}
```

File routes, params, guards and prerendering: `expressive-dev`. Links and navigation: `expressive-router`. Styling: `expressive-dom`.
