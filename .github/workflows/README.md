# CI/CD Workflow Overview

## pr.yml (pull requests)

Nothing runs on a draft PR or the Version Packages PR
(`changeset-release/main` in this repo) - every job skips, and a skipped
required check counts as passed. Marking a draft ready reruns everything on the
head. The Version Packages PR only bumps versions over a `main` that already
passed. Label either `verify` to run anyway: `verify-label.yml` calls this
workflow when the label is added, and every later push runs it. Label-triggered
runs show as `ci / <job>` and don't satisfy required checks.

`changes` runs first - `affected.ts` diffs the PR against its base
(`--no-renames`, so a move marks both sides) and names what the change can reach:
packages touched under `packages/<x>/` plus their dependents through
`package.json` deps, devDeps and peers. Markdown outside a package's `src/`,
`website/`, `skills/`, `.changeset/` and root `*.md` reach nothing; any other
file outside `packages/` and `examples/` - `bun.lock`, `vitest.config.ts`,
tsconfig, `.github/**` - reaches every package. `e2e` and `hot` read their
consumers (`examples/package.json` and `vite.config.ts`, `hot-probe.ts`) for
`@expressive/*` names, so a new import is picked up without editing the script.
It also outputs `release` (base is `main`, or the PR is in a stack) and `top`
(base is `main`, or the PR tops its stack). Jobs gate on its outputs with
`!= 'false'` under `!cancelled()`: if `changes` fails, everything runs and
`verify` fails.

`test` - typecheck and coverage on the affected packages (skipped when none
are), `bun run build` and `dist-check.ts` (static invariants on the emitted dist - relative specifiers
resolve, side-effect imports are declared). `dts-check.ts` checks that JSDoc in the orm, sql and postgres `.d.ts` stays attached to a declaration. Tests still run after a failed
typecheck, so a type error doesn't hide test results. Steps backed by a script
under `.github/scripts` invoke it directly; only workspace-wide commands are
`package.json` entries. The frozen-lockfile
install in the `setup` action doubles as the internal-dependency desync guard -
a workspace version that falls outside a sibling's range cannot reach main.

Non-blocking signal: `changeset status` (a preview of which packages would
bump).

Beside `test`, each only when `changes` says the diff reaches it:

- `dist-smoke` - any package affected. `dist-smoke.ts` (see below) on Node 24, so a dist a consumer
  cannot load fails the PR that caused it rather than the release.
- `e2e` - `examples/`, a package's own example pages, or a package they import changed. Every example page's Playwright spec on React and dom.
- `native` - calls `native.yml` for a PR labeled `react-native`.
- `hot` - a package `hot-probe.ts` imports changed. `hot-probe.ts`, the hot-reload gauntlet in Chrome on React and dom.
  Not yet a required check.
- `size` - any package affected. `bundle-size.ts`, run on the base branch and then the PR: the
  per-shape difference goes in the step summary, and `--gate` fails when a
  shape grows more than 5% in one change. Not a required check - intended
  growth is explained in the PR and merged. No budgets to re-set.
- `examples (dev|rpc)` - that package affected. Its `example:e2e` - dev's
  dev and built servers, rpc's vite dev, Node and wrangler dev. Runs for a PR
  into any branch, since dev's PRs target its trunk. Not a required check.

Playwright jobs launch the runner image's Google Chrome through `CHROME`
rather than a cached Playwright Chromium - no `install-deps` apt step. Every
job has `timeout-minutes`, so a stall fails instead of running to the 6h default.

`verify` fails if `test`, `e2e` or `dist-smoke` failed or was cancelled - the blocking set.
It is this workflow's required check, matched by job name. To make another job
blocking, add it to `verify`'s `needs`, not to branch protection.

`test` runs for a PR into any branch, so a PR into a trunk (a long-lived
feature branch, see AGENTS.md) is checked without naming the trunk here. The
changeset reminder and `size` run only when `release`; `dist-smoke`, `e2e`,
`hot` and `native` only when `top`.

A PR in a GitHub stack runs as if it targets the stack's base. `test` runs on
each layer; the `top` jobs only on the top one, whose head is what lands when
the stack merges. A PR merely based on another PR's branch, outside a stack,
runs only `test`: create stacks with `gh stack`.

