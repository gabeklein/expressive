# @expressive/web

What the pages of an [`@expressive/dev`](https://www.npmjs.com/package/@expressive/dev) app import: `Route`, `Link`, styles, page errors and the JSX runtime.

```bash
npm install @expressive/dev @expressive/web @expressive/mvc
```

```json
{ "compilerOptions": { "jsx": "react-jsx", "jsxImportSource": "@expressive/web" } }
```

```tsx
// app/(todos).tsx - /todos
import { Link, Route } from "@expressive/web";

export default class Todos extends Route {
  count = 0;

  protected Index() {
    return (
      <main>
        <button onClick={() => this.count++}>{this.count}</button>
        <Link to="/">Home</Link>
      </main>
    );
  }
}
```

`@expressive/dev` runs the app - the dev server, the build, `api/` and settings - and routes the files in `app/`. This package is the names those files import.

The full guide is `skills/expressive-web/SKILL.md` in this package.
