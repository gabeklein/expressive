# @expressive/url

## 0.15.4

### Patch Changes

- [#1217](https://github.com/gabeklein/expressive/pull/1217) [`080d5c0`](https://github.com/gabeklein/expressive/commit/080d5c0ded9a709bfa854f52f28b692548410dc1) Show new content after an error whose `catch()` is still pending. New children or props, a change to a field `render()` read, and a Route's navigation each render again rather than keeping the error on screen. Content which fails again there keeps what `catch()` showed, without calling it again until a Route navigates.
- Updated dependencies [[`32d7cb8`](https://github.com/gabeklein/expressive/commit/32d7cb8b9800c9c4b9b04efac87560ef530ee1ca), [`74ca4b6`](https://github.com/gabeklein/expressive/commit/74ca4b6e266308baee089008223330d775058a3d), [`8a5d812`](https://github.com/gabeklein/expressive/commit/8a5d812892dad7eae1aba133ece144d7c3698d2d), [`9d93c49`](https://github.com/gabeklein/expressive/commit/9d93c4984af3d69f6d50c28cd4fc5a46c6dfe80c)]:
  - @expressive/mvc@0.102.2

## 0.15.3

### Patch Changes

- [#1203](https://github.com/gabeklein/expressive/pull/1203) [`ce36f83`](https://github.com/gabeklein/expressive/commit/ce36f83ddb9411b75505b49314f4389133c5d088) A link or `go` to only a query keeps the route's path as it is. `?tab=b` at `/posts/1` went to `/posts/1/?tab=b`. At `/posts/1/` it now drops the trailing slash, as a hash does, and the `href` is canonical: `?a=1&a=2` renders as `?a=2`.

## 0.15.2

### Patch Changes

- [#1192](https://github.com/gabeklein/expressive/pull/1192) [`67f1959`](https://github.com/gabeklein/expressive/commit/67f1959387a3ad7fefe57c93a55d2759df1b2f9c) A layout keeps its route's params while a page below it shows: at `/projects/42/tasks`, the route `:id` around `tasks` has `match.id`, where `match` was `undefined` unless its path ended in `*`. `active` and `matches` now follow routes that mount further down, so a breadcrumb or title above them is right after moving into a section.

  `@expressive/dev` no longer adds these params to file routes itself.

- [#1195](https://github.com/gabeklein/expressive/pull/1195) [`95e960b`](https://github.com/gabeklein/expressive/commit/95e960bba481040c41da957dad8550ab9fea8cfa) `BrowserRouter` no longer adds a history entry for the address already showing, as `Router` never did - a link to the current page, or `query.set` with the value it has, left Back with a step that did nothing. A `Link` whose `to` has a query or hash now has `match` and `active` by its path; it never matched before.

## 0.15.1

### Patch Changes

- [#1184](https://github.com/gabeklein/expressive/pull/1184) [`0ee27e1`](https://github.com/gabeklein/expressive/commit/0ee27e1e0ab68e9f565181625bef8300c80313d2) `NavLinks` inside a section with a `:param` links its pages to the param's value in the current URL. The links kept the literal `:id`, and led nowhere.
- Updated dependencies [[`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c)]:
  - @expressive/mvc@0.102.1

## 0.15.0

### Minor Changes

- [#1132](https://github.com/gabeklein/expressive/pull/1132) [`4dcb3e7`](https://github.com/gabeklein/expressive/commit/4dcb3e7a2d894e1f745618efa4e4a21d74518bc4) `NavLinks` puts each entry in an `<li>`, with the pages below it in the same one. Links sat straight in the `<ul>`, and a nested `<ul>` did too, which is invalid HTML.

  `Item` now gets the list of pages below it as `children`, as `Group` does. **Breaking**

  - An `Item` override renders `children`, or the pages below a page are hidden.
  - An `Item` or `Group` override puts its content in an `<li>` itself, as before, if its `List` is a `<ul>`.
  - A `List` override which is no list, such as a `<nav>`, overrides `Item` and `Group` too, without `<li>`.
  - CSS for `ul > a` or `ul > ul` no longer matches.

- [#1067](https://github.com/gabeklein/expressive/pull/1067) [`9dbaafb`](https://github.com/gabeklein/expressive/commit/9dbaafbfe62101252c0c1c93551392c997471ee2) Route params are plain values both ways. `route.match` gives each `:name` decoded, and `route.go({ name })` encodes it - `go({ id: "a/b" })` left the route, and `"a?b"` lost all after the `?`.

  Remove `decodeURIComponent` around a `match` value and `encodeURIComponent` around one given to `go`, or it runs twice. `match["*"]` stays as written in the URL, and so does a path string given to `go` or a link. `go` throws for an empty, `.` or `..` param, which a URL drops.

### Patch Changes

- [#1137](https://github.com/gabeklein/expressive/pull/1137) [`82bb2e3`](https://github.com/gabeklein/expressive/commit/82bb2e3933fa51407e306914f3e3f4263dc489d6) `Link` accepts the attributes of an anchor, such as `title`, `target` and `onMouseEnter`. Its published types left them out.

- [#1141](https://github.com/gabeklein/expressive/pull/1141) [`d233890`](https://github.com/gabeklein/expressive/commit/d233890b65892e8bb1a3d9e631a7e7155a076e87) A `Link` to its own route, `<Link to=".">`, or to a parent with `..`, is `active` there. `match` and `active` ignore a trailing slash, on the target and the current path alike.

- [#1091](https://github.com/gabeklein/expressive/pull/1091) [`de90b83`](https://github.com/gabeklein/expressive/commit/de90b830f87f5baa5b13901ef7c343b2bf85655c) `NavLinks` renders no empty list under a section whose routes it leaves out, nor a group with nothing to list, and shows `/` for a page at the root without a label, whose link was empty.

- [#1143](https://github.com/gabeklein/expressive/pull/1143) [`67784e9`](https://github.com/gabeklein/expressive/commit/67784e917ec995aa9b298cfeec855e191cf998bb) A `replace` right after a `go`, before it lands, no longer drops the history entry on screen. It takes the place of the pending one, so Back returns to the page the user was on.
- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`e6fbf95`](https://github.com/gabeklein/expressive/commit/e6fbf95366b88280e6a0fb8e3ec5805f54c3ee5e), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`874d597`](https://github.com/gabeklein/expressive/commit/874d597ee4c079b74fd9331d42dd81b07c344bc3), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e), [`2b9df30`](https://github.com/gabeklein/expressive/commit/2b9df3032e3072bdea952697589d5919079ab9d4), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`e1c36c8`](https://github.com/gabeklein/expressive/commit/e1c36c852552dba5e43c654ce59ec823b44e1140), [`58e40fc`](https://github.com/gabeklein/expressive/commit/58e40fcf5f1433fa83b976ab44b51bbf76d283f2), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0
  - @expressive/jsx@0.3.1

## 0.14.0

### Minor Changes

- [#939](https://github.com/gabeklein/expressive/pull/939) [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4) `@expressive/router` is now `@expressive/url`. Exports are unchanged: replace the dependency, and import from `@expressive/url` wherever you imported from `@expressive/router`. The old package gets no further releases.

### Patch Changes

- Updated dependencies [[`7f59cc6`](https://github.com/gabeklein/expressive/commit/7f59cc6a262b57676a7e887cf6ed774048d016a7), [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168), [`ec2e561`](https://github.com/gabeklein/expressive/commit/ec2e561b4e266935ccefa10febd640b6a003e659), [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22), [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1), [`301796f`](https://github.com/gabeklein/expressive/commit/301796f2251270ddacd4b893ca6d053ededf3acd), [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2), [`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f9b92f`](https://github.com/gabeklein/expressive/commit/1f9b92f02e8b30950f1de7af4038aaab7824c890), [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84), [`84a2c51`](https://github.com/gabeklein/expressive/commit/84a2c51daf8b88375dfbcd7e7de528830d0efac2), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/jsx@0.3.0
  - @expressive/mvc@0.101.0

## 0.13.1

### Patch Changes

- [#952](https://github.com/gabeklein/expressive/pull/952) [`113606a`](https://github.com/gabeklein/expressive/commit/113606a12b16d731f0043e17ecb9bfbc992ab176) `NavLinks` follows the declared order of routes when it changes, or one is added between others. A Route overriding `children` to leave a route out no longer blanks where a later one matches. In an `@expressive/dev` app, it renders a labelled folder without a page of its own through `Group`, not as a link.

- [#936](https://github.com/gabeklein/expressive/pull/936) [`9983d4b`](https://github.com/gabeklein/expressive/commit/9983d4b56ed6bf07127ab866dcc80e44fb001c0c) `NavLinks` lists each page once: a Route subclass rendered through `as` no longer adds a second level for its section once mounted, and an index page is left out where its section already links the same path, unless it has a label of its own.
- Updated dependencies [[`d89ec25`](https://github.com/gabeklein/expressive/commit/d89ec252a2ceaad6428603b2169a0136ecac0924), [`6152012`](https://github.com/gabeklein/expressive/commit/61520124f62f6206a6e615d887b15ad9f800fe6d)]:
  - @expressive/jsx@0.2.4

## 0.13.0

### Minor Changes

- [#928](https://github.com/gabeklein/expressive/pull/928) [`95a3a96`](https://github.com/gabeklein/expressive/commit/95a3a966a3dce49b7896a39d45b5aa878de9e7da) Rename `goto` to `go` on `Route` and `Router`. `Router.go` now takes an absolute path or a history delta, so `router.go('/posts')` and `router.go(-1)` share one method. `Route.go` hands a number to the router, does nothing given a falsy target, and no longer defaults to the route itself: write `route.go('.')` for that. `@expressive/dev`'s `Route.go` follows, an object still setting the route's own `[name]` param. The history move is now the protected `step(delta)`, so a `Router` subclass that overrode `go(delta)` overrides `step` instead. The router's `Redirect` now throws as it is made when its target is empty, where it was silently ignored - write `new Redirect('.')` for the catching Route.

### Patch Changes

- [#923](https://github.com/gabeklein/expressive/pull/923) [`aad9620`](https://github.com/gabeklein/expressive/commit/aad96203815f7da522b84bddd2ac6ea754526318) `Route#catch` may return `void`, and a `none` route matches below a param segment.
- Updated dependencies [[`f54a49f`](https://github.com/gabeklein/expressive/commit/f54a49f4019645d38b8598c084db2d58506144d5), [`1ae12b4`](https://github.com/gabeklein/expressive/commit/1ae12b4c622f19ddd9a51b6482268bf306858b3a)]:
  - @expressive/jsx@0.2.2

## 0.12.1

### Patch Changes

- Updated dependencies [[`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d)]:
  - @expressive/mvc@0.100.0
  - @expressive/jsx@0.2.1

## 0.12.0

### Minor Changes

- [#761](https://github.com/gabeklein/expressive/pull/761) [`05ccee0`](https://github.com/gabeklein/expressive/commit/05ccee0cf21c619febd5a77f2031d60f32c8891e) `NavLinks` lists routes declared after it on its first render, so a sidebar ahead of the page is complete in server-rendered and prerendered HTML instead of an empty list. A scope with content of its own is always listed as a link.

  `Group` receives `active`.

  Breaking: `Item` and `Group` receive the route's `path`, `label` and `meta` as props instead of a live `route` - read `props.path` where overrides read `props.route.path`. Whether a route lists as a page link or a group, and whether it is skipped, follows its JSX props and a `render()` override, as matching does, and no longer changes with class fields or values assigned at runtime; pass `as` as a prop or override `render()` instead of assigning `as` in a field or `new()`. Routes with a function `redirect` are now listed; `none` and string redirects are skipped, and now `:param` routes (with their children) and catch-alls, which listed as literal paths like `/blog/:slug`. `branch()` is now private.

### Patch Changes

- [#826](https://github.com/gabeklein/expressive/pull/826) [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b) An index route and a catch-all beside it no longer both render at the index's path - the first declared wins, as for other siblings, so a catch-all declared before an index shadows it.
- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ba113f9`](https://github.com/gabeklein/expressive/commit/ba113f951931008f238def9b2e453da09858e5b1), [`bf26bec`](https://github.com/gabeklein/expressive/commit/bf26bec88c7461567296551a498bb15247a4545d), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c)]:
  - @expressive/mvc@0.99.0
  - @expressive/jsx@0.2.0

## 0.11.0

### Minor Changes

- [#837](https://github.com/gabeklein/expressive/pull/837) [`65b13a0`](https://github.com/gabeklein/expressive/commit/65b13a0a7319b9dd1e67b53e255a07f0fbc7820e) `Redirect` is now an error, and the `<Redirect>` component is gone. Throw it while rendering or from a Component's `new()` - sync or async - and the nearest `Route` catches it and navigates to its `to`. The decision becomes a value the router acts on, so a tree rendered under a held navigation no longer navigates as a side effect of mounting.

  History is replaced on a cold load and pushed during in-app navigation, so Back still reaches the page the user came from. A `redirect` prop verdict follows the same rule (it always replaced before) and navigates once per verdict.

  Every `Route` is now a `catch` boundary: it handles `Redirect` and passes any other error to the next boundary up. A `Route` subclass overriding `catch` returns `super.catch(error)` for what it doesn't handle. On dom, an error with no boundary above its Route now surfaces as an unhandled rejection rather than a throw from `render()`. On React, `createRoot`'s default `onCaughtError` logs each caught `Redirect` - pass one that skips it.

  A redirect caught before the previous one lands passes on as an error, so a redirect loop fails instead of spinning.

  Migrating:

  - `<Redirect to="/x" />` → `throw new Redirect("/x")`
  - `<Redirect when={x} to="/x" />` → `if (x) throw new Redirect("/x")`
  - `replace` → dropped; replacing follows the cold-load rule above
  - in an event handler or effect → `Route.get().goto("/x")`

### Patch Changes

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

- [#855](https://github.com/gabeklein/expressive/pull/855) [`1b9ca5e`](https://github.com/gabeklein/expressive/commit/1b9ca5e831c2e22f9f848a4d4840957640bf92de) A `Redirect` thrown while rendering during a pushed in-app navigation keeps the current screen until its target is ready, instead of flashing the Route `fallback` - on `@expressive/dom` and on React 18+ with a concurrent root. Preact, older React, cold loads and replacing navigations still show the fallback. A `Redirect` from a second copy of the router is now recognized too.

- [#877](https://github.com/gabeklein/expressive/pull/877) [`b11932a`](https://github.com/gabeklein/expressive/commit/b11932a1c29ecfdb41a74f7418547ceb8675a48b) A Route rendered in its parent Route's `catch` or loading fallback no longer counts as that parent's child. A fallback holding `<Route to="*">` over a throwing or suspending `none` sibling used to re-render forever; the fallback Route still matches against the parent's path, so its page renders.

  A redirect thrown after a page suspends during a held navigation keeps the current screen when a function wrapper, a `<Component for>` or an `as` layout sits between the Route and the page - each blanked it before.

- [#859](https://github.com/gabeklein/expressive/pull/859) [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393) A `redirect` guard sending its route to another value of its own param - `/room/old` to `/room/1` - renders the target instead of a blank page.
- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`1b9ca5e`](https://github.com/gabeklein/expressive/commit/1b9ca5e831c2e22f9f848a4d4840957640bf92de), [`b11932a`](https://github.com/gabeklein/expressive/commit/b11932a1c29ecfdb41a74f7418547ceb8675a48b), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0
  - @expressive/jsx@0.1.0

## 0.10.7

### Patch Changes

- [#763](https://github.com/gabeklein/expressive/pull/763) [`b8fdacf`](https://github.com/gabeklein/expressive/commit/b8fdacf549835549513a899c49aee6122a494256) Resolve and normalize urls against a multi-letter placeholder scheme. Chromium on Windows reads a one-letter scheme as a drive letter, which leaked an `X:/` segment into resolved paths and broke navigation.
- Updated dependencies [[`340759c`](https://github.com/gabeklein/expressive/commit/340759c8fa3a4b2b6b759e9082f8a731ee338ac2)]:
  - @expressive/mvc@0.97.0

## 0.10.6

### Patch Changes

- Updated dependencies [[`cf2e10b`](https://github.com/gabeklein/expressive/commit/cf2e10bb021364721007bf1102c76a53e8c67f25), [`0360067`](https://github.com/gabeklein/expressive/commit/0360067d50ff09d1cd72efdd5b3ee456151bfdd3), [`6711fd8`](https://github.com/gabeklein/expressive/commit/6711fd88de99b43fbb273fa0c78ebf6c6da7b414)]:
  - @expressive/mvc@0.96.0

## 0.10.5

### Patch Changes

- Updated dependencies [[`b968a6d`](https://github.com/gabeklein/expressive/commit/b968a6d4eac9a3f2b4de09f77ca13941b9ac8294), [`829ff1c`](https://github.com/gabeklein/expressive/commit/829ff1ca06cab12636cd64c25f11805e67f09b4e)]:
  - @expressive/mvc@0.95.0

## 0.10.4

### Patch Changes

- [#680](https://github.com/gabeklein/expressive/pull/680) [`9923150`](https://github.com/gabeklein/expressive/commit/9923150a93702b7e6bfb326af29889670b3f5f59) A Route subclass given as a catch-all Route's `as` now matches the paths below it and reads the rest as `match['*']`. It used to match only the catch-all's own path.
- Updated dependencies [[`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0)]:
  - @expressive/mvc@0.94.3

## 0.10.3

### Patch Changes

- [#651](https://github.com/gabeklein/expressive/pull/651) [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e) Ship each package's agent skill in the package, at `skills/expressive-<pkg>/SKILL.md`, so the docs an agent reads match the installed version. `npx skills experimental_sync` links them into `.claude/skills/` and `.agents/skills/`; `expressive-mvc` holds the core, and each package's skill links its siblings as installed side by side. On expressive.dev the skills move to `/llm/expressive-<pkg>/`, with the old `/llm/` paths redirecting.

- [#676](https://github.com/gabeklein/expressive/pull/676) [`a8659ff`](https://github.com/gabeklein/expressive/commit/a8659ffa58dcdf836d01e104b8a2c1ef17b574f0) JSDoc on router's `Route.to`, `goto` and `resolve`, `Router.goto`, `Redirect` and `Link`, and on inspect's `attach`, `detach`, `get`, `set`, `call`, `label`, `journal.record`, the registry reads and the Node `handle`.

- [#672](https://github.com/gabeklein/expressive/pull/672) [`f0e6e70`](https://github.com/gabeklein/expressive/commit/f0e6e7033237aef547d4088e69df1ced13e6880b) Skill corrections: inspect's `caught` kinds and `site`, rpc's `Redirect` status, router's guard rejection and `Redirect` timing, dom's status, dev's hand-written Vite config needing `inspect()`, and steps linking the mvc skill.
- Updated dependencies [[`5fec34c`](https://github.com/gabeklein/expressive/commit/5fec34c05a268718f4dec2bdafd13de22264821c), [`11e3c48`](https://github.com/gabeklein/expressive/commit/11e3c48fbb1f27e80128a5209c5ad2ff099ddd64), [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e)]:
  - @expressive/mvc@0.94.2

## 0.10.2

### Patch Changes

- [#624](https://github.com/gabeklein/expressive-mvc/pull/624) [`3e9a156`](https://github.com/gabeklein/expressive-mvc/commit/3e9a1560719474908ed873d7883dc002b072e387) A function `redirect` guard that rejects now reaches the Route's `catch` after an in-app navigation, instead of leaving the current page held with the error dropped.
- Updated dependencies [[`72f0d74`](https://github.com/gabeklein/expressive-mvc/commit/72f0d742007dfd23b9103b314a9367319de50f7b)]:
  - @expressive/mvc@0.94.1

## 0.10.1

### Patch Changes

- Updated dependencies [[`0eba921`](https://github.com/gabeklein/expressive-mvc/commit/0eba921db3ef0f10fda222b42ef270c8de0cb781)]:
  - @expressive/mvc@0.94.0

## 0.10.0

### Minor Changes

- [#578](https://github.com/gabeklein/expressive-mvc/pull/578) [`a183961`](https://github.com/gabeklein/expressive-mvc/commit/a183961f28b4124049700fb9e2442723fe3ec7ab) Remove `static global` and the `Model.Global` type. An instance no longer registers itself into `Context.root`; own shared state from a render-less `Global` Component mounted at the app's top - readers still call `Session.get()` - or add an instance to root explicitly - `X.new(Context.root)` removes the entry when it is destroyed. A class that still declares `static global` throws on construction, naming the class. Root's implicit-add eviction goes with it - root now resolves like any other context.

  `Router` and `BrowserRouter` no longer declare `global`, so a top-level `BrowserRouter.new()` is no longer found by every `Route`; mount `<BrowserRouter>` at the app's root, or add it to root explicitly. Inspect counts any instance held in root as claimed.

### Patch Changes

- Updated dependencies [[`c2a6b40`](https://github.com/gabeklein/expressive-mvc/commit/c2a6b4064fac8000e0cb7b0212d02345a87f6621), [`bdee9a1`](https://github.com/gabeklein/expressive-mvc/commit/bdee9a1715f9b080e9376022237b3a56a8b7cc12), [`d37a20d`](https://github.com/gabeklein/expressive-mvc/commit/d37a20d917767705c18b445c036ab74f432bd3e7), [`1c2c81f`](https://github.com/gabeklein/expressive-mvc/commit/1c2c81fc43b437b55797e91043245d95b1662aa7), [`776243b`](https://github.com/gabeklein/expressive-mvc/commit/776243b0ce94bd7b4b81d4ad1a290d33abe4b8bb), [`ac2cd5c`](https://github.com/gabeklein/expressive-mvc/commit/ac2cd5caca0ad91777fb23d038bfbec67e88ea93), [`a183961`](https://github.com/gabeklein/expressive-mvc/commit/a183961f28b4124049700fb9e2442723fe3ec7ab), [`4d0c270`](https://github.com/gabeklein/expressive-mvc/commit/4d0c270b0914ba39e5f8b549fac962d9be5aff87), [`1c2c81f`](https://github.com/gabeklein/expressive-mvc/commit/1c2c81fc43b437b55797e91043245d95b1662aa7), [`245e59a`](https://github.com/gabeklein/expressive-mvc/commit/245e59ac0f0ac0b33e586219e6ee188a5d7cbe07)]:
  - @expressive/mvc@0.93.0

## 0.9.6

### Patch Changes

- Updated dependencies [[`3cefd2d`](https://github.com/gabeklein/expressive-mvc/commit/3cefd2d95f3e6a344b7f2d4c82d03ae2dd89b55f), [`c052455`](https://github.com/gabeklein/expressive-mvc/commit/c0524556b85ad598b2f6db774b639627b61cb337)]:
  - @expressive/mvc@0.92.0

## 0.9.5

### Patch Changes

- Updated dependencies [[`2bef0ed`](https://github.com/gabeklein/expressive-mvc/commit/2bef0ed387aa4060725644a90d1def7221117810), [`5e6689c`](https://github.com/gabeklein/expressive-mvc/commit/5e6689c8c18ec34323fccd881552e76b4354d11e), [`a55605b`](https://github.com/gabeklein/expressive-mvc/commit/a55605b2439078b2694abc2ac9361ca30fa2e119), [`aeb0787`](https://github.com/gabeklein/expressive-mvc/commit/aeb07871c5cfe30df9fd945f6c5f2c2832d94168), [`f5fc45a`](https://github.com/gabeklein/expressive-mvc/commit/f5fc45ae6105876438b3c17a87f1da2546fe0d63)]:
  - @expressive/mvc@0.91.0

## 0.9.4

### Patch Changes

- Updated dependencies [[`d0b9cf6`](https://github.com/gabeklein/expressive-mvc/commit/d0b9cf6a29916f5db4c9eca23668c208540f9923)]:
  - @expressive/mvc@0.90.0

## 0.9.3

### Patch Changes

- [#528](https://github.com/gabeklein/expressive-mvc/pull/528) [`e37e87d`](https://github.com/gabeklein/expressive-mvc/commit/e37e87d8883eeec5e9477a18a52fe6103ccced87) Render composition is removed. A subclass `render()` now replaces its base's like any method override, on `Component` and on a rendered `State`, in every host. To keep a base's chrome around subclass content, render a subcomponent the subclass overrides (`<this.Body />`), or call `super.render(props)` from the override to wrap the base. `compose` is no longer exported from `@expressive/mvc/jsx-runtime`.

  Migration: a subclass `render()` that relied on being wrapped by its base's render moves to a subcomponent the base renders; a base that read the subclass output from `props.children` renders that subcomponent instead.

  `Route` keeps its behavior: a subclass `render()` is still the route's page, gated on match, guards and redirects, and run only when matched. `super.render()` inside it places the default content (`as` around `children`). A `Link` subclass `render()` still replaces the anchor.

- [#517](https://github.com/gabeklein/expressive-mvc/pull/517) [`2198ffc`](https://github.com/gabeklein/expressive-mvc/commit/2198ffc2f338f90d3c5e40ad5b3c6a6394555350) `BrowserRouter` instances share one `history.pushState` / `replaceState` patch, removed with the last of them. Previously each wrapped the current methods and restored its own capture on teardown, so destroying a router other than the most recent dropped the live router's wrapper - it then missed external `pushState` and `replaceState` calls.
- Updated dependencies [[`7b2e8a1`](https://github.com/gabeklein/expressive-mvc/commit/7b2e8a11030000ce005a7681b11047c9b75cda76), [`d194d33`](https://github.com/gabeklein/expressive-mvc/commit/d194d33695e39b133d8a3284819713b6460baeaa), [`e37e87d`](https://github.com/gabeklein/expressive-mvc/commit/e37e87d8883eeec5e9477a18a52fe6103ccced87), [`94ec898`](https://github.com/gabeklein/expressive-mvc/commit/94ec8987c8030a2acd19bde38075877869d1599a), [`f503478`](https://github.com/gabeklein/expressive-mvc/commit/f503478d7a3bbb851c8aba3c9303a8899bfe658e)]:
  - @expressive/mvc@0.89.0

## 0.9.2

### Patch Changes

- [#441](https://github.com/gabeklein/expressive-mvc/pull/441) [`397c212`](https://github.com/gabeklein/expressive-mvc/commit/397c212d7df9b23b9fe153ce76fb5ad7ce9543bc) **Breaking:** `@expressive/mvc/runtime` is removed. Host seams (`host`, `HostRuntime`, `Host`, `childrenOf`, `isElement`, `typeOf`, `propsOf`) move to `@expressive/mvc/jsx-runtime` beside the transform contract (`jsx`, `jsxs`, `jsxDEV`, `Fragment`, `JSX`); class HMR moves to its own subpath, `@expressive/mvc/hot`, exporting `accept` and `replaced`.

  - Host seam imports from `@expressive/mvc/runtime` → `@expressive/mvc/jsx-runtime`.
  - `import { hot } from '@expressive/mvc/runtime'` → `import * as hot from '@expressive/mvc/hot'`.
  - `declare module '@expressive/mvc/runtime'` augmentations of `Host` → `declare module '@expressive/mvc/jsx-runtime'`.

  Adapters, router, inspect, and the Vite plugins import the new path.

- [#484](https://github.com/gabeklein/expressive-mvc/pull/484) [`a9b54a8`](https://github.com/gabeklein/expressive-mvc/commit/a9b54a8ff3dc30a4e35c94dbd17e31369c902bd3) `Link.Props` drops the anchor's `is` and `key` attributes, which clashed with the Component `is` callback and `key`, so a `Link.Props` value spreads onto `<Link>`.
- Updated dependencies [[`f6d9d81`](https://github.com/gabeklein/expressive-mvc/commit/f6d9d81951916e216c5ded575a93eb8c11389a5e), [`606bd37`](https://github.com/gabeklein/expressive-mvc/commit/606bd3701546e99719628815e88c34ceb2d94978), [`29d1a48`](https://github.com/gabeklein/expressive-mvc/commit/29d1a481d4d58a85c46bf67ac2656f61bef95061), [`d816f89`](https://github.com/gabeklein/expressive-mvc/commit/d816f896d9a89060aca394ec1d41f6bcf11010a2), [`13b9fd5`](https://github.com/gabeklein/expressive-mvc/commit/13b9fd55b57fb701957ef1085598b7f5f6db627d), [`d804a68`](https://github.com/gabeklein/expressive-mvc/commit/d804a68e987b5e8914e99aaebc7dcae3cc858df1), [`bf7da4a`](https://github.com/gabeklein/expressive-mvc/commit/bf7da4a6356ff8224b9d5f8127ff7a5217e4b714), [`f6d9d81`](https://github.com/gabeklein/expressive-mvc/commit/f6d9d81951916e216c5ded575a93eb8c11389a5e), [`b4ca589`](https://github.com/gabeklein/expressive-mvc/commit/b4ca589a276bcd37bdbdcf6405efe0bd42179105), [`0863b57`](https://github.com/gabeklein/expressive-mvc/commit/0863b572541950346ec90e439d25c6bb3a402f35), [`5735f12`](https://github.com/gabeklein/expressive-mvc/commit/5735f124bea800a3e87835e41dd99f10c468da03), [`5fa6a0e`](https://github.com/gabeklein/expressive-mvc/commit/5fa6a0e6fa69a7afde9c02caa3f8bcf3367d5dbe), [`397c212`](https://github.com/gabeklein/expressive-mvc/commit/397c212d7df9b23b9fe153ce76fb5ad7ce9543bc), [`6993e16`](https://github.com/gabeklein/expressive-mvc/commit/6993e166a5b355790c6fbdae9d3b2674dcf86dd2), [`6b6498c`](https://github.com/gabeklein/expressive-mvc/commit/6b6498c334402e17a89951f4b82a8a689e361dc4), [`3390c35`](https://github.com/gabeklein/expressive-mvc/commit/3390c35059ee5290fb4c1a050b2bfd1fd0305065)]:
  - @expressive/mvc@0.88.0

## 0.9.1

### Patch Changes

- Updated dependencies [[`a450c4f`](https://github.com/gabeklein/expressive-mvc/commit/a450c4f494b4fef28821c8d6382c5532886a8716), [`66abbfb`](https://github.com/gabeklein/expressive-mvc/commit/66abbfbc6034af1be394aabc82f4bb3f9989a855), [`724b803`](https://github.com/gabeklein/expressive-mvc/commit/724b80351261a899f57f1ee2d9b1a67f16f07d0e)]:
  - @expressive/mvc@0.87.0

## 0.9.0

### Minor Changes

- [#394](https://github.com/gabeklein/expressive-mvc/pull/394) [`451911b`](https://github.com/gabeklein/expressive-mvc/commit/451911bcf19a1117cf0bd399669a7e1af6b60129) Declare `@expressive/mvc` as a peer dependency rather than a direct one. The adapters need the matching `@expressive/mvc` minor - upgrade them together; a pinned older `@expressive/mvc` beside a newer adapter fails at install. A caret range on a 0.x version resolves to a narrow window, so an app installing `@expressive/mvc` itself could end up with a second copy - two `State` classes, two context registries, and `instanceof` failing across the boundary. As a peer there is exactly one resolution, and a mismatch surfaces at install rather than silently at runtime.

  Core re-exports from `@expressive/react` and `@expressive/preact` are now marked `@deprecated`, along with the default export of `State` in all three packages. Import `{ State }`, `Component` and instructions from `@expressive/mvc`; take `Provider` and `Consumer` from the adapter, and import the adapter once from an entry module so it registers. Nothing is removed yet - the default alias in particular hides adapter-augmented `State.*` types, so the named import is the correct one regardless.

### Patch Changes

- [#410](https://github.com/gabeklein/expressive-mvc/pull/410) [`2a157a7`](https://github.com/gabeklein/expressive-mvc/commit/2a157a7d04b96bfbb944f394c84e88e40d2f0a74) Published types no longer import the unexported `@expressive/mvc/state` subpath, so projects with `skipLibCheck: false` type-check, and `Router.global` no longer resolves to `any`.
- Updated dependencies [[`522606a`](https://github.com/gabeklein/expressive-mvc/commit/522606a7c64453cc38ebdcceab4c741a63c2a6b3), [`2d9f0aa`](https://github.com/gabeklein/expressive-mvc/commit/2d9f0aad304397024ae7879b7126e26d0a93afe6), [`451911b`](https://github.com/gabeklein/expressive-mvc/commit/451911bcf19a1117cf0bd399669a7e1af6b60129), [`99dc2e9`](https://github.com/gabeklein/expressive-mvc/commit/99dc2e9bb182dbde2ac043ff645419cfe72530d9), [`3ce41fb`](https://github.com/gabeklein/expressive-mvc/commit/3ce41fbf5c24434dd7c44484593a4ee766a221ae)]:
  - @expressive/mvc@0.86.0

## 0.8.0

### Minor Changes

- [#359](https://github.com/gabeklein/expressive-mvc/pull/359) [`d0f6397`](https://github.com/gabeklein/expressive-mvc/commit/d0f63976b2c4b3bfe10aca9041e98c96fe9b8274) Add reactive fragment state through `Router.hash`, preserving fragments across
  navigation, history, relative links, query changes, and browser synchronization.
  Fragment navigation does not scroll or focus an element automatically.

- [#360](https://github.com/gabeklein/expressive-mvc/pull/360) [`3e19606`](https://github.com/gabeklein/expressive-mvc/commit/3e196069b7a1a96f620819f6b1b44a692721f018) Add arbitrary history traversal through `Router.go(delta)`, retain `back()` as
  its common convenience, and remove `forward()`. Memory history storage is now a
  protected implementation detail.

- [#349](https://github.com/gabeklein/expressive-mvc/pull/349) [`6026bf3`](https://github.com/gabeklein/expressive-mvc/commit/6026bf35d3255b24ac8cb5157a2f0135e3f9ff9e) Navigation now commits through `Router.navigate`, which applies it with `pending()`, so moving to a page that is not ready yet holds the current screen until it is, rather than flashing the route's `fallback`. Cold load still falls back.

  For in-app navigation, `BrowserRouter` now writes the address once the navigation is on screen rather than on click. Pushing on click left the address describing a page nobody had seen, so a Back press during the wait returned to what was already displayed and history collected entries for unseen pages. Browser-driven navigation (`popstate` or an external History API call) necessarily changes the address first, then settles the matching screen.

  Direct `query.set`, `delete`, and `clear` writes use the same navigation path. Overlapping navigation is latest-wins: a superseded navigation cannot later change history or clear the active navigation's status.

  `Router.navigating` reports a navigation which has yet to appear - drive progress bars, `aria-busy`, disabled controls from it. Read it beside the outgoing screen or in a wrapper around it, never inside the page itself, which would render that page urgently against the new path and forfeit the hold.

  Reporting works whether the router is rendered (`<BrowserRouter>...</BrowserRouter>`) or only provided - settlement comes from the subscribers a navigation touched, not from a hook mounted in the tree.

  Override `navigate(work)` to stage the swap differently - `work` applies the navigation and must run. Status and latest-wins settlement wrap that seam, so an override need not call `super`. Every navigation routes through one protected `next()` seam, so `BrowserRouter` overrides only that rather than `goto`.

- [#363](https://github.com/gabeklein/expressive-mvc/pull/363) [`ea80c1a`](https://github.com/gabeklein/expressive-mvc/commit/ea80c1a28416c6ee49b39a4e2e870390240e9915) Rename the scoped no-match `Route` prop from `default` to `none`. Replace
  `<Route default ...>` with `<Route none ...>`; matching and force-404 behavior
  are unchanged.

### Patch Changes

- [#358](https://github.com/gabeklein/expressive-mvc/pull/358) [`b8a106b`](https://github.com/gabeklein/expressive-mvc/commit/b8a106b5f252563f9b15324a0e5ef6d6e609305c) `Link` now leaves non-`_self` targets and downloads to the browser instead of
  hijacking their plain left-clicks for SPA navigation.

- [#357](https://github.com/gabeklein/expressive-mvc/pull/357) [`3b33a40`](https://github.com/gabeklein/expressive-mvc/commit/3b33a40ba6b660ed690a5181e8a79c6ed1b21a74) `Link` now preserves external targets and leaves their clicks to the browser.
  Scheme-bearing and protocol-relative URLs no longer collapse to the app root or
  enter SPA navigation.

- [#361](https://github.com/gabeklein/expressive-mvc/pull/361) [`1a60798`](https://github.com/gabeklein/expressive-mvc/commit/1a607980088451d913f789792c12427eeadcb5cb) Routes under a nested Router no longer inherit the base path of an outer Route.

- [#356](https://github.com/gabeklein/expressive-mvc/pull/356) [`5d41ee6`](https://github.com/gabeklein/expressive-mvc/commit/5d41ee699180c8f4978ab0c061ddb13c55383efd) Relative route navigation now preserves its query string. `Route.resolve`,
  `Route.goto`, and `Link` no longer turn a target such as
  `./edit?tab=history` into `/edit`.

- [#369](https://github.com/gabeklein/expressive-mvc/pull/369) [`e4422a3`](https://github.com/gabeklein/expressive-mvc/commit/e4422a378a476d89ef7b3bcd1f2c82e4b832aa1d) Re-run a function `redirect` guard when the route's own params change. Navigating `/vault/a` -> `/vault/b` on `vault/:doc` previously reused the first document's verdict; navigation below the route still reuses it.

- [#369](https://github.com/gabeklein/expressive-mvc/pull/369) [`e4422a3`](https://github.com/gabeklein/expressive-mvc/commit/e4422a378a476d89ef7b3bcd1f2c82e4b832aa1d) Fix the app-level `none` Route also rendering when navigation enters a section that ceded its layout slot on the previous screen.
- Updated dependencies [[`94e741a`](https://github.com/gabeklein/expressive-mvc/commit/94e741a9eace7979b02bd0dda54c9037385c02d8), [`43febba`](https://github.com/gabeklein/expressive-mvc/commit/43febbab17359b099554dfb1a561cf3e463237d5), [`bfdf4ea`](https://github.com/gabeklein/expressive-mvc/commit/bfdf4eaf3cb06ccd8fbdb3d5813a6e45d2d39e53), [`397dae7`](https://github.com/gabeklein/expressive-mvc/commit/397dae7060d9f9ad0ecb657b492b844a1d77b0de), [`d0ea0ed`](https://github.com/gabeklein/expressive-mvc/commit/d0ea0ed4a91db45dd8dd3173975d8cd8d1b87826)]:
  - @expressive/mvc@0.85.0

## 0.7.1

### Patch Changes

- [#324](https://github.com/gabeklein/expressive-mvc/pull/324) [`ae97d53`](https://github.com/gabeklein/expressive-mvc/commit/ae97d531e7f1988d9d0e6956db4485505f03c398) A `State` stored by an owning writer is now adopted regardless of how it arrives, not only by direct assignment at define time. A child produced by a `set()` factory, or assigned to a property which started empty - including a `Component` prop - is parented, registered in its owner's context, activated, and destroyed with its owner.

  Ownership still follows freshness: an already-active `State` is registered as a guest and outlives the property, matching `map()`. Values a state only reads - a getter, a computed, or a type resolved from context by `get(Type)` - are not adopted; reading a reference does not confer ownership.

  Fixes the `Route.router` fallback in `@expressive/router`, where a `Router` constructed for a route with none in context was never activated.

- Updated dependencies [[`ae97d53`](https://github.com/gabeklein/expressive-mvc/commit/ae97d531e7f1988d9d0e6956db4485505f03c398), [`37ef4e9`](https://github.com/gabeklein/expressive-mvc/commit/37ef4e95ae19285ca902bafdccdbe9bd6304176a), [`0bdb45f`](https://github.com/gabeklein/expressive-mvc/commit/0bdb45f294f77970569747262bae4fd8bbc35071), [`6b34ad5`](https://github.com/gabeklein/expressive-mvc/commit/6b34ad5d967f3aa678cf47820140a6e81fb5f3e2), [`968f596`](https://github.com/gabeklein/expressive-mvc/commit/968f596f217d39b78b2568b4171a96d110b493f9), [`968f596`](https://github.com/gabeklein/expressive-mvc/commit/968f596f217d39b78b2568b4171a96d110b493f9), [`1ff6c32`](https://github.com/gabeklein/expressive-mvc/commit/1ff6c32b0b4dd44a21d32f6231671e15be21a6f4), [`968f596`](https://github.com/gabeklein/expressive-mvc/commit/968f596f217d39b78b2568b4171a96d110b493f9), [`6c9a626`](https://github.com/gabeklein/expressive-mvc/commit/6c9a62612d34b3dc460676cf788723e72c1cd493), [`519c800`](https://github.com/gabeklein/expressive-mvc/commit/519c8003e6a1cefdad4bb025b11d1d1a3717d4e7), [`139e338`](https://github.com/gabeklein/expressive-mvc/commit/139e3388a9375b4159ec520cfeca34c98f10784d)]:
  - @expressive/mvc@0.84.0

## 0.7.0

### Minor Changes

- [#302](https://github.com/gabeklein/expressive-mvc/pull/302) [`3d0032a`](https://github.com/gabeklein/expressive-mvc/commit/3d0032afaec35f22010680d8c788608f5968cd8c) A section `default` now answers wherever the section is declared. Previously the lexical gate behind sibling `as`-arbitration ignored a scope's own `default`, while the same scope's `matched` counted it - so a section holding a 404 lost its slot whenever it competed with another `as`-bearing sibling (an index route, a second layout), rendering nothing at all, and an outer layout dropped its chrome when an inner section's default caught the path. Both verdicts now come from one predicate: a scope claims a path via a descendant match, or via its own `default`, which catches anything under the scope's path.

  **Breaking:** a scope holding a section 404 now owns everything under its path, per the usual first-match declaration order - and because a later sibling declared under it is statically dead, the router **throws** on that shape rather than leaving the route silently unreachable. A flat `<Route to="docs/team/roster">` declared after a `docs` section that owns a `default` was reachable before; it now raises `Route "/docs/team/roster" is unreachable` - move it above the section (or into it) to restore it.

### Patch Changes

- Updated dependencies [[`25071c7`](https://github.com/gabeklein/expressive-mvc/commit/25071c7d4cd6e57db154a4430ec4f6228a8f2c56), [`3407792`](https://github.com/gabeklein/expressive-mvc/commit/3407792584f2fe07e72777041951e3ab7aad5c8d), [`a4d2011`](https://github.com/gabeklein/expressive-mvc/commit/a4d201152319d845c3df29d9b9769dd864ebcc74), [`9f75bf2`](https://github.com/gabeklein/expressive-mvc/commit/9f75bf2d086a176581815c26940d2647349f728c)]:
  - @expressive/mvc@0.83.1

## 0.6.3

### Patch Changes

- Updated dependencies [[`1070ef9`](https://github.com/gabeklein/expressive-mvc/commit/1070ef9246bed552c63196fcb21037bb2108dfd7), [`5ade5bd`](https://github.com/gabeklein/expressive-mvc/commit/5ade5bd5bb9c1e25db182f472fd8749b42c053aa)]:
  - @expressive/mvc@0.83.0

## 0.6.2

### Patch Changes

- [#282](https://github.com/gabeklein/expressive-mvc/pull/282) [`2820e96`](https://github.com/gabeklein/expressive-mvc/commit/2820e964c3a0700e2b092276f0c6ebe236d8c48f) Packaging hygiene: drop the `react` peer dependency and declare `sideEffects: false`.

  The router is host-agnostic - its runtime imports are `@expressive/mvc` entries only, so nothing here requires React itself. The hard peer range (`>=16.8.0 <20.0.0`) produced unmet-peer warnings for non-React hosts and belongs to the adapter, which already declares React as an optional peer. Installing under React is unchanged: the adapter's own peering still applies.

  `sideEffects: false` lets bundlers tree-shake the package like `@expressive/mvc`; no module runs anything at import time. Also aligns publish metadata with sibling packages (`publishConfig.access`) and removes a vestigial npm-based `preversion` script - releases run through changesets CI.

## 0.6.1

### Patch Changes

- [#251](https://github.com/gabeklein/expressive-mvc/pull/251) [`a89bf57`](https://github.com/gabeklein/expressive-mvc/commit/a89bf570e6136b0aaa1783b8f4b181ecb29b392e) Construct `BrowserRouter` safely during server render.

  `BrowserRouter` read `window.location.pathname` in a class-field initializer and bound `window`/`history` in `new()`, both of which run at construction - so activating one during `renderToString` threw `ReferenceError: window is not defined`.

  The field now falls back to `'/'` when there is no `window`, and `new()` skips its browser binding on the server. A `BrowserRouter` activated during server render is inert at `'/'`; provide a `Router` per-request (e.g. via `<Provider>`) to render a request's actual path.

- [#251](https://github.com/gabeklein/expressive-mvc/pull/251) [`a89bf57`](https://github.com/gabeklein/expressive-mvc/commit/a89bf570e6136b0aaa1783b8f4b181ecb29b392e) Make root (global) registration opt-in via `static global`.

  Previously any `State.new()` activated outside a Provider registered itself into the process-global root context, becoming resolvable via `get()` from anywhere. This made an accidental global easy to create — a forgotten `<Provider>` would silently land a per-request instance in the shared root, where it persists for the life of the process and (during server render) is shared across every request.

  **Breaking:** a State now registers to the root context only when it declares `static readonly global = true`. Without it, a context-less instance is still fully functional but private — not resolvable via `get()` from elsewhere, and never shared across server-render requests. A private instance can still _read_ declared globals through the root fallback; it simply isn't one. Scope request state with `<Provider>`, or declare a global for a genuine process-wide singleton (e.g. a router, keyboard, or `localStorage` adapter).

  `global` is `readonly` and typed `State.Global` — a boolean, or a resolver `(self) => boolean` evaluated at activation (after props apply) to decide membership per instance or environment (e.g. `() => typeof window !== 'undefined'`). It is declared per class: a subclass that would be global purely by _inheriting_ a `true` **throws on activation** unless it re-declares (`true` to keep it, `false` to opt out), so a global never propagates silently. A bare-literal `false` additionally locks the subtree at compile time — TypeScript rejects a descendant `= true` — a best-effort vendor lockout that a resolver or wide cast can still override. Using a global class inside a `<Provider>` scopes it to that context and never touches the root, so a process-wide default (e.g. `BrowserRouter`) can still be provided per-request.

  A declared global is intentional and long-lived — process-wide, mutable, and shared across requests, including on the server. Keep request-specific data out of it: scope that with a `<Provider>` instead. A non-global that a consumer expects to inject but that was never provided still throws the usual `Could not find <State> in context`, so a missing Provider surfaces at the point of use.

  `@expressive/router`'s `Router` and `BrowserRouter` declare `static readonly global = () => typeof window !== 'undefined'` — a client-side singleton, but _not_ a shared global during server render, so a per-request `path`/`query` can't bleed across requests. Provide a `Router` per-request (via `<Provider>`) to render a specific path on the server.

- Updated dependencies [[`366ef98`](https://github.com/gabeklein/expressive-mvc/commit/366ef9820c3105de5a6623589a8723e8fe2142a2), [`a89bf57`](https://github.com/gabeklein/expressive-mvc/commit/a89bf570e6136b0aaa1783b8f4b181ecb29b392e)]:
  - @expressive/mvc@0.82.0

## 0.6.0

### Minor Changes

- [#257](https://github.com/gabeklein/expressive-mvc/pull/257) [`9d95ba3`](https://github.com/gabeklein/expressive-mvc/commit/9d95ba33f4ffc82648b38c3f0a617f0ba55eb641) **Breaking:** `Router.query` (and the `Route.query` facade) is now a reactive `map` (`map.Insert<string, string>`) rather than a proxied record. Read a param with `query.get('foo')`, write with `query.set('foo', value)`, and remove with `query.delete('foo')` - each write still navigates by pushing a history entry, exactly as before. Reading a key subscribes to just that param, and URL-driven changes reconcile the same map in place.

  Migration: replace property access (`query.foo`, `query.foo = x`, `delete query.foo`) with the map methods above. The per-key `declare query: { ... }` narrowing is removed - a `map` cannot carry an object-shaped key type; `query` is uniformly keyed by `string`.

### Patch Changes

- [#253](https://github.com/gabeklein/expressive-mvc/pull/253) [`dd4a6d4`](https://github.com/gabeklein/expressive-mvc/commit/dd4a6d40758dd3b61f8d17f25a927e5bfb02a63e) Refresh npm metadata: package descriptions and keywords aligned with the project's canonical description. The `@expressive/mvc` readme now directs React users to `@expressive/react` and states that the core arrives as its dependency, correcting a common mistake where both packages get added to `package.json`. Publishing also refreshes the package pages that search engines and answer engines currently cite from older releases.

- Updated dependencies [[`1b1c7da`](https://github.com/gabeklein/expressive-mvc/commit/1b1c7da92da4948c5ceaed9f4b95119f215886c9), [`dd4a6d4`](https://github.com/gabeklein/expressive-mvc/commit/dd4a6d40758dd3b61f8d17f25a927e5bfb02a63e), [`f5f2773`](https://github.com/gabeklein/expressive-mvc/commit/f5f2773362209a4d5c18259ed31e7b106034b52c), [`f003b03`](https://github.com/gabeklein/expressive-mvc/commit/f003b035b329ee8e8bbccab579badfb700b3c787), [`f3b7bbd`](https://github.com/gabeklein/expressive-mvc/commit/f3b7bbd89a6128cf74aaeafb17049d5413097335), [`8e34b84`](https://github.com/gabeklein/expressive-mvc/commit/8e34b841177ff85a4aecf6c22c682426ee05ddf8), [`f0122c0`](https://github.com/gabeklein/expressive-mvc/commit/f0122c05cac8ddeb7825dd7f730cd42ce8271cf2)]:
  - @expressive/mvc@0.81.0

## 0.5.0

### Minor Changes

- [#200](https://github.com/gabeklein/expressive-mvc/pull/200) [`454836b`](https://github.com/gabeklein/expressive-mvc/commit/454836bae1ed263c154be8896a8d1718e9723d57) Rename the `Route` child-contribution seam from `protected get nested()` to `protected get children()`. The getter reads more naturally as the scope's effective children (its default is `props.children`), and now coexists cleanly with the `children` prop thanks to the read-only-computed assignment fix in `@expressive/mvc`. Subclasses overriding the seam must rename `get nested()` to `get children()` and `super.nested` to `super.children`.

### Patch Changes

- [#192](https://github.com/gabeklein/expressive-mvc/pull/192) [`323adf0`](https://github.com/gabeklein/expressive-mvc/commit/323adf0bd7897c5e902f9eab16c0c4b6e3972727) Fix stale redirect-guard verdict when a guarded route is reused across out-and-in navigation. A route that cedes to a sibling under a persistent parent now clears its cached guard verdict, so re-entry re-runs the guard instead of reusing a stale result or hanging on a settled async promise.

- Updated dependencies [[`de44e86`](https://github.com/gabeklein/expressive-mvc/commit/de44e86111c9eec6e5b0813174adfd34b15db158), [`df90954`](https://github.com/gabeklein/expressive-mvc/commit/df90954199df6c06b4af3962bbd53fb8837c2d99)]:
  - @expressive/mvc@0.80.0

## 0.4.0

### Minor Changes

- [#181](https://github.com/gabeklein/expressive-mvc/pull/181) [`c25bb84`](https://github.com/gabeklein/expressive-mvc/commit/c25bb84b448aa859c15173e913bf73a9ee91ed68) A functional `redirect` guard returning `null` now **force-404s**: the route cedes its match for the current path and the scope falls through to its nearest `default`. This lets a page (or its data loader) decline a path it structurally matched - e.g. a fetch returning 401/404 - without revealing whether the resource is forbidden or absent. The decision is path-keyed (it marks only the concrete URL declined, cleared on navigation) and rides reactive `Router` state, so the section's `default` re-arbitrates without an error boundary. `null` is distinct from a falsy verdict (`''`/`undefined`), which still allows normal render. A force-404'd leaf is also excluded from `Route.active`.

- [#186](https://github.com/gabeklein/expressive-mvc/pull/186) [`f89008d`](https://github.com/gabeklein/expressive-mvc/commit/f89008d2abd06744d39c3a840a30372a545ef6a9) `Route.goto` now accepts a params object to swap route params in place: `route.goto({ id: '456' })` rebuilds the route's path from its current match merged with the given overrides (`/document/123` -> `/document/456`). Any param the route declares works, not just the last (`goto({ b: '8' })` on `/a/:b/:c`). A route can only set the params it declares in its own `to`: inherited (ancestor) segments are filled read-only, and a key the route doesn't own throws (so in `<Route to="org/:orgId"><Route to="user/:userId"/></Route>` the inner leaf can swap `userId` but not `orgId`). A declared param the current path can't supply throws the usual unresolved-parameters error. This replaces the `goto("../" + id)` idiom for sibling-param navigation. String `goto` (relative/absolute paths) is unchanged.

- [#181](https://github.com/gabeklein/expressive-mvc/pull/181) [`c25bb84`](https://github.com/gabeklein/expressive-mvc/commit/c25bb84b448aa859c15173e913bf73a9ee91ed68) `Route`'s `redirect` now accepts a function, optionally async, in addition to a static string - an entry guard for auth gates and the like. It is evaluated on entry to the route's scope (the current path falling within its subtree): a truthy string redirects there, a falsy result (`''`/`undefined`) allows normal render, and a returned `Promise` shows the route's `fallback` until it settles. The verdict is cached for navigations within the space and re-evaluated on re-entry. A static-string `redirect` behaves exactly as before; a function guard now participates in sibling matching until it actually redirects, so it can wrap a section (a `Route` with children) and gate the whole subtree.

### Patch Changes

- [#181](https://github.com/gabeklein/expressive-mvc/pull/181) [`c25bb84`](https://github.com/gabeklein/expressive-mvc/commit/c25bb84b448aa859c15173e913bf73a9ee91ed68) A functional `redirect` guard now runs on a route whose own pattern contains a `:param` (e.g. `to="document/:id"`). The in-space check compared the literal, unsubstituted pattern against the URL, so any such route silently skipped its guard; it now gates on `matched`, which resolves captures.

- Updated dependencies [[`fbd3f0c`](https://github.com/gabeklein/expressive-mvc/commit/fbd3f0c72e88da755bec7e58081947b67ee837e0)]:
  - @expressive/mvc@0.79.0

## 0.3.0

### Minor Changes

- [#177](https://github.com/gabeklein/expressive-mvc/pull/177) [`5777fb6`](https://github.com/gabeklein/expressive-mvc/commit/5777fb62c2744764bc0430ebb410d8b08321bb71) Widen `Route`'s `as` to accept any function or class element type, including a fellow `Route` subclass, instead of only a `(props) => Node` function. The type is mvc's agnostic `Exclude<JSX.ElementType, string>`, so a `Route`/component class type-checks as `as` while intrinsic host tags stay excluded. This enables `<Route as={SomeRouteClass} />` - e.g. a generated wrapper delegating to a user page class - without a cast. When `as` is itself a `Route`, delegation falls out of the existing see-through machinery: the inner Route is the sole arbiter, receives the outer's computed `nested` as its children, and `Route.get` inside its content resolves the inner instance.

## 0.2.0

### Minor Changes

- [#176](https://github.com/gabeklein/expressive-mvc/pull/176) [`6aa0719`](https://github.com/gabeklein/expressive-mvc/commit/6aa0719d25ca260c6ad2fb1b9a02fb248b161dd9) `Route.goto()` now resolves its argument relative to the Route it is called on, and with no argument navigates to that Route itself (its concrete, params-filled path) - enabling "pop from below", where a subroute reaches a named ancestor via context and navigates up to it as currently identified. `goto` always resolves relative to its receiver and an absent argument means `"."` (here), so `''`/`'.'` are no longer dead no-ops. This also fixes `anchor` for nested Routes: it now recovers params from the live path and composes `base` correctly, so relative navigation works from any depth.

- [#175](https://github.com/gabeklein/expressive-mvc/pull/175) [`fc3f416`](https://github.com/gabeklein/expressive-mvc/commit/fc3f416b1f4444b7be7b7f0d4cad89662e8205a7) Add a `protected get nested` extension point to `Route`. It defaults to the children declared in JSX; a subclass overrides the getter to opine on the child routes of its own scope - add, remove, or reorder - composing on `super.nested`. The result flows through every registration-form behavior (`inner`, `active`, `matches`, default gating) and the see-through gate for that scope, so contributed routes participate in matching and render as if declared. Because `nested` is pure analysis (it returns nodes and never triggers a page render), `matched` can consult it without breaking the lazy render gate. A subclass that contributes routes can flip its own leaf<->see-through classification, reflecting its effective children.

### Patch Changes

- [#173](https://github.com/gabeklein/expressive-mvc/pull/173) [`9e4009f`](https://github.com/gabeklein/expressive-mvc/commit/9e4009f85258522fa433f3d3aaf9134aeca78391) Route subclasses are now detected by the lexical JSX walk wherever a plain `Route` is. Previously only `allRoutes` recognized subclasses; the default-detection, see-through-scope, and `as`-slot arbitration walks used a strict `=== Route` identity check and silently skipped subclasses. All four sites now share the subclass-aware `Route.is(...)` test, so a `class Page extends Route` used with JSX props participates in default resolution, scope chrome visibility, and sibling arbitration like any `Route`. (Class-field `to` remains invisible to the lexical walk - unchanged.)

## 0.1.0

### Minor Changes

- [#166](https://github.com/gabeklein/expressive-mvc/pull/166) [`62d242b`](https://github.com/gabeklein/expressive-mvc/commit/62d242bf65382edb233db7748f00f7463e1c9606) fix: keep overridden `render` valid as JSX when consuming built packages

  When `@expressive/router` was consumed as a built package (outside the monorepo), `<Route>`, `<Link>`, and `<NavLinks>` failed type-checking as JSX (`TS2786`). Their `render` overrides had no explicit return type, so the `.d.ts` emitter baked the host-seam alias's build-time fallback (`unknown`) into the published types, which is not assignable to `ReactNode`.

  Two changes fix this:

  - `@expressive/router`: the overridden `render` methods are annotated `: Component.Node`, so the emitter preserves the deferred alias by reference and it re-resolves to the host node type (e.g. `ReactNode`) in a consumer.
  - `@expressive/mvc`: `Component.Node` now falls back to `any` instead of `unknown`. `any` is the only fallback assignable to every host's node type, so an un-annotated `render` override in any host-agnostic package still emits a JSX-valid return.

### Patch Changes

- Updated dependencies [[`62d242b`](https://github.com/gabeklein/expressive-mvc/commit/62d242bf65382edb233db7748f00f7463e1c9606)]:
  - @expressive/mvc@0.78.1

## 0.0.1

### Patch Changes

- [#161](https://github.com/gabeklein/expressive-mvc/pull/161) [`08b85ec`](https://github.com/gabeklein/expressive-mvc/commit/08b85ecfa0a16620f0851d8e2b2f79c805002050) **First release of `@expressive/router`** - a Component-based declarative router, the "C in MVC." Routes are plain `@expressive/mvc` Components authored against the agnostic JSX pragma, so they render under any host; `@expressive/react` is only a dev/test dependency ([#130](https://github.com/gabeklein/expressive-mvc/issues/130), [#131](https://github.com/gabeklein/expressive-mvc/issues/131), [#150](https://github.com/gabeklein/expressive-mvc/issues/150)).

  **Features.**

  - **Declarative `<Route>` trees** - pages are plain Components; see-through scopes, `*` opaque delegation, and a `default` no-match branch. Sibling routes arbitrate first-match by declaration order, Express/switch-case style ([#137](https://github.com/gabeklein/expressive-mvc/issues/137)).
  - **Matching** - `:param` segments, trailing `*` catch-all, slash normalization, case-insensitive, scored.
  - **`Router` / `BrowserRouter`** - a headless in-memory router (`goto`/`back`/`forward`/`replace`) and a browser binding over `window.location`/`history` with `popstate`, auto-spawned into the root context.
  - **Reactive `query` + `url` ([#138](https://github.com/gabeklein/expressive-mvc/issues/138))** - the query string is a reactive record: reading `query.foo` subscribes, writing it navigates; a derived `url` getter is assignable to navigate.
  - **`Link`** - `to`/`replace`, resolved hrefs, modifier-click bailout, and built-in active/match getters with subclass-replaceable render ([#148](https://github.com/gabeklein/expressive-mvc/issues/148)). Plus `Redirect` (StrictMode-safe, `when`-gated) and `NavLinks`.

- Updated dependencies [[`08b85ec`](https://github.com/gabeklein/expressive-mvc/commit/08b85ecfa0a16620f0851d8e2b2f79c805002050), [`92cc04c`](https://github.com/gabeklein/expressive-mvc/commit/92cc04c87441204dac809d304231839ae56f178d), [`742c685`](https://github.com/gabeklein/expressive-mvc/commit/742c68508320751b92a4ab3fc4dfa64b62e176a8)]:
  - @expressive/mvc@0.78.0
