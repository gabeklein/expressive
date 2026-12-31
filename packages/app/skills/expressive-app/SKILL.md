---
name: expressive-app
description: Native apps on Expressive MVC (@expressive/app) - pages from an app/ folder and server calls from api/, rendered to NativeScript views on iOS and Android. Use when building or debugging an @expressive/app app - setup, routes and calls natively, native tags and events, style() on views, refs, hot reload, builds. File routes and api/ rules live in the expressive-dev skill, the Model API in expressive-mvc.
---

# Native apps

Experimental and unreleased. Runs on the iOS simulator, in dev and as an unsigned release build. Android, real devices and signed builds are untested.

`@expressive/app` is a platform on `@expressive/dev`: `app/` holds file routes, `api/` holds server functions, as in expressive-dev. Import everything from `@expressive/app` - not `@expressive/dev`, `/web` or `/dom`. `@nativescript/core` 9.2 or newer is a peer.

## Setup

```bash
npm install @expressive/app @expressive/mvc @nativescript/core
npm install -D nativescript @nativescript/ios @valor/nativescript-websockets typescript
```

NativeScript's dev server imports `@valor/nativescript-websockets`; without it the app doesn't boot in dev.

```ts
// nativescript.config.ts
import type { NativeScriptConfig } from '@nativescript/core';

export default {
  id: 'com.example.app',
  appPath: 'app',
  appResourcesPath: 'App_Resources',
  bundler: 'vite',
  bundlerConfigPath: 'node_modules/@expressive/app/dist/config.js'
} as NativeScriptConfig;
```

```ts
// index.ts - settings of the server built for api/: port, target, handle
import { config } from '@expressive/app';

export default config({ port: 3000 });
```

```jsonc
// package.json
{ "main": ".expressive/main.tsx" }
```

```jsonc
// tsconfig.json
{ "compilerOptions": { "jsx": "react-jsx", "jsxImportSource": "@expressive/app" } }
```

`main` is generated from `app/`. Keep the Vite config out of the project root - `expressive dev` would read it as its own. An app needs no entry of its own.

`index.ts` may be left out, except in a workspace that also installs `@expressive/web`: `expressive dev` finds both, and runs the one it imports from. Give each app its own folder, `package.json` and `index.ts`.

## Run and build

- Dev: `npx expressive dev` starts the app on an iOS simulator with the project's own NativeScript CLI, whose Vite server also serves `api/`. `--device android` picks an emulator, `--port` the port. `index.ts`'s `port` is the built server's. `--no-inspect` and `--no-env` are refused.
- Stop it with Ctrl-C. NativeScript and its server end; the simulator stays open.
- Server: `npx expressive dev build` writes `dist/server`. It records the calls the app imports; any other server function answers 404.
- App: `API_URL=https://api.example.com npx ns build ios --release`. `API_URL` is where calls go, fixed at build. Without it every call fails.
- Build both from the same source. An installed app keeps calling the functions it was built with, so keep those served after a deploy.

An app that doesn't start exits 1. Once it runs, errors show and the next save retries.

The dev server answers this machine only and refuses other origins. For a device, set `NS_HMR_PREFER_LAN_HOST=1` or `NS_HMR_HOST=<address>` - anyone on the network can then call `api/`.

## Routes

`Route`, `Router` and params work as in expressive-dev, with history in memory and no address bar.

- Navigate with `this.go('/order/7')` or `Router.get().back()`. `Link` and `NavLinks` render HTML, so they are not exported.
- A server function a page shares with nothing above it can sit beside the route, in a `_` module, as on the web.
- `Redirect` to another origin is not supported.
- An address nothing matches shows a plain "Not found" screen, an uncaught error "Something went wrong" with a retry. Declare `Default` or `Catch` for your own.
- Android activity recreation remounts from scratch - Model state does not carry over.

To render into a layout or `ContentView` built elsewhere, use `render(node, view)` from `@expressive/app/client`. It returns an unmount function.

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

Edits to `render()`, methods and `style()` rules patch in place - Model state survives. An edited `new()` on a route builds that route again. A Model class that cannot be patched - a new field, `#private` members - restarts the app, logging why. Changed exports that are neither Model classes nor components re-run their importers.

## Portals

`<Portal into={view}>` renders children into a layout or `ContentView` - a view, not a selector. Content goes after what a layout already holds.

## Not supported

- `listView` and other template-driven views; plugin and custom view classes.
- Server rendering and hydration.
