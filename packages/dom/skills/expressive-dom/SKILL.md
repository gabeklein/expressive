---
name: expressive-dom
description: Expressive MVC's DOM renderer (@expressive/dom) - renders Model/Component classes to browser DOM or to a string, without React. Use when building or debugging an app on @expressive/dom or @expressive/web - render, renderToString and hydrate, style() and Css maps, native events, code splitting and boundaries, transitions, portals, title and meta tags, Vite hot reload. Core Model API lives in the expressive-mvc skill.
---

# DOM renderer

`@expressive/dom` renders MVC components to browser DOM, with no React or Preact. No streaming, native target, hooks, memo wrapper, synthetic events or build-time style extraction.

An app wanting file routes, prerendering or server calls installs `@expressive/web` instead, which re-exports this package and needs no setup below.

Pre-1.0: minor releases may break. Import only the package root, its JSX runtime entries, `/server` and `/vite`. React components do not render here, and importing `@expressive/react` in the same page or process makes `render` throw.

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
import { Model, Component, pending } from '@expressive/mvc';
import { Css, Portal, hydrate, render } from '@expressive/dom';
```

## Files

Read one when the task is in it:

- [styles.md](styles.md) - writing a macro or a pack's `use()` rules; sharing or overriding maps; styling a subcomponent or a child component; naming conditions and CSS variables, dark mode, themes; a component that takes `style`; a rule that doesn't apply, loses to another or throws; typing a map.
- [boundaries.md](boundaries.md) - lazy loading, `fallback` and `catch`, `pending()` transitions, `<Portal>`.
- [server.md](server.md) - `<title>`, `<meta>` and `<link>`, `<html>` and `<body>` attributes, `renderToString`, `hydrate`.

## Render

`render(node, container)` replaces an existing root in the container and returns an idempotent unmount function.

```tsx
const unmount = render(<App />, document.getElementById('app')!);
unmount();
```

Supported output: intrinsic HTML/SVG elements, fragments, strings/numbers/bigints, FCs, `Component` classes and instances, `has.List` / `has.Pool`, `map.Managed`, portals, arrays, and empty boolean/null/undefined values. Keys preserve DOM ranges across reorder - `<Fragment key={id}>…</Fragment>` for several elements.

Classic JSX (`"jsx": "react"`, or a toolchain without an automatic runtime) uses `createElement(type, props, ...children)` and `Fragment` from the package root - set `jsxFactory: "createElement"` and `jsxFragmentFactory: "Fragment"`, or `import * as React from '@expressive/dom'` under tool defaults (the root also exports the `JSX` namespace type). Attribute typing matches the automatic runtime.

## Events and attributes

Events are native `addEventListener` listeners (`onClick`, `onKeyDown`, `onClickCapture`) with native event objects and propagation. There is no synthetic event layer: `onChange` on a text field fires on commit - use `onInput` per keystroke. Names are native event names; `onDoubleClick` is also accepted for `onDblClick`. `event.currentTarget` is typed as the element; `event.target` is not, since it may be a descendant.

`value` and `checked` follow state, applied after children and other props and compared with the live element on every render - `<select value>` and range bounds included:

- As in React, a controlled one is restored after the event its handler listens to (`onInput` → `input`, `onChange` → `change`; with no handler, `change` for checkboxes, radios and selects, `input` otherwise), once any resulting render has landed. Input accepted into deferred state - the route's query, or a write in `pending()` - stays as typed until its render lands, however long that waits on a load. Refused input stays too while a deferred render of the component writing the field, or one around it, is already queued, or until a navigation its handler began settles. A handler that rejects input - or no handler at all - keeps the field on state; accepted input is left untouched, caret included.
- Both are properties only: no attribute and no textarea text, so `form.reset()` clears bound fields rather than restoring the last render, and `[value=…]` selectors do not match.

`className`, `style`, `dangerouslySetInnerHTML`, callback/object refs, DOM properties, `data-*`, and `aria-*` are supported. `class` is not accepted, and is ignored through untyped spreads. `data-*`, `aria-*`, `draggable`, `spellcheck` and `contenteditable` write booleans as `"true"`/`"false"` - pass `undefined` to omit one for presence selectors. `autofocus` (or `autoFocus`) focuses the element when it is inserted into the document (browsers honor the attribute only at page load).

## Styles

One module defines the app's pack - a subclass of `Css` - and components import its `style`:

```tsx
// style.ts
import { Css } from '@expressive/dom';

