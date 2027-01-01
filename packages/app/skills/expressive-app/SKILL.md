---
name: expressive-app
description: Native apps on Expressive MVC (@expressive/app) - pages from an app/ folder and server calls from api/, rendered to native views on iOS and Android. Use when building or debugging an @expressive/app app - setup, routes and calls natively, tags such as view, row, text and input, NativeScript's own views, style(), refs, hot reload, builds. File routes and api/ rules live in the expressive-dev skill, the Model API in expressive-mvc.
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
// index.ts
import { config } from '@expressive/app';

export default config({ id: 'com.example.app' });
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

`App_Resources/` at the root holds icons, the launch screen and native manifests. `platforms/` is generated - ignore it in git, and edit nothing there.

Beside a web app in one workspace, give each its own folder, `package.json` and `index.ts` - `expressive dev` runs the platform `index.ts` imports from.

## Settings

`config` takes `id`, the app's identifier in the stores, and the server's `port`, `target` and `handle` (`expressive-dev`). `port` is the built server's.

There is no `nativescript.config.ts`: one in the project fails the start. For a NativeScript option with no setting here, pass it under `nativescript`, plain values only:

```ts
export default config({
  id: 'com.example.app',
  nativescript: { ios: { SPMPackages: [/* ... */] } }
});
```

- Restart `expressive dev` after changing either. NativeScript then makes `platforms/<device>` again, so the start takes longer.
- `index.ts` also runs in a process of its own to read these. Expect its top level to run more than once.
- A NativeScript plugin that installs hooks finds no config file and skips them - list its hooks under `nativescript.hooks`.

## Run and build

- Dev: `npx expressive dev` starts the app on an iOS simulator with the project's own NativeScript CLI, whose Vite server also serves `api/`. `--device android` picks an emulator, `--port` the port. `--no-inspect` and `--no-env` are refused.
- Stop it with Ctrl-C. NativeScript and its server end; the simulator stays open.
- Server: `npx expressive dev build` writes `dist/server`. It records the calls the app imports; any other server function answers 404.
- App: `API_URL=https://api.example.com npx expressive dev build --device ios` builds the server, then the app: a release build for the simulator, unsigned. `API_URL` is where calls go, fixed at build. Without it every call fails.
- NativeScript's own commands, as for signing, a device build or a store: `npx expressive dev ns -- build ios --release --for-device`. `npx ns` alone finds no config.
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

## Tags

| Tag | Does | Props |
|---|---|---|
| `view` | stacks children in a column | |
| `row` | lays children out in a row | |
| `scroll` | scrolls any number of children | `horizontal` |
| `layers` | puts children in one space, later ones in front | |
| `text` | shows text, wrapping | `lines` |
| `button` | the platform's button | `disabled` |
| `input` | edits text | `value`, `onChange`, `onSubmit`, `placeholder`, `type`, `multiline`, `disabled` |
| `image` | shows a picture | `src`, `fit` |
| `switch` | on or off | `value`, `onChange`, `disabled` |
| `spinner` | shows loading | |

Every tag takes `onTap`, `onLongPress`, `label` (for screen readers), `ref`, `style`, `key` and `_rule` props. Nothing else - there is no `onClick`, `className` or HTML tag.

- `onChange` and `onSubmit` receive the value, not an event. `onTap` and `onLongPress` receive nothing.
- `onChange` tells only what the user did, never a `value` your code set. A handler that leaves `value` as it was does not undo what was typed.
- Text outside a tag renders as `text`. `text` and `button` hold text alone - put styled parts side by side in a `row`.
- `multiline` is settled when the input is created, and has no `onSubmit`.
- `fit` is `contain` unless `cover`, `fill` or `none`.
- `ref` receives the NativeScript view once it is attached.
- `isElement`, `typeOf`, `propsOf` and `childrenOf` from `@expressive/app/jsx-runtime` read elements passed as children.

