---
name: expressive-app
description: Expressive MVC's native app renderer (@expressive/app) - renders Component classes to NativeScript views on iOS and Android. Use when building or debugging an @expressive/app app - run/render, native tags and events, style() on views, refs, webpack hot reload. Core Model API lives in the expressive-mvc skill.
---

# Native app renderer

`@expressive/app` renders MVC components to NativeScript views - `@nativescript/core` is a peer. It is /dom's counterpart: same core (expressive-jsx), same `style()`, native views instead of DOM.

## Status

Pre-1.0 and early. Verified on the iOS simulator; Android is untested. Import only the package root, its JSX runtime entries and `/webpack`.

```jsonc
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@expressive/app"
  }
}
```

```js
// webpack.config.js
const webpack = require('@nativescript/webpack');
const { expressive } = require('@expressive/app/webpack');

module.exports = (env) => {
  webpack.init(env);
  expressive(webpack);
  return webpack.resolveConfig();
};
```

`expressive(webpack)` compiles `.tsx` and, under `ns run`, adds hot reload.

## Run

```tsx
// app/app.tsx
import { run } from '@expressive/app';
import { Home } from './home';

run(<Home />);
```

`run(node)` starts the app on a root `GridLayout`; a second call is ignored. To mount into an existing NativeScript layout or `ContentView` - a `Page` built elsewhere, a plugin's container - use `render(node, view)`, which returns an unmount function.

## Tags and props

Tags are NativeScript view classes with a lowercase first letter: `absoluteLayout`, `activityIndicator`, `button`, `contentView`, `dockLayout`, `flexboxLayout`, `gridLayout`, `image`, `label`, `scrollView`, `stackLayout`, `switch`, `textField`, `textView`, `wrapLayout`.

- Props set view properties of the same name (`text`, `hint`, `editable`, `src`). `null`, `undefined` or `false` resets one to its default.
- `on` + event name attaches a listener: `onTap`, `onTextChange`, `onCheckedChange`. The handler gets NativeScript's `EventData`, `object` typed as the view.
- Text children of a layout render as `label`s. Text children of a text view (`label`, `button`, `textField`) become its `text`.
- `ref` takes a callback or `{ current }` object and receives the view once it is attached.

```tsx
class Counter extends Component {
  count = 0;

  render() {
    return (
      <stackLayout>
        <label _title>Count: {this.count}</label>
        <button onTap={() => this.count++}>Increment</button>
      </stackLayout>
    );
  }
}
```

## Styles

`style(Component, map)`, `_rule` props and the `style` prop work as in expressive-jsx - see expressive-dom's Styles section for the grammar. Declarations land on `view.style`, so keys and values are NativeScript style properties (`fontSize: 32`, `color: '#3a4ee0'`, `margin: '12'`). `className` sets the view's NativeScript CSS class.

Rules with conditions - `:state`, `@media`, `$` conditions - have no native equivalent and are dropped; dev builds warn once per rule. There is no unit pack yet - `Css` is the web pack and is not exported here.

## Hot reload

Under `ns run`, edits to `render()`, methods and `style()` rules patch in place - Model state and `map` rows survive. A changed class shape (a new field), a class with `#private` members, or a changed non-component export restarts the app, logging why. `run()` stops NativeScript remounting the root on each edit.

## Not supported

- `Portal` takes a view node, not a selector.
- Server rendering and hydration.
