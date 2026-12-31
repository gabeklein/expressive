<h1 align="center">@expressive/dom</h1>

<p align="center">
  MVC-native JSX rendering for the DOM - browser and server.
</p>

---

`@expressive/dom` renders Expressive MVC without React or Preact. State lives on classes - a Component field or `<Component for>` - and function components read it with `Model.get()`, re-rendering only for the fields they use.

- Styles scoped to a component, with typed macros, conditions and CSS variables.
- `renderToString` on the server, `hydrate` in the browser.
- `<title>`, `<meta>` and `<link>` from any component.
- Suspense, error boundaries and transitions that keep instances alive.
- Hot reload that keeps state, through `@expressive/dom/vite`.

For file routes, prerendering and server calls, start from [`@expressive/web`](https://www.npmjs.com/package/@expressive/web), which includes this package.

```bash
npm install @expressive/mvc @expressive/dom
```

```jsonc
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@expressive/dom"
  }
}
```

```tsx
import { Model, Component } from '@expressive/mvc';
import { render } from '@expressive/dom';

class Counter extends Model {
  count = 0;
  increment() {
    this.count++;
  }
}

function Count() {
  const { count, increment } = Counter.get();
  return <button onClick={increment}>{count}</button>;
}

const unmount = render(
  <Component for={Counter}><Count /></Component>,
  document.getElementById('app')!
);
```

## Styles

`style(Component, map)` registers rules for the elements a component writes. A `_name` rule applies while the attribute is truthy, or to a matching tag; bare keys style the component's own roots.

```tsx
import { Css } from '@expressive/dom';

const style = Css.use();

function Button({ active }: { active: boolean }) {
  return <button _active={active}>Save</button>;
}

style(Button, {
  padding: 8,
  ':hover': { opacity: 0.8 },
  _active: { fontWeight: 700 }
});
```

A map never reaches inside a child component. A caller styles a child with a rule on its element - `<Button _wide />` - which beats the child's own. Extend `Css` to add macros, named conditions and variables.

The `style` prop takes class names, declarations and nested arrays of both:

```tsx
<button style={[active && 'active', { width }]} />
```

## Server rendering

```tsx
import { renderToString } from '@expressive/dom/server';

const { html, css, head } = await renderToString(<App />);
```

Suspended data and lazy components are awaited. In the browser, `hydrate(<App />, container)` adopts the markup in place.

## Limits

No hooks, synthetic events, streaming or build-time style extraction. React components do not render, and `@expressive/react` cannot share a page with it. Pre-1.0: minor releases may break.

See [the DOM renderer guide](skills/expressive-dom/SKILL.md) for the full API.

## License

MIT
