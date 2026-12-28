# @expressive/jsx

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
