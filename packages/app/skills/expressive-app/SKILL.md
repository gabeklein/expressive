---
name: expressive-app
description: Expressive MVC's native app renderer (@expressive/app) - renders Component classes to NativeScript views on iOS and Android. Use when building or debugging an @expressive/app app - run/render, native tags and events, style() on views, refs, webpack hot reload. Core Model API lives in the expressive-mvc skill.
---

# Native app renderer

`@expressive/app` renders MVC components to NativeScript views - `@nativescript/core` is a peer. Same core as expressive-dom, native views instead of DOM.

## Status

Verified on the iOS simulator; Android and hot `style()` edits are untested. Import only the package root, its JSX runtime entries and `/webpack`.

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

`expressive(webpack)` compiles `.tsx` and, under `ns run`, replaces NativeScript's per-module hot accept with state-keeping hot reload.

## Run

```tsx
// app/app.tsx
import { run } from '@expressive/app';
import { Home } from './home';

run(<Home />);
```

`run(node)` starts the app on a root `GridLayout`. To mount into an existing layout or `ContentView` - a `Page` built elsewhere - use `render(node, view)`, which returns an unmount function and replaces a root rendered into that view before. A layout keeps views it already holds, ahead of rendered ones; a `ContentView`'s content is replaced. Each time NativeScript recreates the root (Android activity recreation), `run` remounts from scratch - Model state does not carry over. An error no `catch()` handles is an uncaught exception, which ends a NativeScript app.

## Tags and props

Tags are NativeScript view classes with a lowercase first letter:
- layouts: `absoluteLayout`, `dockLayout`, `flexboxLayout`, `gridLayout`, `stackLayout`, `wrapLayout`, `contentView`, `scrollView`;
- views: `activityIndicator`, `button`, `datePicker`, `htmlView`, `image`, `label`, `listPicker`, `placeholder`, `progress`, `searchBar`, `segmentedBar`, `slider`, `switch`, `textField`, `textView`, `timePicker`, `webView`.

Props and children:

- Props set view properties of the same name (`text`, `hint`, `isEnabled`, `src`). `null` or `undefined` resets one to its default; `false` is assigned as-is, so `text={cond && 'x'}` shows "false".
- `on` + event name attaches a listener: `onTap`, `onTextChange`, `onCheckedChange`. The handler gets NativeScript's event data, `object` typed as the view; other fields are untyped. A view is set up - props, listeners, children - before it joins its parent, so `onLoaded` sees it complete; `onUnloaded` fires as it leaves.
- Text children of a layout render as `label`s. Text children of a text view (`label`, `button`, `textField`, `textView`) become its `text`.
- `isElement`, `typeOf`, `propsOf` and `childrenOf` from `@expressive/app/jsx-runtime` read elements passed as children.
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

`style(Component, map)`, `_rule` props and the `style` prop work as in expressive-jsx - see expressive-dom's Styles section for the grammar. Declarations land on `view.style`, so values are NativeScript style values. `style()` maps are typed as CSS - write lengths as strings (`fontSize: '32'`, `margin: '12'`) and pass NativeScript-only properties (`horizontalAlignment`, `textAlignment`, `placeholderColor`) through the `style` prop, which also takes numbers. A value native views reject - an invalid color, a `$` variable's `var(--x)` - is dropped, with a dev warning. `className` sets the view's NativeScript CSS class.

Rules with conditions - `:state`, `@media`, `$` conditions - have no native equivalent and are dropped; dev builds warn once per rule. There is no unit pack yet - `Css` is the web pack and is not exported here.

## Hot reload

Under `ns run`, edits to `render()`, methods and `style()` rules patch in place - Model state and `map` rows survive. A Model class that cannot be patched - a new field, `#private` members - fails the update, logging why, and the CLI restarts the app. Edits to plain modules, and changed exports that are neither Model classes nor components, re-run their importers. In dev, `run()` stops NativeScript remounting the root on each edit; under `render()` alone, NativeScript reloads the page after each update - state resets and the old root is not unmounted.

## Portals

`<Portal into={view}>` renders children into a layout or `ContentView` - a view, not a selector. Content goes after what a layout already holds.

## Not supported

- `listView` and other template-driven views; plugin and custom view classes.
- Server rendering and hydration.
