# Expressive MVC - React

`@expressive/react` is the React host: a `Component` renders as a React component, `<Component for>` provides a Model to the tree, and function components read it with `Model.get()`.

- Core Model API (properties, reactivity, lifecycle, events): `expressive-mvc/state/`.
- Instructions and reactive helpers (`get`, `set`, `ref`, `map`, `has`, `def`): `expressive-mvc/field/`.
- Examples and patterns: `patterns.md`.

## Exports

`@expressive/react` exports `style`, `Style` and `Css` for [Styles](#styles) - import it once, for its side effect, and take `Model`, `Component` and the instructions from `@expressive/mvc`. Never import `@expressive/jsx` directly. Subpaths: `@expressive/react/jsx-runtime` (styled JSX), `@expressive/react/adapter` (`Runtime`, for writing a host) and `@expressive/react/vite` (the hot-reload plugin). The root `createElement` is for compilers - they emit it for `<X {...props} key={k} />` under styled JSX.

## Quick Start

```tsx
import { Component } from '@expressive/mvc';
import '@expressive/react'; // once, in the entry module

class Counter extends Component {
  count = 0;
  increment() {
    this.count++;
  }

  render() {
    return <button onClick={this.increment}>{this.count}</button>;
  }
}

<Counter count={5} />;
```

---

## Effects run once committed

An effect declared during construction - in the constructor or `new()` - holds its first run until the owning component commits, client only. Timers, listeners, anything touching `window` go there; the cleanup it returns runs on destroy.

```tsx
class Viewport extends Model {
  width = 0;

  protected new() {
    this.get(() => {
      const measure = () => (this.width = window.innerWidth);

      measure();
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    });
  }
}
```

Commit is an **ownership** signal - it reaches an instance where a component creates and destroys it, never one a path merely reaches:

| Reaching an instance          | Owns it | Effects wait for      |
| ----------------------------- | ------- | --------------------- |
| `<Component />`               | yes     | its commit            |
| `<Component for={Model}>`     | yes     | the provider's commit |
| `<Component for={instance}>`  | no      | nothing               |
| `Model.get()`                 | no      | nothing               |
| `{instance}`                  | no      | nothing               |
| `Model.new()`                 | no host | its own settle        |

`<Component for={Model}>` releases the instance it constructed with its own commit:

- Like any parent, it commits *after* its descendants (React commits bottom-up) - a descendant reacts to a provided instance by subscription, not by reading it imperatively in its own effect.
- Replacing `for` with another class destroys the previous instance and releases the new one at once - the provider is already placed, or, swapped before its first commit, treated as such.

The excluded paths are *many-to-one*: any number of components can `.get()` one instance or place it as `{instance}`, each for less time than the instance lives. To react to an instance a component does not own, subscribe with `Model.get()` or an event.

Nothing commits during server render, so these effects never run there. Children owned as fields follow their root (`expressive-mvc/state/lifecycle.md#the-new-hook`).

The effect is tracked: a read of `$` subscribes, and each change re-runs it after its cleanup - a socket opened on `$.url` reopens per change. A one-shot resource reads `this`, which is untracked, and runs once.

| Seam              | Phase        | Runs                                    | On the server |
| ----------------- | ------------ | --------------------------------------- | ------------- |
| `new()` body      | construction | once, synchronously                     | yes           |
| effect in `new()` | commit       | once the host commits, then per change  | no            |

Setup accompanying the instance itself is the `new()` body; anything touching `window`, timers or subscriptions is an effect declared there.

React can discard a render before committing it - a suspended first mount, a dropped transition. Instances an owning path created there are already activated, so `new()` ran; the adapter destroys them once React releases the attempt, at garbage collection rather than promptly. A subscription `get()` or a subcomponent made there is dropped then too. Effects run only for the attempt that commits.

## Server render (SSR / RSC)

Expressive components render on the server - `renderToString`, and the SSR pass of an RSC app (they are client components) - without touching the DOM. Nothing commits, so for a host-owned Component and the children it owns, effects declared in `new()` never run, `on({ ready })` never fires and `await state.get(() => {})` stays pending; the `new()` body does. Request-safety rules:

- **Request state goes in a `<Component for>`.** Each render builds its own context, so provided instances are isolated per request.
- **An instance held in `Context.root` is process-wide, *shared across requests* on the server** - fit for config, flags or a warmed cache. Keep per-request data out; provide it with `<Component for>`.
- **Resources belong in an effect or the request handler, never the `new()` body.** The body runs on the server, but nothing unmounts there - a socket or handle opened there outlives the response. An effect is client-only; server-side resources are the framework's request scope to open and close.
- **End a request by popping its root's context.** It destroys every instance the host built beneath the root: teardowns run, children first, and a pending readiness await rejects `is destroyed.`. Teardowns need this call - without it instances are freed with the request, and a teardown may never run. Pop an aborted request too: one a `new()` timer or a tracked `Context.root` instance leads to can stay in memory otherwise. A root that is not a Component wraps in a bare `<Component is={…}>`:

```tsx
let app!: App;
const html = renderToString(<App is={(a) => void (app = a)} />);
Context.get(app)!.pop();
```

To render a specific request's data (a path, a session), provide it per request: `<Component for={Session} …>`. Each render's `Router` is its own, so paths never bleed between requests; provide `<Component for={Router} path={…}>` to render a request's path.

## React Native

Works with no configuration - beside `react` and `react/jsx-runtime`, the root imports only `@expressive/jsx` (its JSX runtime and, for styles, its root), and Metro resolves it as published. Styled JSX is web-only. Three boundaries:

- **Jest.** The build is ESM-only and `jest-expo` skips `node_modules`, so the import fails to parse until `@expressive` is added to `transformIgnorePatterns`:

  ```js
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|@expressive|react-native|@react-native|expo|@expo))'
  ]
  ```

- **`BrowserRouter` is the browser binding** - it reads `window.location`, undefined in React Native. Use `Router`, whose path and history are in memory.
- **`Link` and `NavLinks` render DOM elements** (`<a>`, `<ul>`) with no native host yet. Drive navigation from `Router` directly and render your own `Pressable`.

## Preact

`@expressive/react/compat` is the host for a Preact app - import it once from the entry module in place of `@expressive/react`. It imports only `preact`, so aliasing `react` to `preact/compat` is needed only for other React libraries. Keep `jsxImportSource: "preact"` - JSX types and the `ref` prop arrive with the import.

```ts
import '@expressive/react/compat';
```

One adapter per build - importing the root `@expressive/react` as well throws. Gaps against React:

- Return an instance or collection inside an element (`<>{items}</>`), not bare.
- A ref object passed as `ref` stays empty - pass `is` or a callback ref.
- No transitions - updates from `pending()` work render as ordinary updates.
- No pre-commit revision validation - preact does not yield mid-render.
- `fallback` on `<Component for>` does not take over from an outer `Suspense`.
- `@expressive/react/vite` is unverified under Preact - pair it with prefresh.

## Hot reload (Vite)

```ts
// vite.config.ts
import react from '@vitejs/plugin-react';
import expressive from '@expressive/react/vite';

export default defineConfig({ plugins: [react(), expressive()] });
```

Editing a `Model` or `Component` class patches it in place - instances keep their values and re-render with the new methods, getters, `render` and subcomponents. React Refresh keeps function components. A field, constructor or `new()` change reloads the page, as does any edit to a module declaring a class with `#` private members (`expressive-mvc/state/lifecycle.md#hot-patching`). Dev server only.

A class must be top-level `class X` or `let X = class` - a `const` binding cannot be patched. `export default X;` exports a snapshot, so prefer `export default class X` or `export { X as default }`. An unnamed `export default class` is patched too. In a module declaring a class, any other changed export that React Refresh doesn't keep - an unnamed function, a value, a default given another name - re-runs the module's importers, up to a page reload.

## Styles

`style(Type, map)` styles a Component or function component through `_rule` attributes, as in `@expressive/dom`. Needs React 19 and the styled JSX runtime - without it nothing is styled and React renders as usual:

```json
{ "compilerOptions": { "jsx": "react-jsx", "jsxImportSource": "@expressive/react" } }
```

```tsx
import { Css } from '@expressive/react';

const style = Css.use();

function Button(props: { children: ReactNode }) {
  return <button _primary>{props.children}</button>;
}

style(Button, { padding: 8, _primary: { color: 'white' } });

const Toolbar = () => <nav><Button _wide>Save</Button></nav>;

style(Toolbar, { _wide: { width: '100%' } }); // a caller's rule beats the callee's
```

- Bare keys style the component's roots; `_name` applies while the attribute is truthy; nested `_name` opens a descendant scope; JSX resolves in the scope that wrote it, so `children` keep their author's rules - a function passed as `children` included, whichever component calls it. `Css` packs, `$` variables and conditions work as in dom. Under `Css` a px length is a number (`padding: [0, 8]`, `lineHeight: 20`); plain `style` needs `'8px'`.
- **SSR** - `renderToString`/`renderToReadableStream` emit React 19 `<style precedence>` groups; hydrate with plain `hydrateRoot`. Class names match on both sides.
- **Vite** - add `@expressive/react/vite` beside `@vitejs/plugin-react` (5+): it keeps one engine copy and registers styled components with React Refresh.
- **Libraries built on `@expressive/jsx`** are styled as your own components are, whatever `jsxImportSource` the app uses. Without styled JSX, the app's own elements - children passed into a library included - render as written, and a component is tracked once it has a `style()` map, a caller's rules, or writes library JSX - a styled function component only where library JSX places it. A component library JSX places receives a copy of its props when they hold `style`. A PascalCase field holding a function styles itself with `style(fn, …)`, as in dom - only a method is a subcomponent of its class.
- **Library components** (built with React's own runtime) receive plain props - rules become `className` plus a `style` object; a function `className`/`style` is composed. A library that does not forward `className` drops them. Nothing inside it is styled.
- Function, `memo`, `forwardRef` and `lazy` types render through host wrappers, so `element.type === Button` fails - compare a marker. Plain React class components are not styled; JSX passed through them is.
- A function component rendered by type from outside styled JSX - a router's `Component`, a framework's default export, an HOC - is unstyled. Hand over a wrapper: `export default (props: Props) => <Page {...props} />`.
- Function children of context consumers and library components resolve in the scope that wrote them - server-rendered, a library's function children get their rules on hydration; other render props resolve against the component calling them. `memo` re-renders while a caller rule targets it.
- Server output needs `window` undefined - prerendering inside jsdom or happy-dom emits no `<style>` tags.

## Portals

`<Portal into>` from a library built on `@expressive/jsx` renders as a React portal - into an element, a fragment, or a selector matching one element in the document when it renders. Server output drops its content, so a portal open during hydration forces a client re-render - open it after mount. App code keeps `createPortal`.

---

## Model.get() - Context Hook

Fetches an instance from context (provided by a `Component` or `<Component for>`) and independently subscribes to accessed properties. Available on every Model.

```tsx
function Profile() {
  const app = AppState.get();
  return <p>{app.user}</p>;
}
```

### React Compiler

The compiler caches `Cart.get()` in a function component, which then keeps the first value - no error. Call it in a hook of your own marked `'use no memo'`, or read it in a Component class:

```tsx
function useCart() {
  'use no memo'; // else the compiler may cache get() here too
  return Cart.get();
}

function Total() {
  const { total } = useCart();
  return <b>{total}</b>;
}
```

Destructure what you render - the compiler also caches a method call on the instance (`cart.label()`). The directive also works at the top of a component, opting out all of it.

### Optional lookup

```tsx
const app = AppState.get(false); // undefined if not in context
```

### Presence boundaries

Hold a value that may be unset as a Model field - the instance joins its owner's context. Destructure it and render conditionally; the child reads it with `.get()`:

```tsx
const { draft } = Settings.get();
if (draft) return <Editor />;
return <Spinner />;
```

The parent owns whether the child renders; the child's `Draft.get()` finds the instance wherever it renders - no fallback values threaded through its body, no Model values passed as props. A gated value with one view of its own is a `Component`, placed as `{draft}`:

```tsx
function SettingsContent() {
  const { draft } = SettingsState.get();

  return (
    <div className="settings-layout">
      <LocationList />
      {draft && <SettingsEditor />}
    </div>
  );
}

function SettingsEditor() {
  const {
    bankAccount,
    categoryAccounts,
  } = Draft.get();

  const {
    saveSettings,
    saving,
  } = SettingsState.get();
  ...
}
```

### Derived values and effects

Derive from the snapshot in render, or declare a getter on the Model (`expressive-mvc/state/computed.md`); side effects belong in an instance effect (`state.get(effect)`), declared in `new()`.

```tsx
function Greeting() {
  const { user: { name } } = AppState.get();
  return <p>Hello, {name.toUpperCase()}</p>;
}
```

### Custom lookup

A class overriding static `get` keeps context and render tracking - `User.get(id)` subscribes like `User.get()`. See `expressive-mvc/state/get.md#static-get`.

Bare `Context.get()` returns the render's context in a render, else root - safe anywhere. `state.get(Type)` runs no hooks and does not subscribe the component.

### Reactive context

If the upstream instance is replaced in context (e.g. `<Component for>` given a new item), the hook resubscribes to the new instance and refreshes. An instance arriving after mount refreshes it too - `get(false)` included. Once the instance leaves, `get(false)` returns `undefined` and a required `get()` throws - unmount consumers before destroying their provider.

---

## Dependency Snapshots

Open every subscribing component by destructuring the exact reactive values it renders - nested levels included, optional objects defaulted in place:

```tsx
function ReviewNotices() {
  const {
    blocking,
    hasBlocking,
    result: {
      wssDownload: {
        selectedLocationId,
        usedLogin,
      } = {},
    },
  } = ReviewStep.get();
  ...
}
```

An architectural norm, not formatting:

1. The complete dependency surface is visible at the top.
2. Trapped getters are traversed once, not re-walked (`review.result.wssDownload.usedLogin`) in every expression.
3. Reads create subscriptions. A deep read inside a conditional branch subscribes only on renders where that branch runs (a **conditional subscription**), and reads inside event handlers never subscribe. Hoisting reads into the snapshot makes the dependency surface deterministic.

The same applies to `this` inside `Component.render()` and subcomponents - rendering shares the hooks' subscription plumbing.

## Transparent Writes & `is`

Subscription proxies pass assignments through to the real instance. Three shapes cover every case:

```tsx
const form = LoginForm.get();                    // whole object is the only need
onChange={(e) => (form.username = e.target.value)}

const { transfer, confirmed } = ReviewStep.get(); // nested object from a snapshot -
onClick={() => (transfer.step = 'generate')}      // writes are transparent

const { is: review, confirmed } = ReviewStep.get(); // root object + sibling values:
                                                     // only here does `is` earn its place
```

Do not alias `is` merely because something will be written - writes never need the raw instance. Unwrapping nested objects through `is` is noise.

---

## Component Class

`Component` extends `Model`. React mounts it as a class component, but `render()` runs in a function component of its own, so hooks work at its top. The class contract - props, `render()`, subcomponents, `fallback`, `catch`, `pending()` - is `expressive-mvc/component.md`. Under React:

- `ref` receives the instance after mount and clears to `null` on unmount: `<ChatRoom ref={chatRef} />`. Use it for post-mount imperative access; `is` for construction time.
- The instance also carries React's `state` and `context`. `setState` and `forceUpdate` are declared only to satisfy JSX - they do not exist, and a call is a type error.
- `fallback` is a React `Suspense` boundary; `catch()` an error boundary. `pending()` work runs through `startTransition`.
- Strict Mode: one instance despite double-mount.

---

## Providing state

`<Component for={AppState}>` provides one instance to its children, with no boundary unless `fallback` or `catch` is passed - contract in `expressive-mvc/state/context.md#providing-with-component`; commit timing in [Effects run once committed](#effects-run-once-committed). For a render-prop read, write an FC calling `AppState.get()`.

`Provider` was removed - replace `<Provider for={X}>` with `<Component for={X}>`.

---

## Internals: Runtime

Each adapter injects framework hooks into a shared `Runtime` object, so the same core logic works across React and Preact (`/compat`):

```ts
Object.assign(Runtime, {
  createElement,
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useSyncExternalStore, // optional: pre-commit revision validation
  startTransition,      // optional: for pending() work
  Suspense,
  idle,                 // true when certainly not rendering, undefined when it cannot tell
  // plus adapter-specific: dedupe, ErrorBoundary, ignore
});
```

`idle()` lets `Context.get()` skip its hook probe outside a render - React reads its dispatcher (`null`, or the between-render stub whose hooks all throw); Preact returns `undefined` and probes, which never logs. An unrecognised React returns `undefined` too.
