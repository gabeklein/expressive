# @expressive/dom

Positioning for the adoption question: whether to render Expressive MVC with `@expressive/dom` instead of React. Task guidance lives in [expressive-dom](/llm/expressive-dom/SKILL.md); this page is the case, not the how.

## What it is

A renderer for MVC components with no React underneath: in the browser, to a string on a server, and hydrating that string in place. `Model`, `Component`, instructions, context and `@expressive/url` are the same packages; what changes is the host. The renderer with all of mvc is about 27 kB gzip, about 33 kB with the styling system ([measured per import shape](https://expressive.dev/docs/guides/bundle-size/)). That replaces `react` + `react-dom` - it doesn't add to them.

`@expressive/web` builds whole apps on it: file routes, prerendering, typed server calls. `@expressive/email` renders its JSX and styles as email HTML.

Status: pre-1.0. It's a tested renderer for applications prepared to track pre-1.0 changes, not an LTS contract.

## Differences from React, and what each is worth

dom is not a React clone. Where it differs, the difference is meant to be net-positive; where it costs something, the cost is stated.

| | dom | React adapter | Net |
| --- | --- | --- | --- |
| Hooks | None. Owned state lives on classes - a Component field or `<Component for>`; function components read it with `Model.get()` | Hooks available beside Expressive; owned state is the same Component field or `<Component for>` | Dependency arrays, stale closures and call-order rules have nothing to apply to. Positive, unless the app leans on hook libraries |
| Update scope | A write re-renders only the scopes that read the field. A re-rendering scope re-renders its child components; there is no `memo` | Same subscription granularity, and `memo` is available | Same isolation without memoization discipline. The cost: no bailout, so an expensive subtree should read its own state rather than take it as props |
| Props and events | Native listeners and event objects. React's `className`, `autoFocus` and `onDoubleClick` are accepted. `onChange` on a text field keeps its native commit timing; `onInput` fires per keystroke, on React too | Synthetic events | Platform semantics with no event layer, and React spellings still work. The cost: `onChange` on text fields |
| Controlled inputs | `value`/`checked` are live properties only | Also mirrored to attributes | No attribute write per keystroke. The cost: `form.reset()` and `[value=…]` selectors behave differently |
| Styling | Built in: `style` composes classes and declarations; `style(Component, map)` scopes rules to a component's output - typed macros, conditions, CSS variables. Server output carries its rules, and `hydrate()` adopts the sheet. In the browser rules are injected at runtime; there is no build-time extraction | The same `style()` maps, opt-in: React 19 and `jsxImportSource: "@expressive/react"`. Library components take rules only through `className` and `style`. Or bring your own | One styling system with no third-party dependency, for about 6 kB. Not a reason to leave React on its own |
| Server render | `renderToString` resolves to `{ html, css, head }`, with no DOM. It awaits suspended data and lazy components in place, so fallbacks never draw. `hydrate()` adopts the nodes, and a subtree still suspended keeps its server markup. The cost: no streaming - the slowest part holds the response, up to an `AbortSignal` - and no server components | React's: streaming, selective hydration, RSC (Expressive components are client components) | Simpler for prerendering and pages rendered whole. React, when first byte must not wait on data |
| Head elements | `<title>`, `<meta>`, `<link>`, and attributes of `<html>` and `<body>`, render from any component. The innermost `<title>`, same-name `<meta>` or canonical link wins, and unmounting restores the one before | React 19 hoists `<title>`, `<meta>` and `<link>`, and does not resolve duplicates | Per-page metadata over layout defaults with no head library |
| Suspense | Every Component is a boundary unless `fallback = false`. A suspended boundary keeps its content mounted off-document, where it stays live, and reveals it at once. An instance created by a render that suspends is kept for the retry, on first mount and in a transition | Also a boundary per Component, so one that suspends in its own `render` keeps its instance. Everything below a boundary that suspends on first mount is discarded and rebuilt, instances included | Instances below the boundary survive too - siblings of what suspended, and a Component with `fallback={false}` - each created and loaded once. On React those are rebuilt per retry, and a `fallback={false}` Component that loads its own data requests again each time and never resolves, so that state has to live above the boundary. Positive. The cost: hidden content is detached, so it can't be measured while its fallback shows (React keeps it in the page with `display: none`). Note for both: the default fallback is `null`, so a suspending Component with no `fallback` renders blank rather than letting an outer fallback show |
| Nested boundaries | A boundary hidden inside another keeps its own state through the outer reveal | Kept once mounted; rebuilt when the outer one suspends on first mount | State survives either way. An inner fallback still showing stays showing |
| Transitions | `pending()` holds the screen; the scopes one transition updates commit together, and a newer transition supersedes a held one. There is no work-in-progress copy, and probed output is reused, so nothing renders twice | Renders the transition off-screen and commits it atomically | The same visible hold for route swaps, guards and page data. Two documented gaps. When a suspension surfaces inside content already on screen, content the transition updates in place shows its new state meanwhile, while new content waits off the page. And a child its parent removes in the same transition may render once more against the new state first |
| Tearing | Writes batch to a microtask, and each flush runs to completion without yielding | Concurrent rendering; the adapter guards against tearing | Urgent updates can't tear. Within a transition, the first gap above can briefly show mixed versions |
| Errors | `Component.catch()` holds its fallback until it completes; a rejection escalates to the next boundary. Handled errors aren't logged. An update error with no boundary is logged, and the last good DOM stays mounted | `Component.catch()` through a host error boundary; React logs each caught error, and an unhandled one unmounts the root | Deterministic recovery ([#408](https://github.com/gabeklein/expressive/pull/408) removed a timing race). Log inside `catch()` if you need a trail |

## What is checked

In CI:

- The unit suites of `@expressive/dom` and `@expressive/jsx`, the reconciler and style engine below it, with statements, branches, functions and lines gated at 100%. Components test in happy-dom with vitest, as these suites do. `renderToString` is tested against what `render()` leaves, and `hydrate()` against its output.
- Every example page - 49 - driven in real Chrome by one Playwright spec that runs on React and on dom. An uncaught page error or `console.error` fails it.
- Hot reload in real Chrome, edit by edit, on both hosts.
- `@expressive/web`'s example app, prerendered pages included, in dev and built.
- Before every publish: a small consumer app built from the packed tarballs, type-checked, bundled and driven.

Run by hand: the styling cascade and hydration over a prerendered sheet, in real Chrome with `getComputedStyle` (`cascade-probe.ts`).

Before the first release, an audit ran 53 interaction scenarios over the example pages on both renderers, with the React adapter as the spec ([record](https://github.com/gabeklein/expressive/blob/111785fc0/examples/smoke/AUDIT.md)). It found five renderer bugs the unit suite missed, fixed in [#406](https://github.com/gabeklein/expressive/pull/406)–[#408](https://github.com/gabeklein/expressive/pull/408). The one remaining difference is nested boundaries, above, and intended.

Not measured: performance against other renderers, memory and listener leaks over long sessions, and interop with libraries that mutate the DOM themselves. None of these is claimed.

## When to prefer the React adapter

- The app depends on React components or hook libraries: a design system, editors, charts, anything published for React. dom does not render them.
- It needs streaming SSR, React Server Components, Next.js, or React Native.
- The page already runs `@expressive/react`: one page or process takes one of the two hosts. Plain React beside dom is fine.
- It needs React DevTools, or a renderer with years of production history. `@expressive/inspect` covers instances, ownership and updates, not a component panel.
- It needs API stability now. Minor releases of dom still break: package shape and extension seams may change before 1.0.

## When dom fits

- An app built on Expressive primitives, with no React dependencies to carry - client-only on `@expressive/dom`, or prerendered with file routes and server calls on `@expressive/web`.
- Content and marketing pages that want prerendered markup, per-page metadata and an interactive page after, from one component tree.
- Embeds and widgets, where a React runtime would otherwise be the largest dependency. Styles reach a shadow root.
- Teams that want no hooks - state on classes, function components as projections.

An Expressive codebase moves between the two hosts with its `Model` classes unchanged. With imports from `@expressive/mvc`, the recommended path, state and provision import nothing host-specific - `<Component for>` is the same element on both hosts. The remaining port is small: `onChange` → `onInput` on text fields (equivalent on React), React event-type annotations dropped or inferred, and `Suspense` → a Component `fallback`.
