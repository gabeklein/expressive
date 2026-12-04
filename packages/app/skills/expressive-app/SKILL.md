---
name: expressive-app
description: Expressive MVC's native app renderer (@expressive/app) - renders Component classes to NativeScript views on iOS and Android. Use when building or debugging an @expressive/app app - run/render, native tags and events, style() on views, refs, webpack hot reload. Core Model API lives in the expressive-mvc skill.
---

# Native app renderer

`@expressive/app` renders MVC components to NativeScript views - `@nativescript/core` is a peer. Same core as expressive-dom, native views instead of DOM.

## Status

Verified on the iOS simulator; Android is untested. Import only the package root, its JSX runtime entries and `/webpack`.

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

`expressive(webpack)` compiles `.tsx` and, under `ns run`, adds hot reload to `.ts`/`.tsx` modules.

## Run

```tsx
// app/app.tsx
import { run } from '@expressive/app';
import { Home } from './home';

run(<Home />);
```

`run(node)` starts the app on a root `GridLayout`. To mount into an existing layout or `ContentView` - a `Page` built elsewhere - use `render(node, view)`, which returns an unmount function and replaces a root rendered into that view before. A layout keeps views it already holds, ahead of rendered ones; a `ContentView`'s content is replaced. Each time NativeScript recreates the root (Android activity recreation), `run` remounts from scratch - Model state does not carry over.

## Tags and props

Tags are NativeScript view classes with a lowercase first letter:
- layouts: `absoluteLayout`, `dockLayout`, `flexboxLayout`, `gridLayout`, `stackLayout`, `wrapLayout`, `contentView`, `scrollView`;
- views: `activityIndicator`, `button`, `datePicker`, `htmlView`, `image`, `label`, `listPicker`, `placeholder`, `progress`, `searchBar`, `segmentedBar`, `slider`, `switch`, `textField`, `textView`, `timePicker`, `webView`.

Props and children:

- Props set view properties of the same name (`text`, `hint`, `isEnabled`, `src`). `null` or `undefined` resets one to its default; `false` is assigned as-is, so `text={cond && 'x'}` shows "false".
- `on` + event name attaches a listener: `onTap`, `onTextChange`, `onCheckedChange`. The handler gets NativeScript's event data, `object` typed as the view; other fields are untyped.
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

`style(Component, map)`, `_rule` props and the `style` prop work as in expressive-jsx - see expressive-dom's Styles section for the grammar. Declarations land on `view.style`, so values are NativeScript style values (`fontSize: 32`, `color: '#3a4ee0'`, `margin: '12'`). `style()` maps are typed on CSS property names - pass NativeScript-only properties (`horizontalAlignment`, `placeholderColor`) through the `style` prop. `className` sets the view's NativeScript CSS class.

Rules with conditions - `:state`, `@media`, `$` conditions - have no native equivalent and are dropped; dev builds warn once per rule. There is no unit pack yet - `Css` is the web pack and is not exported here.

## Hot reload

Under `ns run`, edits to `render()`, methods and `style()` rules patch in place - Model state and `map` rows survive. A Model class that cannot be patched - a new field, `#private` members - fails the update, logging why, and the CLI restarts the app. A changed export that is neither a Model class nor a component re-runs its importers. In dev, `run()` stops NativeScript remounting the root on each edit.

## Portals

`<Portal into={view}>` renders children into a layout or `ContentView` - a view, not a selector. Content goes after what a layout already holds.

## Not supported

- `listView` and other template-driven views; plugin and custom view classes.
- Server rendering and hydration.
