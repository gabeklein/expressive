# @expressive/jsx

## 0.3.2

### Patch Changes

- [#1157](https://github.com/gabeklein/expressive/pull/1157) [`58bedbe`](https://github.com/gabeklein/expressive/commit/58bedbe14a5ff998ba35bdb46ac18427467441a3) A component that adds to a pack's rule no longer resets what the pack's other rules set. With `_button` and `_primary` from `App.use()`, a component's own `_button: { marginTop: 8 }` left a `<button _primary>` in the plain button colors. Now the component outranks the pack only on what it declares.

## 0.3.1

### Patch Changes

- [#1087](https://github.com/gabeklein/expressive/pull/1087) [`e6fbf95`](https://github.com/gabeklein/expressive/commit/e6fbf95366b88280e6a0fb8e3ec5805f54c3ee5e) What `catch()` draws shows even where a boundary further out still waits on suspended content below it. In a `/web` app whose root has no `Fallback`, a page opened at its URL was blank when a required field rejected with `NotFound`.

- [#1136](https://github.com/gabeklein/expressive/pull/1136) [`874d597`](https://github.com/gabeklein/expressive/commit/874d597ee4c079b74fd9331d42dd81b07c344bc3) An update made through `pending`, as a navigation is, waits for content suspended inside a wrapper it renders. `Router.navigating` turned off, and the address changed, while the old page was still on screen.

- [#1090](https://github.com/gabeklein/expressive/pull/1090) [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e) `class Pack extends Style` typechecks. The published types gave `Style` as a type alone.

- [#1142](https://github.com/gabeklein/expressive/pull/1142) [`2b9df30`](https://github.com/gabeklein/expressive/commit/2b9df3032e3072bdea952697589d5919079ab9d4) A `style()` rule the browser can't parse is skipped, as in a stylesheet, where it threw out of render. That covers another browser's vendor selectors, such as `'::-moz-range-thumb'` in Chrome. One without a vendor prefix, likely a typo, warns in the console.

- [#1049](https://github.com/gabeklein/expressive/pull/1049) [`e1c36c8`](https://github.com/gabeklein/expressive/commit/e1c36c852552dba5e43c654ce59ec823b44e1140) A rule under a state at the top of a map applies to the component's root itself, not only to elements inside it. `':hover': { _row: … }` styles a root written `<div _row>`, and a pack's `$dark: { _button: … }` styles a component whose root is the button.

  A tag rule meant only for inner elements now reaches a root of that tag: `':hover': { _div: … }` also styles a root `<div>`. Name the inner elements with a rule of their own to leave the root out.

- [#1088](https://github.com/gabeklein/expressive/pull/1088) [`58e40fc`](https://github.com/gabeklein/expressive/commit/58e40fcf5f1433fa83b976ab44b51bbf76d283f2) `style()` says so when the page's Content-Security-Policy blocks its stylesheet, rather than failing with `Cannot read properties of null (reading 'insertRule')`.
- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0

## 0.3.0

### Minor Changes

- [#1041](https://github.com/gabeklein/expressive/pull/1041) [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22) `lineHeight` in a `Css` map takes px as a number: above 4 is px, so `lineHeight: 20` is `20px`. Up to 4 stays a ratio, as `1.5`. An inline `style` is unchanged.

  Breaking: a number above 4 was a ratio. Write it as a string, `'6'`, to keep one.

- [#1008](https://github.com/gabeklein/expressive/pull/1008) [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2) The innermost `<title>`, `<meta>` or canonical link wins. A page's tag replaces its layout's and `index.html`'s for the same `name` or `property`, whichever mounted first, and the one replaced leaves the document until the page unmounts. Prerendered pages and `renderToString` follow the same rule. A host's `portaled` is now also called when a portal updates, hides, shows and unmounts.

### Patch Changes

- [#1027](https://github.com/gabeklein/expressive/pull/1027) [`7f59cc6`](https://github.com/gabeklein/expressive/commit/7f59cc6a262b57676a7e887cf6ed774048d016a7) An async function used as a component says so when it fails, and names itself, in place of `Loader resolved no component.`

- [#994](https://github.com/gabeklein/expressive/pull/994) [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168) Elements passed to another host's render, such as `renderToString` inside a page, keep the `style()` rules of the component that wrote them.

- [#1017](https://github.com/gabeklein/expressive/pull/1017) [`ec2e561`](https://github.com/gabeklein/expressive/commit/ec2e561b4e266935ccefa10febd640b6a003e659) A style macro used at the top of a `style()` map applies the rules it returns, where they were silently dropped. Later keys, layers and subclasses override them, and a `_Title` among them throws like any misplaced subcomponent key.

- [#1011](https://github.com/gabeklein/expressive/pull/1011) [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1) The root route's `Frame` can return the whole document - `<html>`, `<head>` and `<body>` around `{children}` - in place of an `index.html`.

  - Every page opens in it, prerendered or not. In the browser its attributes and head tags stay live, as `<html lang={this.locale}>`.
  - `<script src="./theme.ts">` in its head is bundled on its own and runs before the first paint, or after parsing with `type="module"`.
  - `@expressive/dom`: `<html>`, `<head>` and `<body>` rendered below a container now stand for the document's own, where they made stray elements. `renderToString` takes `shell`, returning what they say.
  - `@expressive/dev`: `Platform.page` is handed `document`, and `Built` has one, rendering what surrounds every page through the platform's `/render`.

- [#927](https://github.com/gabeklein/expressive/pull/927) [`301796f`](https://github.com/gabeklein/expressive/commit/301796f2251270ddacd4b893ca6d053ededf3acd) `renderToString()`'s `css` prefixes each rule with a `/*depth,ordinal*/` comment, and its hashed class names change value - they no longer depend on how a host serializes declarations. `hydrate()` adopts that sheet instead of restyling the page: no class rewrites, no second copy of its rules, and later rules still insert in cascade order.

- [#1044](https://github.com/gabeklein/expressive/pull/1044) [`1f9b92f`](https://github.com/gabeklein/expressive/commit/1f9b92f02e8b30950f1de7af4038aaab7824c890) A rule under two nested states of one element, as `':hover': { ':focus': { _title } }`, applies when the element is in both. Before, it matched only across a component nested inside itself.

- [#1026](https://github.com/gabeklein/expressive/pull/1026) [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84) A `Portal`, `<title>`, `<meta>` or `<link>` which first appears while a `fallback` covers it stays off the page until the content shows, then takes its place among the others. A tag was missing from the head until the next render, and a portal showed early. Portals of nested boundaries, and of a fallback, now follow the boundary around them.

- [#1035](https://github.com/gabeklein/expressive/pull/1035) [`84a2c51`](https://github.com/gabeklein/expressive/commit/84a2c51daf8b88375dfbcd7e7de528830d0efac2) A `Portal` on a page a navigation is still loading no longer shows over the current one. It appears with its page, in order.
- Updated dependencies [[`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/mvc@0.101.0

## 0.2.4

### Patch Changes

- [#966](https://github.com/gabeklein/expressive/pull/966) [`d89ec25`](https://github.com/gabeklein/expressive/commit/d89ec252a2ceaad6428603b2169a0136ecac0924) A transition holds the current screen until new content which suspends more than once, such as a page that loads and then waits for data, has rendered, unless that content has a `fallback` to show. It could show the new page around content still missing. Moving on to a different element while the first still waits no longer leaves the screen stuck.

- [#969](https://github.com/gabeklein/expressive/pull/969) [`6152012`](https://github.com/gabeklein/expressive/commit/61520124f62f6206a6e615d887b15ad9f800fe6d) Fix `Cannot use 'import.meta' outside a module` where a bundler evaluates packages as scripts, as CodeSandbox does. The duplicate-copy warning now identifies a copy by its stack frame.

## 0.2.3

### Patch Changes

- [#929](https://github.com/gabeklein/expressive/pull/929) [`814be52`](https://github.com/gabeklein/expressive/commit/814be52d35642648cebd1c1fe14966649e11e027) Style rules on elements a function child creates resolve in the scope that wrote the function, not the component that calls it - `<List>{(item) => <li _row />}</List>` takes `_row` from the component rendering `<List>`.

## 0.2.2

### Patch Changes

- [#926](https://github.com/gabeklein/expressive/pull/926) [`f54a49f`](https://github.com/gabeklein/expressive/commit/f54a49f4019645d38b8598c084db2d58506144d5) A `_Name` subcomponent key in a `:state`, `@media` or `$named` condition body at the top of a map now throws on render, like one nested in a rule, instead of registering as a rule.

- [#925](https://github.com/gabeklein/expressive/pull/925) [`1ae12b4`](https://github.com/gabeklein/expressive/commit/1ae12b4c622f19ddd9a51b6482268bf306858b3a) A `_Name` subcomponent key nested in a rule, condition or subcomponent body, or in a pack's `use()` rules, is now a type error.

## 0.2.1

### Patch Changes

- Updated dependencies [[`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d)]:
  - @expressive/mvc@0.100.0

## 0.2.0

### Minor Changes

- [#848](https://github.com/gabeklein/expressive/pull/848) [`ba113f9`](https://github.com/gabeklein/expressive/commit/ba113f951931008f238def9b2e453da09858e5b1) Add `placeComponent`, `renderComponent` and `authorAppearance` - the component-side style steps, for hosts with their own reconciler - and `Rendered.method` for a subcomponent rendered through a host's wrapper.

### Patch Changes

- [#826](https://github.com/gabeklein/expressive/pull/826) [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b) - `<Component for={context}>` renders its children in the given `Context`; changing `for` to, from or between contexts throws.
  - When a `catch` boundary handles a component's render error, content inside it no longer renders before the error reaches `catch` or while it recovers - updates queued inside wait until it renders again.
  - A transition no longer runs a scope ahead of an enclosing scope leaving in the same update, so content on its way out does not render against the next state.

- [#885](https://github.com/gabeklein/expressive/pull/885) [`bf26bec`](https://github.com/gabeklein/expressive/commit/bf26bec88c7461567296551a498bb15247a4545d) Add `styled(type)` for hosts: whether `style()` has registered maps on a component or a class it extends.
- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c)]:
  - @expressive/mvc@0.99.0

## 0.1.0

### Minor Changes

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

### Patch Changes

- [#855](https://github.com/gabeklein/expressive/pull/855) [`1b9ca5e`](https://github.com/gabeklein/expressive/commit/1b9ca5e831c2e22f9f848a4d4840957640bf92de) A `Redirect` thrown while rendering during a pushed in-app navigation keeps the current screen until its target is ready, instead of flashing the Route `fallback` - on `@expressive/dom` and on React 18+ with a concurrent root. Preact, older React, cold loads and replacing navigations still show the fallback. A `Redirect` from a second copy of the router is now recognized too.

- [#877](https://github.com/gabeklein/expressive/pull/877) [`b11932a`](https://github.com/gabeklein/expressive/commit/b11932a1c29ecfdb41a74f7418547ceb8675a48b) A Route rendered in its parent Route's `catch` or loading fallback no longer counts as that parent's child. A fallback holding `<Route to="*">` over a throwing or suspending `none` sibling used to re-render forever; the fallback Route still matches against the parent's path, so its page renders.

  A redirect thrown after a page suspends during a held navigation keeps the current screen when a function wrapper, a `<Component for>` or an `as` layout sits between the Route and the page - each blanked it before.

- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0