```tsx
class Note extends Component {
  note = '';
  saving = false;

  render() {
    return (
      <layers>
        <scroll _page>
          <text _title>Note</text>
          <input multiline value={this.note} onChange={(note) => (this.note = note)} />
        </scroll>
        {this.saving && <spinner />}
        <button _save onTap={this.save}>Save</button>
      </layers>
    );
  }
}

style(Note, {
  _page: { padding: 16, gap: 12 },
  _title: { fontSize: 28, fontWeight: 700 },
  _save: { alignSelf: 'end', justifySelf: 'end', margin: 20 }
});
```

## Layout

- Layout is flexbox: `gap`, `padding`, `margin`, `alignItems`, `justifyContent`, `flexGrow`, `flexWrap`. No `display`, `position`, CSS grid or `overflow`.
- In `layers` a child fills the space unless `alignSelf` places it vertically and `justifySelf` horizontally: `start`, `center`, `end`. The front child gets the taps, so a cover blocks what is behind it.
- In a `row` too narrow for its children, `text`, `input` and layouts give up space, down to their longest word. Anything else keeps its size. In a column only a `scroll` gives up space. `flexShrink` overrides either.
- On a `scroll`, `padding`, `gap`, alignment and `flexWrap` apply to its content.
- A `scroll` draws every child. There is no list that draws only visible rows.

## Styles

`style(Component, map)`, `_rule` props and the `style` prop work as in expressive-jsx - see expressive-dom's Styles section for the grammar. A rule named for a tag (`_text`) styles each one the component renders.

- A number is a point, and so is `px`.
- `border` takes `'1px solid #ccc'`, all sides alike. `lineHeight` is points, not a ratio.
- Text styles (`color`, `fontSize`, `fontWeight`) reach the views inside. `multiline` inputs have a `fontSize` of their own, 17.
- A property or value native views don't have is dropped, with a dev warning. So is a `var()`.
- Rules with conditions - `:state`, `@media`, `$` conditions - are dropped; dev builds warn once per rule.
- NativeScript-only properties (`placeholderColor`) go through the `style` prop.

## NativeScript's views

For what no tag covers, `@expressive/app/nativescript` exports NativeScript's views as components under their own names, typed with their own props. Use a tag where there is one - these tie a screen to NativeScript.

```tsx
import { native, Slider } from '@expressive/app/nativescript';
import { MapView } from 'some-map-plugin';

const Map = native(MapView);

<Slider minValue={0} maxValue={10} value={this.size} onValueChange={(event) => (this.size = event.value)} />
```

- Layouts: `AbsoluteLayout`, `DockLayout`, `FlexboxLayout`, `GridLayout`, `StackLayout`, `WrapLayout`, `ContentView`, `ScrollView`.
- Views: `ActivityIndicator`, `Button`, `DatePicker`, `HtmlView`, `Image`, `Label`, `ListPicker`, `Placeholder`, `Progress`, `SearchBar`, `SegmentedBar`, `Slider`, `Switch`, `TextField`, `TextView`, `TimePicker`, `WebView`.
- `native(Class)` makes one from a plugin's view or your own.
- Props set properties of the same name; `null` or `undefined` resets one. `on` and an event's name listens, receiving NativeScript's event.
- They mix with tags as parent or child. `row`, `col` and the like go on these, not on tags.
- Tag rules in `style()` don't match them. A `_rule` prop on one works.

## Hot reload

Edits to `render()`, methods and `style()` rules patch in place - Model state survives. An edited `new()` on a route builds that route again. A Model class that cannot be patched - a new field, `#private` members - restarts the app, logging why. Changed exports that are neither Model classes nor components re-run their importers.

## Portals

`<Portal into={view}>` renders children into a layout or `ContentView` - a view, not a selector. Content goes after what a layout already holds.

## Not supported

- NativeScript's `ListView` and other template-driven views.
- Server rendering and hydration.