`test` typechecks from scratch. Restored incremental build info re-checks
only changed files, in an order that can surface type cycles a clean run does not.

## preview.yml (manual)

`publish` - `gh workflow run preview.yml --ref <branch>`. Builds the branch head
and publishes every public package to [pkg.pr.new](https://pkg.pr.new), URLs
pinned to the commit; the run summary lists them (`gh run view <id>`). Needs
write access. Install `@expressive/mvc` from the same commit - it is a peer
range, so npm's release would satisfy it otherwise. `dev` and `env` reference
siblings through long-form URLs
(`https://pkg.pr.new/gabeklein/expressive/@expressive/<pkg>@<sha>`); bun keys
tarballs by URL, so add those siblings in that form or not at all, or each
installs twice.

## major.yml (pull requests)

`major` - `major-check.ts`: fails while the PR would publish a major without
the `major` label - a changeset it adds or edits bumping a package `major`, or
a package version crossing a major against the base (the Version Packages PR).
Re-runs on label changes, so applying the label is the sign-off.

## release.yml (push -> main)

`changesets/action` maintains the "Version Packages" PR (`changeset version`
+ `bun install` so the lockfile stays consistent with the bumps). Merging that
PR builds the packages, runs `dist-smoke.ts` and `native-check.ts`, then
`changeset publish`.

The PR is opened and pushed with a GitHub App installation token
(`vars.RELEASE_APP_ID`, `secrets.RELEASE_APP_PRIVATE_KEY`; the app needs
Contents and Pull requests read/write on this repo). Events from `GITHUB_TOKEN`
start no workflow runs - GitHub instead holds them for approval, and its
required checks would never report. `GITHUB_TOKEN` stays in the step's env for `@changesets/changelog-github`'s PR
lookups.

`dist-smoke.ts` packs each publishable package, installs the tarballs into a
throwaway project outside the repo and executes the probes and consumer app in
`scripts/dist-smoke/` under native Node ESM - the
only consumer-shaped check of the built dist, since tests alias the `@expressive`
scope onto sources. `native-check.ts` is its React Native counterpart: the same
tarballs into a throwaway Expo app, asserting Metro resolves every published
subpath for ios and android, `expo export` emits Hermes bytecode, and a `Model`
subclass behaves the same whether Metro keeps native class fields
(`caller.engine` is `hermes`) or downlevels them to assignment (`jsEngine: jsc`).
Both sit in `ci:publish` so a failure blocks the publish. `native-check.ts`
stays out of `pr.yml` - ordinary merges pay nothing for an Expo build.

Publishing authenticates via npm OIDC trusted publishing - no token secrets.
Each published package's npm settings trust this exact workflow filename under
the GitHub `release` environment (deployment branches restricted to `main`).
Renaming this file breaks every npm-side config. `changeset publish` skips
versions already on the registry, so re-running a failed job completes a
partial release.

First publish of a new package cannot use OIDC (npm requires the package to
exist before a trusted publisher attaches) - publish a stub manually, attach
the trusted publisher, then release normally.

## native.yml (`react-native` label, monthly, or manual)

Builds a throwaway Expo app around the packed tarballs, runs it on a booted iOS
simulator and an Android emulator, and asserts fourteen behaviors from the log
stream - the engine's weak-key constraint, dispatch batching, computed getters,
suspense, context, `map`/`has`/`ref`, both routers, error recovery, and a write
re-rendering through the native renderer.

Opt a PR in with the `react-native` label: adding it runs the gauntlet at once,
and `pr.yml` calls it on every later push. Only adding a label creates a
separate Native run - skipped unless the label is `react-native`. It also runs
monthly, which is what catches an Expo or React Native SDK bump breaking
resolution when no PR is involved. `workflow_dispatch` takes a `configuration`
choice; otherwise the run is Release - minified Hermes bytecode with `__DEV__`
false, the only configuration where an uncaught render
error is fatal rather than a redbox.

A Release build embeds the bundle, so the app's console never reaches Metro -
markers are read from `simctl log stream` on iOS and `adb logcat` on Android.
iOS forwards `console.error` to os_log but not `console.log`, so the fixture
reports on whichever channel `__DEV__` implies.
