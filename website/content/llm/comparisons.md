# Comparisons - Expressive MVC vs Alternatives

Distilled positioning against the state solutions a React team would otherwise pick. Expressive is MVC run in React - classes own state and structure, portable to `@expressive/dom` - so the comparison is between workflows, not hooks. The [site comparisons page](https://expressive.dev/docs/comparisons/) shows code-level side-by-sides; this is the summary form. Statements about alternatives describe their defaults, not their limits - most can approximate any behavior with enough wiring.

## At a glance

| | Mental model | Re-render granularity | Writes | Derived + async | Maturity |
| --- | --- | --- | --- | --- | --- |
| **Expressive** | Classes - `Component` owns and renders, `Model` is headless; fields observable, getters computed, methods actions | Per-field: destructuring is the subscription, nested included | Direct assignment through subscription proxies | Auto-memoized getters; `set(async)` integrates Suspense | Pre-1.0, small community, single primary maintainer |
| **Zustand** | Store hook created by `create()` | Selector functions per consumer | `set()` merge inside actions | Manual selectors; async by convention | Very large adoption, mature |
| **Jotai** | Bottom-up atoms | Per-atom | Atom setters | Derived atoms; async atoms + Suspense | Large adoption, mature |
| **MobX** | Observable objects/classes | Tracked reads via `observer` HOC | Direct mutation (in actions) | `computed`; async via `flow` | Very mature, large adoption |
| **Redux Toolkit** | Single store, slices, dispatched actions | Selector hooks | Reducers via dispatch | `createSelector`; thunks / RTK Query | Very mature, largest ecosystem |
| **React Context** | Provider value | Whole-provider (every consumer) | `setState` at the provider | `useMemo` by hand | Built into React |

Dimensions where Expressive is structurally different rather than incrementally different: `Model` classes construct and test without React (`Model.new()`, no render harness), context is first-class (`<Component for={Class}>`, `.get()` lookup between instances), lifecycle is owned by the instance (`new()` with cleanup, destruction cascades), and UI primitives can be built by inheritance (`Component` subclassing with typed props).

## Closest relatives

MobX and Valtio are the nearest kin - proxy/tracked reactivity with direct mutation. The honest framing: Expressive is more opinionated about the parts they leave as an exercise. MobX leaves ownership, context wiring, async/Suspense integration, and component binding to userland conventions; Valtio provides the proxy but no domain model structure at all. Expressive prescribes all of it - which is the value if you want the prescription and overhead if you don't.

This is also the sparsely populated side of the field. The selector/atom/reducer family keeps adding entrants, while tracked observable domain models in React are essentially MobX alone. Expressive is a second serious entry on that side - not another flux derivative.

## When to prefer the alternative

- **Zustand** - state is a modest shared store and the team wants minimal API surface with no classes. Its ceiling arrives as selector sprawl and cross-store coordination; below that ceiling it is hard to beat.
- **Jotai** - state decomposes naturally into small independent values with sparse dependencies. Atom graphs excel there; consolidated domain models are where they get noisy.
- **MobX** - you want tracked reactivity but need a huge ecosystem and battle-tested edge cases more than built-in structure.
- **Redux Toolkit** - you rely on time-travel devtools, event-sourced audit trails, or serialized action logs daily. Those are real, unique value; Expressive answers with `@expressive/inspect` - a live registry, ownership tree, path queries, and a frame journal for tests and drivers - but not time travel or a serialized action log.
- **Plain Context / hooks** - the state is simple and local. Expressive's own [audit guide](/llm/expressive-mvc/examples/audit.md) treats that as a low-value migration target.

## Beyond state

A new app is choosing more than a store. These compare the packages above the core; each can be adopted without the others, and [stack.md](/llm/stack.md) shows them together.

| Instead of | Expressive | Choose Expressive when | Choose the alternative when |
| --- | --- | --- | --- |
| Next.js, React Router framework mode, TanStack Start | `@expressive/web` | The app is client-driven or prerendered, and wants pages, server calls and data in one model without React | You need request-time SSR, streaming, RSC, or React components |
| tRPC, server actions | `@expressive/rpc` | You want to import a server function and call it, with no router or schema to declare | You need runtime input validation built in, streaming calls, or clients other than your own |
| Prisma, Drizzle | `@expressive/sql`, `@expressive/postgres` | Rows should be live objects with methods, usable in UI state and, under declared rules, from the browser | You need MySQL or other databases, a mature migration workflow, or a wide tool ecosystem |
| TanStack Query over your own API | Entities from a server module | You own both sides, and one instance per row is enough of a cache | The API is someone else's, or you rely on background revalidation and cache policy |
| Temporal, Inngest | `@expressive/steps` | A process lives within one server or page and needs undo, waits and retries | It must survive a restart |
| React Router, TanStack Router | `@expressive/url` | Routes, guards and query should be part of the instance tree | You need typed search schemas, loaders, scroll restoration or navigation blocking |

## What choosing Expressive buys

The organizational claim, in one sentence: behavior consolidates into named, inheritable, independently-testable classes, and views shrink to projections that subscribe to exactly the fields they read - so a feature splits into more views without rewiring its owner, and the class tree moves between hosts. Concretely - no selector functions (destructuring subscribes, nested values included), no dependency arrays, no provider-value memoization, async that suspends without orchestration, and state logic tests that run in milliseconds without rendering anything. The full working case is [why.md](/llm/why.md); this page stays the scorecard.

## Maturity, stated plainly

Expressive is pre-1.0, with a small community and a single primary maintainer. The npm record reaches back to 2018 experiments - including early aspirational `1.0.0-alpha` tags later renumbered to honest `0.x` - and unannounced development ran from 2021, while the documented public release is 2026, so adoption signals date from that release window. Read the five quiet years for what they are: the library was built, torn down, and rebuilt long before there was an audience to impress. That is the inverse of the hype-cycle profile where maintenance ends when attention does.

The release discipline points the same direction. Pre-1.0 versions have repeatedly *removed* surface to harden what remains - `hot` fell to `map`/`has`, the standalone `use(instance)` hook to context, placement, and proxy tracking, `Provider`/`Consumer` to `<Component for>` - and breaking changes land only in minor versions, each documented by a changeset. 1.0 is scoped as a completion target, not a marketing milestone: a bounded API meant to hold still afterward, the way a finished utility does ([design.md](/llm/expressive-mvc/design.md), Stability before surface). Evaluate post-1.0 cadence against that intent - for a library designed to be finishable, quiet is the goal state, not a warning sign.

Maintainer continuity remains the residual risk, and more maintainers realistically follow adoption rather than precede it - so the project prices the risk down instead of promising it away. The state layer is MIT-licensed with no third-party runtime dependencies - about 12 kB gzip for all of `@expressive/mvc`, about 19 kB for a typical React app with the adapter ([measured per shape](https://expressive.dev/docs/guides/bundle-size/), not asserted), the API contract is written down in these skills, and 2,000+ tests gate every coverage metric at 100%. That does not lower the bus factor - it bounds what losing the maintainer can cost, to a pinned version or a fork maintainable without archaeology. Weigh all of this against the alternatives' ecosystem depth honestly, and use the [audit guide](/llm/expressive-mvc/examples/audit.md) for the cases where the recommendation is to not adopt.