class App extends Css {
  readonly $ink = '#222';                             // a CSS variable, --ink
  readonly $mobile = '@media (max-width: 900px)';     // a named condition

  row(gap?: number) {                                 // a macro
    return { display: 'flex', alignItems: 'center', gap };
  }
}

export const style = App.use({
  _button: { padding: 8 }                             // every <button> of a component it styles
});
```

```tsx
import { style } from './style';

function Toolbar({ active }: { active: boolean }) {
  return (
    <nav>
      <button _active={active}>Save</button>
    </nav>
  );
}

style(Toolbar, ($) => ({
  row: 8,
  padding: [12, 16],
  border: [1, 'solid', $.ink],
  _active: { fontWeight: 700, ':hover': { opacity: 0.8 } },
  $mobile: { padding: 4 }
}));
```

- Bare keys at the top are the **base rule**, on each of the component's host roots, through fragments. Any bare key is a CSS property or a **macro**, a method of the pack.
- `_name` is a **rule**: it applies to an element carrying a truthy `_name` attribute, and to every element of that tag the component renders - so never name a flag-only rule for a tag (`_label`, `_small`, `_time`). Nested in a rule, `_name` is a descendant.
- A map reaches only elements the component's own JSX writes, never inside a child component. Style a child through a `_rule` on its element - `<Button _primary />`, with `_primary` in the caller's map - which lands on the child's root.
- It styles `render()` output only: a subcomponent `Title()` is styled under `_Title: { … }` at the top of the map - its own rules and roots.
- `:` keys are states, `@` keys environments, and a `$name` is one named on the pack - or a variable, set by writing it as a key and read as `$.name` from the function form.
- **Px is a number**, alone or in a sequence: `8`, `[0, 'auto', 16]`. Unitless properties stay bare (`zIndex: 3`), `lineHeight` is a ratio up to 4 and px above, durations are ms. Other units are strings. Only in maps - an inline `style={{ lineHeight: 20 }}` is 20 times the font size.
- `_` attributes never reach the DOM. In dev, one no rule matches warns.
- A component rendering host elements calls `style(X)`, even with no map, to get the pack's own rules.
- Rules are static: a value that changes per render goes in the `style` prop. That takes objects, class tokens and arrays of both, falsy entries skipped - `style={[active && 'active', { width }]}` - and inline values beat rules. Replace such values when their contents change, never mutate.
- Later `style()` calls and later maps in one call override key by key. Spreading a shared map replaces its nested rules whole - pass both instead: `style(X, shared, { … })`, `_bar: [shared, { … }]`.
- A caller's rule beats the component's own. Generated classes are not a selector contract - code and tests find elements by `data-*`, `id` or role.

### Conventions

Opinionated, applied by default:

- `style(X, …)` sits directly below `X`, never gathered at the end of a file. Shared maps go above their first use.
- Style attributes come first on an element, bare ones before conditional: `<Link _item _active={here} href={href}>`.
- The pack's module holds its macros, named conditions (`$mobile`) and variables (`$ink`), and exports its `style` and shared maps typed `style.Map<App>`.
- A declaration group repeated in two or three places becomes a macro named for its job (`row`, `line`, `ellipsis`), not its CSS. What varies is its argument; an optional one makes it a flag (`row: true`). Fold repeats as you find them.
- Shared style: a macro groups declarations; app-wide rules - element defaults (`_button`), app roles (`_muted`) - go in `use()`; a shared map for one kind of thing is layered as an extra `style()` argument. Share a component before sharing a map.
- Strings for `calc()`, functions, and comma lists such as two shadows. A structured value that needs typing or units gets a macro taking an object.
- App elements are styled with `_rule` attributes; `className` is for classes defined outside `style()`. A hover or media hook class in app CSS belongs in a map as a condition.

## MVC render scopes

FCs have no renderer-owned state cells or effects. Treat them as pre-hooks stateless components whose MVC reads declare a dependency snapshot:

```tsx
function Total() {
  const { total, checkout } = Cart.get();
  return <button onClick={checkout}>{total}</button>;
}
```

- `Model.get()` works in an FC, `Component.render()`, or a PascalCase subcomponent; outside render it reads the root context, untracked. Only values read through the returned tracking proxy invalidate that scope; same-value writes and unrelated fields do not render it.
- The lookup follows context - a provider replaced, arriving after mount or leaving renders the scope. Once the provider leaves, `get(false)` returns `undefined` and a required `get()` throws.
- An FC owns nothing - same as React. Owned state is a class field or `<Component for={Type}>` above the FC; per-render arguments are attributes assigning fields - `expressive-mvc/component.md#props`.
- Only a `Component` renders - as an element or placed inline (`{page}`). A plain `Model` is data: `<Session />` or `{session}` throws; extend `Component` to render, or provide it with `<Component for={Session} name="x">`. A view of a Model owns it as a field.
- A PascalCase method on any Model rendered as an element (`<this.Label />`, `<session.Badge />`, or passed on and rendered elsewhere) is a subcomponent tracking its owner; called directly it stays a plain method. A PascalCase function field is plain data and renders as an ordinary FC.
- Host-read members on a Component are `render`, `fallback`, `catch` and `key`; a field or method by one of these names opts into that behavior.
- `<Component for>` (`expressive-mvc/state/context.md#providing-with-component`), implicit Component context, and context through portals use MVC `Context`; no renderer context API is exposed.

