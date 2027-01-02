# @expressive/dom

## 0.15.3

### Patch Changes

- [#1221](https://github.com/gabeklein/expressive/pull/1221) [`9d93c49`](https://github.com/gabeklein/expressive/commit/9d93c4984af3d69f6d50c28cd4fc5a46c6dfe80c) A mounted Component takes less memory - about 7% less on dom for a table row of four cells. Collections an instance or element may never use are made when first needed, and an element without inline styles no longer has its `style` read.
- Updated dependencies [[`32d7cb8`](https://github.com/gabeklein/expressive/commit/32d7cb8b9800c9c4b9b04efac87560ef530ee1ca), [`74ca4b6`](https://github.com/gabeklein/expressive/commit/74ca4b6e266308baee089008223330d775058a3d), [`8a5d812`](https://github.com/gabeklein/expressive/commit/8a5d812892dad7eae1aba133ece144d7c3698d2d), [`9d93c49`](https://github.com/gabeklein/expressive/commit/9d93c4984af3d69f6d50c28cd4fc5a46c6dfe80c)]:
  - @expressive/mvc@0.102.2

## 0.15.2

### Patch Changes

- [#1207](https://github.com/gabeklein/expressive/pull/1207) [`915d195`](https://github.com/gabeklein/expressive/commit/915d195f4c27a78ce3cb20a3c6c86a05384a8046) A controlled field keeps what was typed while the render its handler caused is still to come, as with an input bound to the route's query. It went back to the old value in between, which dropped fast keystrokes, moved the caret to the end and broke input methods.

## 0.15.1

### Patch Changes

- [#1089](https://github.com/gabeklein/expressive/pull/1089) [`21ad5c6`](https://github.com/gabeklein/expressive/commit/21ad5c66f977867273e02293ee48ad5fb9051218) `!important` works in `style()` maps and an element's `style` in the browser. The whole declaration was dropped there, while server output kept it.

- [#1136](https://github.com/gabeklein/expressive/pull/1136) [`874d597`](https://github.com/gabeklein/expressive/commit/874d597ee4c079b74fd9331d42dd81b07c344bc3) An update made through `pending`, as a navigation is, waits for content suspended inside a wrapper it renders. `Router.navigating` turned off, and the address changed, while the old page was still on screen.

- [#1090](https://github.com/gabeklein/expressive/pull/1090) [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e) `class Pack extends Style` typechecks. The published types gave `Style` as a type alone.

- [#1142](https://github.com/gabeklein/expressive/pull/1142) [`2b9df30`](https://github.com/gabeklein/expressive/commit/2b9df3032e3072bdea952697589d5919079ab9d4) A `style()` rule the browser can't parse is skipped, as in a stylesheet, where it threw out of render. That covers another browser's vendor selectors, such as `'::-moz-range-thumb'` in Chrome. One without a vendor prefix, likely a typo, warns in the console.

- [#1049](https://github.com/gabeklein/expressive/pull/1049) [`e1c36c8`](https://github.com/gabeklein/expressive/commit/e1c36c852552dba5e43c654ce59ec823b44e1140) A rule under a state at the top of a map applies to the component's root itself, not only to elements inside it. `':hover': { _row: … }` styles a root written `<div _row>`, and a pack's `$dark: { _button: … }` styles a component whose root is the button.

  A tag rule meant only for inner elements now reaches a root of that tag: `':hover': { _div: … }` also styles a root `<div>`. Name the inner elements with a rule of their own to leave the root out.

- [#1088](https://github.com/gabeklein/expressive/pull/1088) [`58e40fc`](https://github.com/gabeklein/expressive/commit/58e40fcf5f1433fa83b976ab44b51bbf76d283f2) `style()` says so when the page's Content-Security-Policy blocks its stylesheet, rather than failing with `Cannot read properties of null (reading 'insertRule')`.
- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`e6fbf95`](https://github.com/gabeklein/expressive/commit/e6fbf95366b88280e6a0fb8e3ec5805f54c3ee5e), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`874d597`](https://github.com/gabeklein/expressive/commit/874d597ee4c079b74fd9331d42dd81b07c344bc3), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e), [`2b9df30`](https://github.com/gabeklein/expressive/commit/2b9df3032e3072bdea952697589d5919079ab9d4), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`e1c36c8`](https://github.com/gabeklein/expressive/commit/e1c36c852552dba5e43c654ce59ec823b44e1140), [`58e40fc`](https://github.com/gabeklein/expressive/commit/58e40fcf5f1433fa83b976ab44b51bbf76d283f2), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0
  - @expressive/jsx@0.3.1

## 0.15.0

### Minor Changes

- [#1041](https://github.com/gabeklein/expressive/pull/1041) [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22) `lineHeight` in a `Css` map takes px as a number: above 4 is px, so `lineHeight: 20` is `20px`. Up to 4 stays a ratio, as `1.5`. An inline `style` is unchanged.

  Breaking: a number above 4 was a ratio. Write it as a string, `'6'`, to keep one.

- [#1011](https://github.com/gabeklein/expressive/pull/1011) [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1) The root route's `Frame` can return the whole document - `<html>`, `<head>` and `<body>` around `{children}` - in place of an `index.html`.

  - Every page opens in it, prerendered or not. In the browser its attributes and head tags stay live, as `<html lang={this.locale}>`.
  - `<script src="./theme.ts">` in its head is bundled on its own and runs before the first paint, or after parsing with `type="module"`.
  - `@expressive/dom`: `<html>`, `<head>` and `<body>` rendered below a container now stand for the document's own, where they made stray elements. `renderToString` takes `shell`, returning what they say.
  - `@expressive/dev`: `Platform.page` is handed `document`, and `Built` has one, rendering what surrounds every page through the platform's `/render`.

- [#1008](https://github.com/gabeklein/expressive/pull/1008) [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2) The innermost `<title>`, `<meta>` or canonical link wins. A page's tag replaces its layout's and `index.html`'s for the same `name` or `property`, whichever mounted first, and the one replaced leaves the document until the page unmounts. Prerendered pages and `renderToString` follow the same rule. A host's `portaled` is now also called when a portal updates, hides, shows and unmounts.

### Patch Changes

- [#1027](https://github.com/gabeklein/expressive/pull/1027) [`7f59cc6`](https://github.com/gabeklein/expressive/commit/7f59cc6a262b57676a7e887cf6ed774048d016a7) An async function used as a component says so when it fails, and names itself, in place of `Loader resolved no component.`

- [#994](https://github.com/gabeklein/expressive/pull/994) [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168) Elements passed to another host's render, such as `renderToString` inside a page, keep the `style()` rules of the component that wrote them.

- [#1017](https://github.com/gabeklein/expressive/pull/1017) [`ec2e561`](https://github.com/gabeklein/expressive/commit/ec2e561b4e266935ccefa10febd640b6a003e659) A style macro used at the top of a `style()` map applies the rules it returns, where they were silently dropped. Later keys, layers and subclasses override them, and a `_Title` among them throws like any misplaced subcomponent key.

- [#1005](https://github.com/gabeklein/expressive/pull/1005) [`5af03f0`](https://github.com/gabeklein/expressive/commit/5af03f06dc8a32c8d71c37ff22b0983ba3c9a835) `expressive dev` under pnpm no longer prints "Failed to resolve dependency" for the `/dom` and `/jsx` runtimes. Its help no longer assumes the project has pages.

- [#997](https://github.com/gabeklein/expressive/pull/997) [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068) Hot reload updates function components in place in an app whose JSX runtime re-exports dom's, such as one on `@expressive/web` - every edit reloaded the page. An unnamed `export default` component or class updates in place too, and an export that changes kind or name updates its importers - beside another component, both left the page stale.

  Under `@expressive/react/vite`, an unnamed `export default class` is patched in place, keeping its state. In a module declaring a class, an unnamed default helper or value, a class that isn't a `Model`, or a default given a name updates its importers instead of going stale.

- [#1006](https://github.com/gabeklein/expressive/pull/1006) [`7daf58e`](https://github.com/gabeklein/expressive/commit/7daf58ee8c9730721fe5db1c4cc7cc5a8ff9dba8) Hot reload works in a module that declares its own `URL`, `location` or other name matching a browser global. `const URL = "..."` beside a class or component threw as the module loaded in dev.

- [#927](https://github.com/gabeklein/expressive/pull/927) [`301796f`](https://github.com/gabeklein/expressive/commit/301796f2251270ddacd4b893ca6d053ededf3acd) `renderToString()`'s `css` prefixes each rule with a `/*depth,ordinal*/` comment, and its hashed class names change value - they no longer depend on how a host serializes declarations. `hydrate()` adopts that sheet instead of restyling the page: no class rewrites, no second copy of its rules, and later rules still insert in cascade order.

- [#1044](https://github.com/gabeklein/expressive/pull/1044) [`1f9b92f`](https://github.com/gabeklein/expressive/commit/1f9b92f02e8b30950f1de7af4038aaab7824c890) A rule under two nested states of one element, as `':hover': { ':focus': { _title } }`, applies when the element is in both. Before, it matched only across a component nested inside itself.

- [#1026](https://github.com/gabeklein/expressive/pull/1026) [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84) A `Portal`, `<title>`, `<meta>` or `<link>` which first appears while a `fallback` covers it stays off the page until the content shows, then takes its place among the others. A tag was missing from the head until the next render, and a portal showed early. Portals of nested boundaries, and of a fallback, now follow the boundary around them.

- [#1035](https://github.com/gabeklein/expressive/pull/1035) [`84a2c51`](https://github.com/gabeklein/expressive/commit/84a2c51daf8b88375dfbcd7e7de528830d0efac2) A `Portal` on a page a navigation is still loading no longer shows over the current one. It appears with its page, in order.
- Updated dependencies [[`7f59cc6`](https://github.com/gabeklein/expressive/commit/7f59cc6a262b57676a7e887cf6ed774048d016a7), [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168), [`ec2e561`](https://github.com/gabeklein/expressive/commit/ec2e561b4e266935ccefa10febd640b6a003e659), [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22), [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1), [`301796f`](https://github.com/gabeklein/expressive/commit/301796f2251270ddacd4b893ca6d053ededf3acd), [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2), [`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f9b92f`](https://github.com/gabeklein/expressive/commit/1f9b92f02e8b30950f1de7af4038aaab7824c890), [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84), [`84a2c51`](https://github.com/gabeklein/expressive/commit/84a2c51daf8b88375dfbcd7e7de528830d0efac2), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/jsx@0.3.0
  - @expressive/mvc@0.101.0

## 0.14.3

### Patch Changes

- [#957](https://github.com/gabeklein/expressive/pull/957) [`57e6933`](https://github.com/gabeklein/expressive/commit/57e69339753c96c171f41e13242573e5720e8778) Fix the `/vite` plugins cross-linking a module loaded twice on one dev server, as `@expressive/dev` loads a module that a page and server code both import: the second copy was handed the first copy's classes. Classes, and dom's function components, now bind only where the module can be hot-updated.

  A server module runner with hot updates off (`hmr: false`) therefore loads plain classes - no patching and no `hot.replaced` events.

- [#980](https://github.com/gabeklein/expressive/pull/980) [`746e2ab`](https://github.com/gabeklein/expressive/commit/746e2abfb38ebc525175e35348a56f7e92611626) Fix the `/vite` plugins showing an older save after several in quick succession. A module saved again as it loads can run after the newer version of itself, and patched its classes back to the older ones until the next edit. Classes, and dom's function components, now stay on the newest.
- Updated dependencies [[`d89ec25`](https://github.com/gabeklein/expressive/commit/d89ec252a2ceaad6428603b2169a0136ecac0924), [`6152012`](https://github.com/gabeklein/expressive/commit/61520124f62f6206a6e615d887b15ad9f800fe6d)]:
  - @expressive/jsx@0.2.4

## 0.14.2

### Patch Changes

- [#918](https://github.com/gabeklein/expressive/pull/918) [`aff3af2`](https://github.com/gabeklein/expressive/commit/aff3af22007558c73e99519f0eb315bfaf695ece) `@expressive/dom/jsx-runtime` re-exports `childrenOf`, `isElement`, `propsOf` and `typeOf`, so a dom app can read its elements without depending on `@expressive/jsx` directly. They moved there from `@expressive/mvc/jsx-runtime` in mvc 0.98.
- Updated dependencies [[`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d)]:
  - @expressive/mvc@0.100.0
  - @expressive/jsx@0.2.1

## 0.14.1

### Patch Changes

- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ba113f9`](https://github.com/gabeklein/expressive/commit/ba113f951931008f238def9b2e453da09858e5b1), [`bf26bec`](https://github.com/gabeklein/expressive/commit/bf26bec88c7461567296551a498bb15247a4545d), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c)]:
  - @expressive/mvc@0.99.0
  - @expressive/jsx@0.2.0

## 0.14.0

### Minor Changes

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) `@expressive/dom` renders the JSX runtime's default element and no longer registers a JSX host - the package has no import side effects. Unmatched `_name` warnings now come only from elements made by the dev runtime - not `createElement` or a production build - rather than turning on for the whole process. An element from another copy of `@expressive/dom` now renders instead of throwing; one from another JSX host (such as `@expressive/react` imported in the same build) throws naming it.

### Patch Changes

- [#837](https://github.com/gabeklein/expressive/pull/837) [`65b13a0`](https://github.com/gabeklein/expressive/commit/65b13a0a7319b9dd1e67b53e255a07f0fbc7820e) A `catch` boundary with `fallback={false}` passes suspension to the nearest ancestor with a fallback, as documented and as React does, instead of hiding its content.

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) `render` and `hydrate` create nodes in the container's own document rather than the global `document`, so rendering into an iframe or another document works. A `Portal` selector resolves against that document.

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) Importing `@expressive/dom` no longer registers anything on mvc - rendering installs what it needs. A capitalized method read before the dom module loaded now re-renders with its owner, rather than rendering untracked.

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) `renderToString` renders through the same reconciler as `render()`, so server and client resolve components, context, `catch` and suspense one way. A server render does not wait on a void required `set` factory, as readiness never gates render. Head elements keep document order when an earlier one suspends.

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) New package `@expressive/jsx`, the base JSX host: the renderer, the style engine (`style`, `Style`, `Css`), and the JSX runtime. `@expressive/dom` now builds on it as the DOM host, with the same API. A second copy of `@expressive/jsx` in one app is reported with a console error on its first render, `style()` or dom's `renderToString`.

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) The JSX runtime moves from `@expressive/mvc/jsx-runtime` to `@expressive/jsx/jsx-runtime`. This covers:
  - `jsx`, `jsxs` and `jsxDEV`;
  - `Fragment`;
  - `host()` and `onElement`;
  - `childrenOf`, `isElement`, `typeOf` and `propsOf`;
  - the `JSX`, `Element` and `HostRuntime` types.

  `@expressive/mvc/jsx-runtime` becomes `@expressive/mvc/host`, keeping only the `Host` manifest and the host seams `resolver`, `methodOf` and `elements` - a custom host renames `declare module '@expressive/mvc/jsx-runtime'` and its imports of `resolver`, `methodOf` and `elements` to `@expressive/mvc/host`. `@expressive/mvc/jsx-dev-runtime` is removed. Portable components set `"jsxImportSource": "@expressive/jsx"` in place of `@expressive/mvc`.

  Every copy of `@expressive/jsx` in a realm shares one host registry, so an app that resolves two copies still has one host - and so do separately bundled apps on one page or in one process; a React app beside a dom app is not supported, and dom reports the foreign elements. A host that registers with the same `jsx` replaces its members; another `jsx` throws.

  Without a registered host, the runtime creates its own element instead of throwing "No JSX host is registered", and the introspection functions read it. `jsxDEV` marks the element with the compiler's `source`, and `onElement(hook)` reports each element as it is created.

  DOM element typing - intrinsics, events, `style`, and Model props through `LibraryManagedAttributes` - now comes from `@expressive/dom/jsx-runtime`. Apps on `@expressive/dom`, `@expressive/dev` or `@expressive/react` change nothing.

- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`1b9ca5e`](https://github.com/gabeklein/expressive/commit/1b9ca5e831c2e22f9f848a4d4840957640bf92de), [`b11932a`](https://github.com/gabeklein/expressive/commit/b11932a1c29ecfdb41a74f7418547ceb8675a48b), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0
  - @expressive/jsx@0.1.0

## 0.13.4

### Patch Changes

- [#785](https://github.com/gabeklein/expressive/pull/785) [`5c8e600`](https://github.com/gabeklein/expressive/commit/5c8e600b096550afafda77240dc037fbd2ceb88f) Styles reach a tree rendered into a shadow root, and a portal into one, through an adopted stylesheet - instead of landing in the document head where they could not apply. Controlled inputs inside a shadow root restore their value.

- [#795](https://github.com/gabeklein/expressive/pull/795) [`01bb54e`](https://github.com/gabeklein/expressive/commit/01bb54e41d6eedcbd769d4a30dc0ed93f7c6a5a5) `renderToString` class names now end in a hash of their rule (`Card-1au4xe2`) rather than the plain label, so a server rule can no longer style a client element of the same name. Hydration moves elements to the client's names. Selectors written against server-rendered class names need updating.

- [#787](https://github.com/gabeklein/expressive/pull/787) [`c14891a`](https://github.com/gabeklein/expressive/commit/c14891a4eb16467f0f5b75ffe3e5622677b32863) Client and server agree on which properties take a bare number - one table generated from Chrome replaces the client's DOM probe and the server's shorter list. Server output for properties the old list missed, like `readingOrder`, and for dashed vendor keys, no longer gains `px`. A `Css` pack keeps numbers bare on custom properties, on the server too.

## 0.13.3

### Patch Changes

- [#769](https://github.com/gabeklein/expressive/pull/769) [`876715c`](https://github.com/gabeklein/expressive/commit/876715ca05858503120c901dc7836bef869906bd) A callback `ref` or `autofocus` on an element whose child suspends in a transition, as on a client navigation to a page that loads its data, now applies once the element is on the page; it was never applied. Content rendered while a boundary shows its fallback now gets its refs once revealed, not while still detached.

- [#772](https://github.com/gabeklein/expressive/pull/772) [`24116ac`](https://github.com/gabeklein/expressive/commit/24116acbe624b04c81a5ce1d30d0bf2fc015b1b2) A `ref` in portal content added while its boundary shows a fallback now attaches once revealed, with the element in the document. A ref replaced while hidden no longer receives the element, and is not sent `null` for an element it never got.

- [#770](https://github.com/gabeklein/expressive/pull/770) [`a0b361e`](https://github.com/gabeklein/expressive/commit/a0b361e82020797e1520b01c8826d3fb1a080f19) Re-rendering styled elements reuses resolved rules and class names instead of resolving them again - about a third faster on a styled-list benchmark.

- [#771](https://github.com/gabeklein/expressive/pull/771) [`e534144`](https://github.com/gabeklein/expressive/commit/e534144a1eef8a01a6cc403ce77f37dbcfc5ef80) A `var()` shorthand followed by one of its longhands in the same rule - `font: \`700 ${$.size}/1 ${$.face}\``, then `fontSize` - no longer loses the shorthand's other parts.
- Updated dependencies [[`1116f78`](https://github.com/gabeklein/expressive/commit/1116f784670ca1e94628884904ab99f11315d261)]:
  - @expressive/mvc@0.97.1

## 0.13.2

### Patch Changes

- Updated dependencies [[`340759c`](https://github.com/gabeklein/expressive/commit/340759c8fa3a4b2b6b759e9082f8a731ee338ac2)]:
  - @expressive/mvc@0.97.0

## 0.13.1

### Patch Changes

- [#741](https://github.com/gabeklein/expressive/pull/741) [`bd0183f`](https://github.com/gabeklein/expressive/commit/bd0183fe98b5b0085bbdacb74976bc745d218096) `hydrate()` adopts a suspended subtree's server markup when it holds a hoisted `<title>`, `<meta>` or `<link>`, instead of rebuilding it and leaving a duplicate in the head.
- Updated dependencies [[`cf2e10b`](https://github.com/gabeklein/expressive/commit/cf2e10bb021364721007bf1102c76a53e8c67f25), [`0360067`](https://github.com/gabeklein/expressive/commit/0360067d50ff09d1cd72efdd5b3ee456151bfdd3), [`6711fd8`](https://github.com/gabeklein/expressive/commit/6711fd88de99b43fbb273fa0c78ebf6c6da7b414)]:
  - @expressive/mvc@0.96.0

## 0.13.0

### Minor Changes

- [#701](https://github.com/gabeklein/expressive/pull/701) [`e9dd129`](https://github.com/gabeklein/expressive/commit/e9dd12988a6d49cb72310905453519a21e05fb6b) `<title>`, `<meta>` and `<link>` render into `document.head` from anywhere, outside SVG, shadow roots, microdata and any rendered `<head>` - the latest title wins and unmounting restores the one before. `renderToString` returns them as `head`.

  JSX types now include microdata props (`itemProp`, `itemScope`, `itemType`, `itemID`, `itemRef`) and `charSet` and `property` on `<meta>`.

- [#702](https://github.com/gabeklein/expressive/pull/702) [`977ffe0`](https://github.com/gabeklein/expressive/commit/977ffe03bbeabe44aeb744c1f2c8b4a4d7b2447d) `hydrate(node, container)` mounts over `renderToString` markup, adopting its nodes instead of replacing them. Mismatches are mended in place, and a subtree that suspends keeps its server markup until it renders.

- [#695](https://github.com/gabeklein/expressive/pull/695) [`14bab99`](https://github.com/gabeklein/expressive/commit/14bab993d532b7b4aea28565311d13b1d14f1575) `renderToString` from `@expressive/dom/server` renders a node to markup and the style rules it emits, without a DOM. Suspense is awaited in place, effects never run, and owned instances are destroyed afterwards. Options: `signal` stops a render, `markers: false` drops the range comments hydration needs, and `inline: true` writes class rules into `style` attributes for email.

### Patch Changes

- Updated dependencies [[`b968a6d`](https://github.com/gabeklein/expressive/commit/b968a6d4eac9a3f2b4de09f77ca13941b9ac8294), [`829ff1c`](https://github.com/gabeklein/expressive/commit/829ff1ca06cab12636cd64c25f11805e67f09b4e)]:
  - @expressive/mvc@0.95.0

## 0.12.2

### Patch Changes

- [#732](https://github.com/gabeklein/expressive/pull/732) [`e71f3c9`](https://github.com/gabeklein/expressive/commit/e71f3c9b5d75c63f5efa44a15f3349ec9477afd7) A Component whose `render` is a styled function field (`render = Page`) now applies that function's `style()` map, layered over the class's, instead of rendering its elements unstyled.

- [#707](https://github.com/gabeklein/expressive/pull/707) [`a64f20c`](https://github.com/gabeklein/expressive/commit/a64f20c4a3a4b0b1e0c63ddd59fd2d7ba016b503) A value that can't render now names what it is and the component being rendered: `Cannot render an instance of Promise in Page.` instead of `Cannot render [object Object].` An unusable element type reads `Cannot use null as an element type.`, and now throws a `TypeError`. An element or portal made by a second copy of `@expressive/dom`, such as one loaded during a Vite dependency re-optimization, is named as such.

- [#707](https://github.com/gabeklein/expressive/pull/707) [`a64f20c`](https://github.com/gabeklein/expressive/commit/a64f20c4a3a4b0b1e0c63ddd59fd2d7ba016b503) When installed, the Vite plugin prebundles `@expressive/mvc` and `@expressive/mvc/hot`, which it injects, and dom's JSX runtimes, which plugin output such as svgr imports where Vite's scanner can't see it. A cold dev start no longer re-optimizes dependencies partway through the first render, which loaded a second copy of dom and threw `Cannot render [object Object].`

## 0.12.1

### Patch Changes

- [#687](https://github.com/gabeklein/expressive/pull/687) [`889d85a`](https://github.com/gabeklein/expressive/commit/889d85a0c6047ec8dd0dfec112d2ebd2a4eaad83) A child appearing before existing siblings mounts in its place instead of at the end, so the siblings no longer move and a focused one keeps focus - `{placed && <Arrow />}{children}` no longer blurs an input in `children`.

## 0.12.0

### Minor Changes

- [#682](https://github.com/gabeklein/expressive/pull/682) [`bd24d3a`](https://github.com/gabeklein/expressive/commit/bd24d3adc98733f2f474bd959f8bde44e76cf3a3) Subcomponent styles are scoped to the class that defines the method. A `_Title` body in `style(Card, …)` applies only to the `Title()` that `Card` itself defines: a subclass inheriting `Title` keeps `Card`'s body, and a subclass overriding it starts with only its own - a parent's piece styles no longer land on a replacement.

  **Breaking:** restyling an inherited piece through a subclass no longer applies, and `style(Fancy, { _Title: … })` now throws unless `Fancy` defines `Title()`. Override the method, or have the owner put a rule on the element (`<this.Title _title />`) and style `_title`. A PascalCase field holding a function is not a subcomponent - style it with `style(fn, …)` and read its owner with `Parent.get()`.

### Patch Changes

- [#685](https://github.com/gabeklein/expressive/pull/685) [`2e3f7c7`](https://github.com/gabeklein/expressive/commit/2e3f7c7c283b75ba2e64ffd2a58df9ab68cb4d58) An unkeyed child keeps its element, component instance and state when a conditional sibling before it appears or disappears. Children now match by their position in the written JSX, holes included, instead of by index among the rendered ones - `{open && <Confirm />}<Editor />` no longer remounts `Editor`.

- [#686](https://github.com/gabeklein/expressive/pull/686) [`782f0fc`](https://github.com/gabeklein/expressive/commit/782f0fc52c2b401b032d3dc3482f9e00c688f95a) The `@expressive/dom/vite` hot plugin registers function components only in modules importing `@expressive/dom`, its JSX runtime included. Components on another runtime, such as React email templates compiled for a server environment, no longer get dom's refresh import, which failed to resolve where `@expressive/dom` isn't installed.

- [#679](https://github.com/gabeklein/expressive/pull/679) [`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0) Agents read each package's skill straight from `node_modules/@expressive/<pkg>/skills/`, so linking skills in with `skills experimental_sync` is no longer needed. Point an agent at them with a line in `AGENTS.md`, or `npx skills add gabeklein/expressive` for a small skill that says where they are. Skills now name each other in plain text (`expressive-mvc/component.md#props`) instead of linking a side-by-side install, and `@expressive/dev` drops its `skills` field.
- Updated dependencies [[`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0)]:
  - @expressive/mvc@0.94.3

## 0.11.0

### Minor Changes

- [#667](https://github.com/gabeklein/expressive/pull/667) [`bc936ea`](https://github.com/gabeklein/expressive/commit/bc936eaa8126b9ec6918fb670ac36e6a626b2d1c) A `$name` field on a `Style` pack that is not a condition declares a CSS variable - its value is the default, emitted once at `:where(:root)` under a name from the key (`readonly $inkLight = '[#222](https://github.com/gabeklein/expressive/issues/222)'` → `--ink-light`), or a `--name` to use as is. A `$ink` key sets it: in `use()` rules a default, under named conditions too; in a component map an override for that subtree. A map given to `style()` or `use()` may be a function receiving plain `var()` references - `style(Card, $ => ({ color: $.ink }))`. A `$name` field must be a string.

### Patch Changes

- [#671](https://github.com/gabeklein/expressive/pull/671) [`5bda16e`](https://github.com/gabeklein/expressive/commit/5bda16e00c97200b7eca0d5073970fc0d8631f01) Fix a crash when a styled component's name is only `_`, `$` or other symbols, as minifiers often emit: its generated class name was empty and the rule failed to insert. Such classes now fall back to `c`.

- [#675](https://github.com/gabeklein/expressive/pull/675) [`1ec8ba8`](https://github.com/gabeklein/expressive/commit/1ec8ba8fe5e2d765718937e45a4e3c890343092a) JSDoc on `render`, `style`, `Style`, `Css` and its macros, `Portal`, `Fragment` and `createElement`.

- [#651](https://github.com/gabeklein/expressive/pull/651) [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e) Ship each package's agent skill in the package, at `skills/expressive-<pkg>/SKILL.md`, so the docs an agent reads match the installed version. `npx skills experimental_sync` links them into `.claude/skills/` and `.agents/skills/`; `expressive-mvc` holds the core, and each package's skill links its siblings as installed side by side. On expressive.dev the skills move to `/llm/expressive-<pkg>/`, with the old `/llm/` paths redirecting.

- [#672](https://github.com/gabeklein/expressive/pull/672) [`f0e6e70`](https://github.com/gabeklein/expressive/commit/f0e6e7033237aef547d4088e69df1ced13e6880b) Skill corrections: inspect's `caught` kinds and `site`, rpc's `Redirect` status, router's guard rejection and `Redirect` timing, dom's status, dev's hand-written Vite config needing `inspect()`, and steps linking the mvc skill.

- [#668](https://github.com/gabeklein/expressive/pull/668) [`f9eabf1`](https://github.com/gabeklein/expressive/commit/f9eabf14a39c91e069072dacbaff02657289685f) Fix the skill's frontmatter, which was invalid YAML, so skill installers skipped it.
- Updated dependencies [[`5fec34c`](https://github.com/gabeklein/expressive/commit/5fec34c05a268718f4dec2bdafd13de22264821c), [`11e3c48`](https://github.com/gabeklein/expressive/commit/11e3c48fbb1f27e80128a5209c5ad2ff099ddd64), [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e)]:
  - @expressive/mvc@0.94.2

## 0.10.1

### Patch Changes

- [#648](https://github.com/gabeklein/expressive-mvc/pull/648) [`ac9785c`](https://github.com/gabeklein/expressive-mvc/commit/ac9785cb36540a46c41c9a90ecf0b5adcb715edb) Importing `@expressive/dom` no longer fails to typecheck with circular-type errors in the style macros (`'css' implicitly has type 'any'`, `Type 'Registry' recursively references itself`) in projects that compile its source.

## 0.10.0

### Minor Changes

- [#621](https://github.com/gabeklein/expressive-mvc/pull/621) [`fbd4d44`](https://github.com/gabeklein/expressive-mvc/commit/fbd4d44f0f0f53090e3e1ba333b446a2c155b8ac) `Css` gains macros for properties where px is wrong: `transitionDuration`, `transitionDelay`, `animationDuration` and `animationDelay` take numbers as milliseconds, and `rotate` takes degrees. The `rem`, `em`, `px` and `media` exports are removed - write other units as strings, and conditions on a `$name` field (`$mobile = '@media (max-width: 900px)'`).

- [#629](https://github.com/gabeklein/expressive-mvc/pull/629) [`e38c545`](https://github.com/gabeklein/expressive-mvc/commit/e38c545abbaee0f4f42057c999f9c0e2f7800b3d) Warn in development when a `_name` attribute matches no rule, suggesting the nearest rule name. A `$name` condition written as a value now throws.

- [#623](https://github.com/gabeklein/expressive-mvc/pull/623) [`0d67321`](https://github.com/gabeklein/expressive-mvc/commit/0d673219351d46ba227255e82339bc8ad4943c99) `Css` gains `transition`, which takes an object keyed by property (`{ opacity: 200, transform: { duration: 300, easing: 'ease-out' } }`) with times in milliseconds, and `offsetRotate`, which takes degrees. Maps accept a number only for properties where one is valid CSS, so `color: 5`, `animation: ['spin', 1]` or `flex: [1, 1, 200]` is a type error; a map for a pack without `default`, plain `style()` included, accepts only unitless numbers and `0`.

- [#617](https://github.com/gabeklein/expressive-mvc/pull/617) [`da139b2`](https://github.com/gabeklein/expressive-mvc/commit/da139b26a8fce30ac9d7b32230d8393dc4946c41) A `Style` pack names conditions with `$name` fields (`$mobile = '@media (max-width: 900px)'`), used as `$mobile: { … }` keys in any map styled by that pack and overridable by a subclass. The fallback method for keys no macro handles is renamed from `'*'` to `default`.

- [#618](https://github.com/gabeklein/expressive-mvc/pull/618) [`ce992da`](https://github.com/gabeklein/expressive-mvc/commit/ce992da672180115caef810025e548fac3626db8) `App.use(...maps)` takes pack rules - element defaults, roles and condition blocks applied to elements written by every component that `style` styles, below each component's own declarations and rules. Each call with maps is its own scope; `use()` without maps stays shared per class. `style(X)` with no map joins the pack, and subcomponents without a map receive its rules. The conflict error now reads `is already styled by another pack`.

### Patch Changes

- [#633](https://github.com/gabeklein/expressive-mvc/pull/633) [`283bafe`](https://github.com/gabeklein/expressive-mvc/commit/283bafe8ca164c5555f34b1896aae252bbd336aa) A `catch` that sets a new `fallback` while its boundary is already hidden by a suspension now shows that fallback, instead of the one drawn when the boundary hid.
- Updated dependencies [[`72f0d74`](https://github.com/gabeklein/expressive-mvc/commit/72f0d742007dfd23b9103b314a9367319de50f7b)]:
  - @expressive/mvc@0.94.1

## 0.9.0

### Minor Changes

- [#614](https://github.com/gabeklein/expressive-mvc/pull/614) [`38b995b`](https://github.com/gabeklein/expressive-mvc/commit/38b995b0df5c4b959490fc03540ef7e6acb81665) Descendant scopes apply only to elements the caller's own JSX writes. A nested rule under a `_rule` on a child component element, such as `_card: { _label: {...} }`, no longer styles `_label` elements inside the child's render. The class from `_card` still reaches the child's root through `style`, and `children` the caller passes in still take the nested rules. A child meant to be restyled from outside exposes that through `style` or a managed prop.

- [#609](https://github.com/gabeklein/expressive-mvc/pull/609) [`79e1e88`](https://github.com/gabeklein/expressive-mvc/commit/79e1e88622f3f5e9c1c3eacc058320c1955d2457) A rule, condition or subcomponent body in a `style()` map may be an array of maps, merged in order at every depth with falsy entries skipped - `_bar: [tabs, { [wide]: { _button: { height: '30px' } } }]` instead of re-spreading each nested level.

  Repeated `style()` layers now merge nested `_` scopes rule by rule; previously a later layer's `_item` replaced an earlier layer's.

- [#612](https://github.com/gabeklein/expressive-mvc/pull/612) [`075c694`](https://github.com/gabeklein/expressive-mvc/commit/075c69461020699c74c86a400eb7beb524ef0ff8) Macro packs are classes. Extend `Style` (or the shipped `Css`, which replaces `css`) with one method per macro, and `App.use()` returns a `style` whose maps are typed from the class - no `macro.Registry` augmentation. A component's maps resolve against the pack that styled it. Subclasses layer over their base, falling through as before, and `'*'` is a method.

  Breaking: `macro()`, `macro.Registry`, `macro.From` and `css` are removed, and with them global rules. Move `macro({ _button: … })` element defaults into a shared map layered as an extra `style()` argument.

### Patch Changes

- [#608](https://github.com/gabeklein/expressive-mvc/pull/608) [`b3a272b`](https://github.com/gabeklein/expressive-mvc/commit/b3a272b1c70cec00c47373039c7f4f68a6f48f01) A `_rule` under a top-level `:` state combined with an `@` condition, in either order, now styles its descendants instead of being dropped.

## 0.8.2

### Patch Changes

- [#600](https://github.com/gabeklein/expressive-mvc/pull/600) [`c20f54e`](https://github.com/gabeklein/expressive-mvc/commit/c20f54e815da87c137b4f7ba04ebdf5c70b5d3f9) `media()` returns a literal type built from the query, so its result works as a computed key in a typed `style()` map. Features are joined in the order of the query interface rather than insertion order.

- [#603](https://github.com/gabeklein/expressive-mvc/pull/603) [`de29195`](https://github.com/gabeklein/expressive-mvc/commit/de291952b8696897a8792e558888bf74f5482d89) Popping a context destroys the Components the renderer constructed within it, as in the React and Preact hosts.

## 0.8.1

### Patch Changes

- [#598](https://github.com/gabeklein/expressive-mvc/pull/598) [`f4cb7aa`](https://github.com/gabeklein/expressive-mvc/commit/f4cb7aa2df567473ed0e080da57c9b0b3c9d9bf8) Importing `@expressive/dom` no longer fails to typecheck with circular-type errors in the style macros (`'css' implicitly has type 'any'`, `Type 'Registry' recursively references itself`) in projects that compile its source.
- Updated dependencies [[`0eba921`](https://github.com/gabeklein/expressive-mvc/commit/0eba921db3ef0f10fda222b42ef270c8de0cb781)]:
  - @expressive/mvc@0.94.0

## 0.8.0

### Minor Changes

- [#589](https://github.com/gabeklein/expressive-mvc/pull/589) [`bdee9a1`](https://github.com/gabeklein/expressive-mvc/commit/bdee9a1715f9b080e9376022237b3a56a8b7cc12) An effect declared during construction of a Component the renderer owns holds its first run until the component is inserted. `mount()` is removed: declare the effect in `new()` instead.

- [#587](https://github.com/gabeklein/expressive-mvc/pull/587) [`22fc3c5`](https://github.com/gabeklein/expressive-mvc/commit/22fc3c5308c6eff4e8fc9d1e0921cfcbe2ed1348) JSX now resolves `style()` rules in the component that wrote it. `children` passed to a wrapper - a router `Link`, a provider Component with no `render()`, any FC that places `children` - keep the author's rules, including rules nested in a `_rule` on the wrapper element. The wrapper's own rules no longer reach them; its base declarations still apply where they are its roots.

- [#595](https://github.com/gabeklein/expressive-mvc/pull/595) [`e1d6fde`](https://github.com/gabeklein/expressive-mvc/commit/e1d6fde1cf8c2c48eebcf1ae911fc3cad69e9775) The `css` pack drops its `mx`, `my`, `px` and `py` macros - use the logical properties `marginInline`, `marginBlock`, `paddingInline` and `paddingBlock`, which `css` sizes like any other. `size` stays.

- [#593](https://github.com/gabeklein/expressive-mvc/pull/593) [`daded68`](https://github.com/gabeklein/expressive-mvc/commit/daded68fc124fbdb177c572cdab3cc9d1e8f9462) Add `macro.From<typeof pack>` to declare a macro pack's `Registry` entries from its value: `interface Registry extends macro.From<typeof app> {}`.

  A macro whose argument is optional now type-checks as a flag: `row: true`.

- [#594](https://github.com/gabeklein/expressive-mvc/pull/594) [`55fb14c`](https://github.com/gabeklein/expressive-mvc/commit/55fb14c6e146d1dfcfdc105613a398dd81a0a3cf) Style maps take conditions: a `:state` or `@media …` key holds a map applied while it holds - at the top of a map, inside a rule, or nested. `:` keys split on commas into alternatives, and pseudo-elements (`::placeholder`) apply to that part; `_rule` inside an `@` condition applies that rule under it. Condition blocks sort after the block they modify and add no specificity, so doors still win. Adds `media({ maxWidth: 900 })` and the `style.Condition` type.

- [#596](https://github.com/gabeklein/expressive-mvc/pull/596) [`d6eb0c7`](https://github.com/gabeklein/expressive-mvc/commit/d6eb0c74b98868930669cfff0ae21dcb55fc229c) A `_rule` inside a `:state` condition styles descendants while the enclosing element holds that state: `_thumb: { ':hover': { _delete: { opacity: 1 } } }`.

- [#592](https://github.com/gabeklein/expressive-mvc/pull/592) [`9fd7144`](https://github.com/gabeklein/expressive-mvc/commit/9fd71442b71dc22fd46084680c6065fccbfdd5a2) `style()` takes several maps, layered in order as repeated calls would, skipping falsy entries: `style(Meta, shared, wide && compact, { whiteSpace: 'normal' })`.

- [#591](https://github.com/gabeklein/expressive-mvc/pull/591) [`dbc7b86`](https://github.com/gabeklein/expressive-mvc/commit/dbc7b862c3df2b3446af3f6a1e8583880f884ff1) Add `rem`, `em` and `px` value helpers: `rem(0.2, 0.45)` is `'0.2rem 0.45rem'`.

### Patch Changes

- [#585](https://github.com/gabeklein/expressive-mvc/pull/585) [`99dadb9`](https://github.com/gabeklein/expressive-mvc/commit/99dadb9a81c59e1b371fc9b412830b10d7ec6115) Published types now include the `Component.mount` augmentation. It was emitted in a declaration chunk nothing referenced, so a `mount()` method went unchecked against its signature.

- [#584](https://github.com/gabeklein/expressive-mvc/pull/584) [`cbe3280`](https://github.com/gabeklein/expressive-mvc/commit/cbe32803504813cc634543fc6909c838f89a0769) Base declarations in a `style()` map now beat `macro()` global rules, as documented. A component's own rule shadowing a global one stacks on it instead of merging it in. A component instance placed as `{child}` no longer inherits the placing component's base declarations or rules. A macro returning its own name as `true` with nothing below it now throws `Macro "name" returned itself.`, and the host rejects a bare `true` value.
- Updated dependencies [[`c2a6b40`](https://github.com/gabeklein/expressive-mvc/commit/c2a6b4064fac8000e0cb7b0212d02345a87f6621), [`bdee9a1`](https://github.com/gabeklein/expressive-mvc/commit/bdee9a1715f9b080e9376022237b3a56a8b7cc12), [`d37a20d`](https://github.com/gabeklein/expressive-mvc/commit/d37a20d917767705c18b445c036ab74f432bd3e7), [`1c2c81f`](https://github.com/gabeklein/expressive-mvc/commit/1c2c81fc43b437b55797e91043245d95b1662aa7), [`776243b`](https://github.com/gabeklein/expressive-mvc/commit/776243b0ce94bd7b4b81d4ad1a290d33abe4b8bb), [`ac2cd5c`](https://github.com/gabeklein/expressive-mvc/commit/ac2cd5caca0ad91777fb23d038bfbec67e88ea93), [`a183961`](https://github.com/gabeklein/expressive-mvc/commit/a183961f28b4124049700fb9e2442723fe3ec7ab), [`4d0c270`](https://github.com/gabeklein/expressive-mvc/commit/4d0c270b0914ba39e5f8b549fac962d9be5aff87), [`1c2c81f`](https://github.com/gabeklein/expressive-mvc/commit/1c2c81fc43b437b55797e91043245d95b1662aa7), [`245e59a`](https://github.com/gabeklein/expressive-mvc/commit/245e59ac0f0ac0b33e586219e6ee188a5d7cbe07)]:
  - @expressive/mvc@0.93.0

## 0.7.0

### Minor Changes

- [#551](https://github.com/gabeklein/expressive-mvc/pull/551) [`3cefd2d`](https://github.com/gabeklein/expressive-mvc/commit/3cefd2d95f3e6a344b7f2d4c82d03ae2dd89b55f) Outside render, `Model.get()` no longer throws - it reads the root context, untracked, which may not be the instance the component rendered. Read it in render and use that in handlers. A class overriding static `get` keeps tracking.

- [#567](https://github.com/gabeklein/expressive-mvc/pull/567) [`afd750c`](https://github.com/gabeklein/expressive-mvc/commit/afd750c8e6d3a35321daeb29e8e4c10a1e824d9d) `Model.get` no longer accepts a function: the computed (`Model.get(fn)`), effect (`fn` returning `null`) and async forms are removed, with `Model.ForceRefresh`, `Model.GetFactory` and `Model.GetEffect` (react) and `Model.ForceRefresh` and `Model.GetFactory` (dom). Destructure and derive in render, declare a getter on the Model, or move side effects to `mount()`.

  `Model.get(true)` (required values, `Required<T>`) is removed. Hold a value that may be unset as a Model field - it joins its owner's context. Destructure it and render conditionally (`if (draft) return <Editor />`); the child reads it with `Draft.get()`. A value with its own view is a `Component`, placed as `{draft}`. `Model.get()` and `Model.get(false)` are unchanged.

- [#565](https://github.com/gabeklein/expressive-mvc/pull/565) [`a6341f7`](https://github.com/gabeklein/expressive-mvc/commit/a6341f781df6bf5bddd61fd9bf50b6086e171583) `style()` maps address subcomponents by key. `_Title: { ... }` is the `Title` subcomponent's own map - base declarations for its roots, rules and tag matches for its output - resolved through the owner's class wherever it renders and composed through the class chain. Top-level rules still style `render()` output only. `_` plus a capital letter is reserved for this and throws when nested in a rule or written as an attribute on an element.

### Patch Changes

- Updated dependencies [[`3cefd2d`](https://github.com/gabeklein/expressive-mvc/commit/3cefd2d95f3e6a344b7f2d4c82d03ae2dd89b55f), [`c052455`](https://github.com/gabeklein/expressive-mvc/commit/c0524556b85ad598b2f6db774b639627b61cb337)]:
  - @expressive/mvc@0.92.0

## 0.6.0

### Minor Changes

- [#562](https://github.com/gabeklein/expressive-mvc/pull/562) [`aeb0787`](https://github.com/gabeklein/expressive-mvc/commit/aeb07871c5cfe30df9fd945f6c5f2c2832d94168) Context lookups are observable.

  - A tracked lookup re-runs when a change can alter its result - a closer provider arriving, the found one removed - and not for providers above the one found, other types or siblings.
  - `this.get(Type)` inside an effect or render now refreshes when its provider changes. A required lookup whose provider is removed throws.
  - dom: `Model.get` follows a provider replaced by a field assignment, arriving after mount or removed.
  - react: `Model.get` follows a provider arriving after mount, including an optional `Model.get(false)` that first found nothing, and one removed.
  - dom and react: once its instance leaves context, `Model.get(false)` returns `undefined` and a required `Model.get()` throws `Could not find`. Unmount consumers before destroying their provider.

### Patch Changes

- Updated dependencies [[`2bef0ed`](https://github.com/gabeklein/expressive-mvc/commit/2bef0ed387aa4060725644a90d1def7221117810), [`5e6689c`](https://github.com/gabeklein/expressive-mvc/commit/5e6689c8c18ec34323fccd881552e76b4354d11e), [`a55605b`](https://github.com/gabeklein/expressive-mvc/commit/a55605b2439078b2694abc2ac9361ca30fa2e119), [`aeb0787`](https://github.com/gabeklein/expressive-mvc/commit/aeb07871c5cfe30df9fd945f6c5f2c2832d94168), [`f5fc45a`](https://github.com/gabeklein/expressive-mvc/commit/f5fc45ae6105876438b3c17a87f1da2546fe0d63)]:
  - @expressive/mvc@0.91.0

## 0.5.0

### Minor Changes

- [#544](https://github.com/gabeklein/expressive-mvc/pull/544) [`86fee85`](https://github.com/gabeklein/expressive-mvc/commit/86fee85646b20548384a028940254e9deb466ae3) Remove `Model.use()` from `@expressive/dom`. Function components own no state - put owned state on a class: a Component field, a Model element, or `<Component for={Type}>` above a function component that reads it with `Model.get()`. Per-render arguments become attributes, which assign fields. `use` is no longer a reserved member on rendered instances. `@expressive/react` keeps `Model.use()`.

- [#546](https://github.com/gabeklein/expressive-mvc/pull/546) [`fdf2116`](https://github.com/gabeklein/expressive-mvc/commit/fdf211636b05788a233e16ddb5709028a042c076) Only a `Component` renders. A plain `Model` is no longer a JSX element or inline-renderable - `<Session />` and `{session}` throw, naming the fix: extend `Component` to render, or provide with `<Component for={Session}>`. `fallback`, `catch`, `mount`, `key` and `render` are no longer read from plain Models. Matches `@expressive/react`, where only Components render. PascalCase subcomponents on any Model are unchanged.

### Patch Changes

- Updated dependencies [[`d0b9cf6`](https://github.com/gabeklein/expressive-mvc/commit/d0b9cf6a29916f5db4c9eca23668c208540f9923)]:
  - @expressive/mvc@0.90.0

## 0.4.0

### Minor Changes

- [#528](https://github.com/gabeklein/expressive-mvc/pull/528) [`e37e87d`](https://github.com/gabeklein/expressive-mvc/commit/e37e87d8883eeec5e9477a18a52fe6103ccced87) Render composition is removed. A subclass `render()` now replaces its base's like any method override, on `Component` and on a rendered `State`, in every host. To keep a base's chrome around subclass content, render a subcomponent the subclass overrides (`<this.Body />`), or call `super.render(props)` from the override to wrap the base. `compose` is no longer exported from `@expressive/mvc/jsx-runtime`.

  Migration: a subclass `render()` that relied on being wrapped by its base's render moves to a subcomponent the base renders; a base that read the subclass output from `props.children` renders that subcomponent instead.

  `Route` keeps its behavior: a subclass `render()` is still the route's page, gated on match, guards and redirects, and run only when matched. `super.render()` inside it places the default content (`as` around `children`). A `Link` subclass `render()` still replaces the anchor.

### Patch Changes

- [#526](https://github.com/gabeklein/expressive-mvc/pull/526) [`f503478`](https://github.com/gabeklein/expressive-mvc/commit/f503478d7a3bbb851c8aba3c9303a8899bfe658e) `State` is renamed `Model`. `State` remains exported as a deprecated alias of the same class, so `extends State`, `instanceof State`, `State.*` namespace types and adapter augmentations keep working; migrate with a find-and-replace. One exception: code that augments the class through `declare module '@expressive/mvc' { interface State { … } }` must augment `Model` instead - augmenting `State` declares a separate interface that shadows the alias's type. `Component.StateProps` is now `Component.ModelProps`, with `StateProps` kept as a deprecated alias.

  `@expressive/react` and `@expressive/dom`: error messages and the hot-reload plugin's generated code refer to `Model`.

- Updated dependencies [[`7b2e8a1`](https://github.com/gabeklein/expressive-mvc/commit/7b2e8a11030000ce005a7681b11047c9b75cda76), [`d194d33`](https://github.com/gabeklein/expressive-mvc/commit/d194d33695e39b133d8a3284819713b6460baeaa), [`e37e87d`](https://github.com/gabeklein/expressive-mvc/commit/e37e87d8883eeec5e9477a18a52fe6103ccced87), [`94ec898`](https://github.com/gabeklein/expressive-mvc/commit/94ec8987c8030a2acd19bde38075877869d1599a), [`f503478`](https://github.com/gabeklein/expressive-mvc/commit/f503478d7a3bbb851c8aba3c9303a8899bfe658e)]:
  - @expressive/mvc@0.89.0

## 0.3.0

### Minor Changes

- [#453](https://github.com/gabeklein/expressive-mvc/pull/453) [`a34a9e9`](https://github.com/gabeklein/expressive-mvc/commit/a34a9e9b78496c023d290460fc9e2c560eac2e13) `createElement(type, props, ...children)` and `Fragment` are exported from `@expressive/dom` for classic JSX and code built without JSX. Point `jsxFactory`/`jsxFragmentFactory` at them, or use `import * as React from '@expressive/dom'` with tool defaults. Attributes are typed as with the automatic runtime; the root also exports the `JSX` namespace type, so `React.JSX` resolves under tool defaults. `Fragment` also works by name for keyed fragments, `<Fragment key={id}>`.

- [#454](https://github.com/gabeklein/expressive-mvc/pull/454) [`0863b57`](https://github.com/gabeklein/expressive-mvc/commit/0863b572541950346ec90e439d25c6bb3a402f35) `lazy` is removed. A function component that returns a promise of a component, or of a module with a `default` component, now renders as that component, so `const Settings = () => import('./Settings')` replaces `lazy(() => import('./Settings'))`. It suspends until the promise settles. The result is kept per function, so later renders and other placements render the loaded component without calling it again. A failed load reaches the nearest `catch`, and the render after recovery loads again. A loader takes no parameters. JSX types the element's attributes from the loaded component, including a State or Component class, and a Route's `as` accepts a loader.

- [#451](https://github.com/gabeklein/expressive-mvc/pull/451) [`3d1eb4d`](https://github.com/gabeklein/expressive-mvc/commit/3d1eb4dd34e828992ecfa58f3b4d46d19c2d60c3) `createPortal(children, container, key?)` is replaced by a `Portal` element: `<Portal into={container} key={…}>{children}</Portal>`. `into` also takes a selector string, resolved when the portal mounts; it throws unless exactly one element matches. The context, ownership and suspense behaviour are unchanged. There's no alias.

- [#440](https://github.com/gabeklein/expressive-mvc/pull/440) [`92b8c43`](https://github.com/gabeklein/expressive-mvc/commit/92b8c433aa5adb0172eea6b504c8ebb120e96629) PascalCase methods are no longer rewritten into subcomponents. A PascalCase method of any State or Component becomes a subcomponent when rendered as an element (`<this.Label />`, or passed on and rendered elsewhere). It tracks its owner wherever it renders, and keeps its state across a hot patch or a `set()` override. Called directly, it stays a plain method. A PascalCase function field is plain data and renders as an ordinary function component.

- [#431](https://github.com/gabeklein/expressive-mvc/pull/431) [`d816f89`](https://github.com/gabeklein/expressive-mvc/commit/d816f896d9a89060aca394ec1d41f6bcf11010a2) A State element owns a boundary from `fallback` or `catch` attributes as well as members: `<Page fallback={<Spinner />} catch={(error, page) => …} />`. An attribute takes precedence and still passes through to a field of that name. `State.Props` types both, narrowed to a declared member's type. Function components and placed instances are unchanged. `@expressive/react` honors a `catch` attribute on a Component the same way, ahead of the member, and `Component.Props` types it. Every `catch`, member or attribute, now receives `(error, instance)`.

- [#429](https://github.com/gabeklein/expressive-mvc/pull/429) [`ff619a9`](https://github.com/gabeklein/expressive-mvc/commit/ff619a9d78dca36c336f153cea006a7ca8aef0a4) Any `State` class renders as an element in `@expressive/dom`. With `render(props)` it produces content like a Component - attributes assign fields, `is`, `mount()` and destruction on unmount apply - and without one it passes children through. Either way the instance is provided to its subtree, so `<Session>…</Session>` replaces `<Provider for={Session}>`. A State element owns a suspense boundary only when it declares `fallback` or `catch`. dom's `JSX` types class element attributes from the instance: `props` when declared, else `State.Props` (an augmentation dom adds) derived from fields, `is` and `render`.

- [#450](https://github.com/gabeklein/expressive-mvc/pull/450) [`2413220`](https://github.com/gabeklein/expressive-mvc/commit/24132202b13fc05c518af7e7e62b4383e0cef3f8) `Provider` is deprecated in `@expressive/react` and removed from `@expressive/dom`. Use `<Component for={…}>` from `@expressive/mvc`, which provides one State per element; compose a parent State in place of `for={{ … }}`. `Consumer` is removed from both: read with `X.get()` in a function component.

- [#430](https://github.com/gabeklein/expressive-mvc/pull/430) [`3390c35`](https://github.com/gabeklein/expressive-mvc/commit/3390c35059ee5290fb4c1a050b2bfd1fd0305065) `@expressive/mvc/jsx-runtime` exports `compose`, which renders `this` through its class's render layers composed up the prototype chain, so a State's render layers compose as a Component's do.

### Patch Changes

- [#456](https://github.com/gabeklein/expressive-mvc/pull/456) [`aa8bfe2`](https://github.com/gabeklein/expressive-mvc/commit/aa8bfe23bb39d32008ebd1e4ba72d2f18391dbbe) A `pending()` update that reveals new content whose State suspends - a `State.use()` slot, an owned child, or a State element loading data - now holds the current screen and commits once the data arrives. Previously the new State was destroyed while its value was still loading, an unhandled "is destroyed" rejection escaped, and the update never committed. Router navigates through `pending()`, so navigating to a page whose State loads on entry was affected. New content the update adds stays off the page until it commits - the waiting part, markup around it, and new siblings beside it - and the content it replaces stays meanwhile. `mount()` on new State runs once it is on the page, and never for new content an unhandled error discards.

- [#493](https://github.com/gabeklein/expressive-mvc/pull/493) [`b4ca589`](https://github.com/gabeklein/expressive-mvc/commit/b4ca589a276bcd37bdbdcf6405efe0bd42179105) `Host` takes `elementClass`, the instance a class must construct to render on that host; `JSX.ElementType`'s class arm reads it, so a type written against `@expressive/mvc/jsx-runtime` (like router's `as`) renders under the host's own JSX. React and Preact declare their `Component`, dom declares `State`. The class arm is no longer `abstract`.

- [#441](https://github.com/gabeklein/expressive-mvc/pull/441) [`397c212`](https://github.com/gabeklein/expressive-mvc/commit/397c212d7df9b23b9fe153ce76fb5ad7ce9543bc) **Breaking:** `@expressive/mvc/runtime` is removed. Host seams (`host`, `HostRuntime`, `Host`, `childrenOf`, `isElement`, `typeOf`, `propsOf`) move to `@expressive/mvc/jsx-runtime` beside the transform contract (`jsx`, `jsxs`, `jsxDEV`, `Fragment`, `JSX`); class HMR moves to its own subpath, `@expressive/mvc/hot`, exporting `accept` and `replaced`.

  - Host seam imports from `@expressive/mvc/runtime` → `@expressive/mvc/jsx-runtime`.
  - `import { hot } from '@expressive/mvc/runtime'` → `import * as hot from '@expressive/mvc/hot'`.
  - `declare module '@expressive/mvc/runtime'` augmentations of `Host` → `declare module '@expressive/mvc/jsx-runtime'`.

  Adapters, router, inspect, and the Vite plugins import the new path.

- Updated dependencies [[`f6d9d81`](https://github.com/gabeklein/expressive-mvc/commit/f6d9d81951916e216c5ded575a93eb8c11389a5e), [`606bd37`](https://github.com/gabeklein/expressive-mvc/commit/606bd3701546e99719628815e88c34ceb2d94978), [`29d1a48`](https://github.com/gabeklein/expressive-mvc/commit/29d1a481d4d58a85c46bf67ac2656f61bef95061), [`d816f89`](https://github.com/gabeklein/expressive-mvc/commit/d816f896d9a89060aca394ec1d41f6bcf11010a2), [`13b9fd5`](https://github.com/gabeklein/expressive-mvc/commit/13b9fd55b57fb701957ef1085598b7f5f6db627d), [`d804a68`](https://github.com/gabeklein/expressive-mvc/commit/d804a68e987b5e8914e99aaebc7dcae3cc858df1), [`bf7da4a`](https://github.com/gabeklein/expressive-mvc/commit/bf7da4a6356ff8224b9d5f8127ff7a5217e4b714), [`f6d9d81`](https://github.com/gabeklein/expressive-mvc/commit/f6d9d81951916e216c5ded575a93eb8c11389a5e), [`b4ca589`](https://github.com/gabeklein/expressive-mvc/commit/b4ca589a276bcd37bdbdcf6405efe0bd42179105), [`0863b57`](https://github.com/gabeklein/expressive-mvc/commit/0863b572541950346ec90e439d25c6bb3a402f35), [`5735f12`](https://github.com/gabeklein/expressive-mvc/commit/5735f124bea800a3e87835e41dd99f10c468da03), [`5fa6a0e`](https://github.com/gabeklein/expressive-mvc/commit/5fa6a0e6fa69a7afde9c02caa3f8bcf3367d5dbe), [`397c212`](https://github.com/gabeklein/expressive-mvc/commit/397c212d7df9b23b9fe153ce76fb5ad7ce9543bc), [`6993e16`](https://github.com/gabeklein/expressive-mvc/commit/6993e166a5b355790c6fbdae9d3b2674dcf86dd2), [`6b6498c`](https://github.com/gabeklein/expressive-mvc/commit/6b6498c334402e17a89951f4b82a8a689e361dc4), [`3390c35`](https://github.com/gabeklein/expressive-mvc/commit/3390c35059ee5290fb4c1a050b2bfd1fd0305065)]:
  - @expressive/mvc@0.88.0

## 0.2.0

### Minor Changes

- [#412](https://github.com/gabeklein/expressive-mvc/pull/412) [`a450c4f`](https://github.com/gabeklein/expressive-mvc/commit/a450c4f494b4fef28821c8d6382c5532886a8716) Add `@expressive/dom/vite`, a dev-server plugin for hot reload: editing a `State` or `Component` class patches it in place, keeping instance state, including its subcomponents and `style()` maps; editing a top-level function component re-renders it in place with its `State.use()` instances kept. In the `ssr` environment the injected code carries no browser-only code and leaves a replaced class to the host (`hot.replaced` on `@expressive/mvc/runtime`).

### Patch Changes

- [#420](https://github.com/gabeklein/expressive-mvc/pull/420) [`b9ad926`](https://github.com/gabeklein/expressive-mvc/commit/b9ad926b45b69495f93d4ad165f963ae34f4b0e7) Published declarations now type the `css` pack's `mx`, `my`, `px`, `py` and `size` macros. The 0.1.0 declarations dropped them, so a style map using one failed to type-check outside the repo.
- Updated dependencies [[`a450c4f`](https://github.com/gabeklein/expressive-mvc/commit/a450c4f494b4fef28821c8d6382c5532886a8716), [`66abbfb`](https://github.com/gabeklein/expressive-mvc/commit/66abbfbc6034af1be394aabc82f4bb3f9989a855), [`724b803`](https://github.com/gabeklein/expressive-mvc/commit/724b80351261a899f57f1ee2d9b1a67f16f07d0e)]:
  - @expressive/mvc@0.87.0

## 0.1.0

### Minor Changes

- [#364](https://github.com/gabeklein/expressive-mvc/pull/364) [`4fb9f19`](https://github.com/gabeklein/expressive-mvc/commit/4fb9f197009b7f01025c6f7fbf97b497e928a78c) Compose conditional class tokens and inline declarations through recursive `style` arrays. Strings now become classes, objects merge left-to-right, `class` combines with composed classes on elements, and a component's `style` forwards to its host root - overriding the root's own style, outermost caller last - unless the component reads it while rendering. A reading component receives a frozen object of the caller's declarations, with classes carried hidden through spreads, plucks and merges. The React-specific `className` alias is removed.

- [#346](https://github.com/gabeklein/expressive-mvc/pull/346) [`dbe6749`](https://github.com/gabeklein/expressive-mvc/commit/dbe674955c51aa30521417c03ed68f455407e1b4) Add an MVC-native client DOM renderer with function and class components, context, native events, keyed reconciliation, direct reactive collections, portals, lazy components, error/suspense boundaries, and committed-content retention while `pending()` work suspends.

- [#365](https://github.com/gabeklein/expressive-mvc/pull/365) [`ebe0be9`](https://github.com/gabeklein/expressive-mvc/commit/ebe0be9db5af63031e1647878c8929d1f8f92c5e) Register component and global style maps. A `_name` entry is a rule, applied by a truthy `_name` attribute or a matching host tag and emitted as one class named after its source; nested inside a rule it opens a descendant scope. Component names never match. Bare keys are declarations or macro calls, and those at the top of a map form a base rule applied to each of the component's host roots. Macros are defined only by `macro()` and layer: a key resolves at its topmost definition, and one returning its own name falls to the next definition down, then through any `'*'` handler. Unhandled keys reach the host terminal, which joins arrays and rejects functions and objects. Caller rules travel as tokens through `style` and outrank the callee's by the number of component doors crossed, independent of emission order.

- [#397](https://github.com/gabeklein/expressive-mvc/pull/397) [`569a64c`](https://github.com/gabeklein/expressive-mvc/commit/569a64c7623d576b8fa43538db791acb9ccc8fea) Type the style vocabulary. `style()` and `macro()` take typed maps rather than `Record<string, unknown>`: a bare key must be a CSS property or a macro declared in `macro.Registry`, `_name` opens a rule, and a bare key never takes an object - the distinction the grammar rests on is now enforced by the checker instead of a runtime throw. CSS property names come from `CSSStyleDeclaration` minus the CSSOM's own members, so `style={{ length: 3 }}` no longer type-checks.

  Types hang off the functions as merged namespaces - `style.Map`, `style.Value`, `style.Property`, `macro.Registry`, `macro.Map`, `macro.Fn` - so there are no new top-level exports. A macro pack augments `macro.Registry` to declare what it registers; declared names are checked at registration as well as at call sites. An empty registry remains fully usable.

- [#399](https://github.com/gabeklein/expressive-mvc/pull/399) [`f8e0012`](https://github.com/gabeklein/expressive-mvc/commit/f8e0012d21dbfbb8b0cc20cd5799cf792b6f91f5) Ship `css`, a web macro pack. `macro(css)` opts into pixel units for numbers and the axis shorthands CSS does not provide - `mx`, `my`, `px`, `py` and `size`.

  Units come from the CSSOM rather than a hardcoded list: a property is probed once with a canonical value and the answer cached, so `zIndex`, `lineHeight` and `fontWeight` keep bare numbers while lengths and logical properties get `px`, including every entry of a sequence (`margin: [1, 2]` is `1px 2px`). The terminal itself still never guesses - without the pack a rule needs `padding: '8px'`.

  The pack is deliberately small. CSS already has shorthands, and arrays plus units cover them; only the axis pairs, which CSS lacks entirely, and `size` earn a macro.

### Patch Changes

- Updated dependencies [[`522606a`](https://github.com/gabeklein/expressive-mvc/commit/522606a7c64453cc38ebdcceab4c741a63c2a6b3), [`2d9f0aa`](https://github.com/gabeklein/expressive-mvc/commit/2d9f0aad304397024ae7879b7126e26d0a93afe6), [`451911b`](https://github.com/gabeklein/expressive-mvc/commit/451911bcf19a1117cf0bd399669a7e1af6b60129), [`99dc2e9`](https://github.com/gabeklein/expressive-mvc/commit/99dc2e9bb182dbde2ac043ff645419cfe72530d9), [`3ce41fb`](https://github.com/gabeklein/expressive-mvc/commit/3ce41fbf5c24434dd7c44484593a4ee766a221ae)]:
  - @expressive/mvc@0.86.0
