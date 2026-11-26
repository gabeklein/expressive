# WIP: PR #848 review fixes (paused 2026-11-26)

Branch `feat/react-style`, worktree `.claude/worktrees/spike-react-style-browser-44070b`. Draft PR https://github.com/gabeklein/expressive/pull/848 (pushed state = before this WIP commit). Local backup of pre-rebase history: `backup/react-style-pre-rebase`. Mechanism and history: `SPIKE.md`.

## Fable review of #848 - status

Done in this WIP commit (style.test 36/36 and react tsc pass; full suites, coverage and the Chrome probe NOT rerun):
1. **must** Host ran for every `@expressive/react` user and rewrote props (stripped `__x` props, function `className`/`style`, auto-applied root `style`). Now inert until the styled JSX runtime calls `stamp()` (`active` flag in `packages/react/src/style.ts`); `handoff` is additive: drops only `/^_[A-Za-z]/` flags, touches `className`/`style` only when the engine adds something, composes function `className`/`style`.
2. **must** Adapter path imported `react` via `style.ts` (breaks preact compat). New react-free seam `packages/react/src/styling.ts` (`rendered`, `styled`, `subcomponent`, `SUBS`); `component.ts`/`element.ts` use it; `index.ts` installs `hostComponent`.
3. **must** SSR `useId` mismatch: host returned `Fragment[tags, out]` on server, `out` on client. Now `jsxs(Fragment, [tagsOrNull, out])` on both sides.
4. forwardRef with `ref` lost appearance: `REFS` WeakMap keyed by the ref, read in `useRecord(type, props, ref)`.
5. `hostComponent` rendered raw props: now `record.props`; unused `own` param removed.
6. Fragment clones got `fallback`: only keys present are walked.
9. React <19: `console.error` on activation.
- Nits done: `refresh()` removed (tests use `Refresh.register(wrap(X), 'id%styled')`), `document()` -> `page()`, shared `noop`, internal comments stripped.

Remaining:
- **Tests** for 1 (classic-runtime Component with library child/`style` prop renders unchanged), 3 (`useId` hydration, two fields), 4 (forwardRef with `ref`), 5 (class Component reading `props.style` gets the rule once), 6 (Fragment under the console.error guard), handoff composing function `className`/`style`.
- 8: function `style` on a hosted component dropped - in `packages/jsx/src/core/appearance.ts` `observe`, skip when `typeof props.style == 'function'` (+ jsx test, coverage gate).
- 11: `packages/react/src/vite.ts` - warn once when the styled runtime is imported but plugin-react's `function $RefreshReg$(` form is absent; hoist the duplicated `installed()` helper; strip narration comments.
- JSDoc first lines under ~100 chars: `renderComponent`, `authorAppearance` (`packages/jsx/src/core/appearance.ts`).
- 10: plain React class components in styled code are neither hosted nor handed rules - document in SPIKE.md limitations.
- SPIKE.md: header still says `spike/react-style`, not for merge; reconcile old Limitations/66-68 sections with step 4; note door depth >3 clamps into `expressive-3`.
- PR body: drop "no known limitation left" overstatement; state the remaining behavior change; note `<body>`-as-container gap.
- Then: react, jsx, dom, router suites; react + jsx coverage; `bun .github/scripts/react-style-probe.ts` (was 56/56); push; reply on findings.
- **Needs the user (item 12):** how apps import `style()` - re-export from `@expressive/react` (new surface, needs sign-off) or make `@expressive/jsx` a peer. Today apps must import it from `@expressive/jsx`, an undeclared dep under pnpm.
- Not fixing (perf nits): `tags()` double hash + quadratic sort; `server.insert` index drift on classless rules.