## Loading and errors

```tsx
const Settings = () => import('./Settings');   // lazy: module scope, no parameters

class App extends Component {
  tries = 0;
  fallback = <p>Loading…</p>;

  catch(error: Error) {
    const { fallback } = this;

    return new Promise<void>(retry => {
      this.fallback = <button onClick={() => retry()}>{error.message} - retry</button>;
    }).then(() => {
      this.fallback = fallback;
      this.tries++;
    });
  }

  render() {
    return <Settings key={this.tries} />;
  }
}
```

- A Component is a suspense and error boundary through its `fallback` and `catch(error, instance)`, members or attributes; a function component never is. The `fallback` shows until what `catch()` returns resolves, then the content renders again, once - a retry that may fail again also changes state the render reads (`tries`); a rejection goes to the boundary above. `<Component fallback={<Spinner />}>…</Component>` makes one anywhere.
- With no boundary above, a suspension throws from `render()` - give the root one: `fallback` on the top Component an FC `App` mounts (`<Layout fallback={null}>`), or `render(<App fallback={null} />, el)` when `App` is itself a Component.
- An `async` component that returns JSX fails - load data in a `set(async …)` field.
- Suspending keeps instances and their state. `await pending(() => { … })` holds the current screen until what the write reveals is ready.

## Head elements

`<title>`, `<meta>` and `<link>` render into `document.head` from any component - write them where their data lives. Of those saying the same thing, the innermost component's wins, and unmounting restores the next one out. Details: [server.md](server.md#head-rules).

## Hot reload (Vite)

```ts
// vite.config.ts
import expressive from '@expressive/dom/vite';

export default defineConfig({ plugins: [expressive()] });
```

Editing a `Model` or `Component` class patches it in place - instances keep their values and re-render with the new methods, getters, `render`, subcomponents and `style()` maps (`expressive-mvc/state/lifecycle.md#hot-patching`). A field, constructor or `new()` change reloads the page, as does any edit to a module declaring a class with `#` private members. Dev server only. A class must be top-level `class X` or `let X = class`; `export default X;` exports a snapshot, so prefer `export default class X` or `export { X as default }`.

A top-level function component (`function View()`, `const View = () => …`, PascalCase) re-renders in place, in a module importing `@expressive/dom` - any `.tsx` on its JSX runtime or one re-exporting it, such as `@expressive/web`'s. Another package's counts if its `jsx-dev-runtime` entry re-exports `hot` from one of these. Components on another runtime, such as React email templates in server code, are left alone. An unnamed `export default` function is a component if it contains JSX; any other changed export re-runs the module's importers, up to a page reload.
