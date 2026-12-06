# CI/CD Workflow Overview

## pr.yml (pull requests)

Nothing runs on a draft PR or the Version Packages PR
(`changeset-release/main`) - every job skips, and a skipped required check
counts as passed. Marking a draft ready (`gh pr ready`, once its review is
done) fires `ready_for_review` and runs everything on the head. The Version
Packages PR only bumps versions over a `main` that already passed. Label either
`ci` to run anyway: `ci-label.yml` calls this workflow when the label is added,
and every later push runs it. Those runs show as `CI label / <job>` and don't
satisfy required checks - a draft cannot merge, and the version PR's skips
already pass.

`changes` runs first - `affected.ts` diffs the PR against its base
(`--no-renames`, so a move marks both sides) and names what the change can reach:
packages touched under `packages/<x>/` plus their dependents through
`package.json` deps, devDeps and peers. Markdown outside a package's `src/`,
`website/`, `skills/`, `.changeset/` and root `*.md` reach nothing; any other
file outside `packages/` and `examples/` - `bun.lock`, `vitest.config.ts`,
tsconfig, `.github/**` - reaches every package. `e2e` and `hot` read their
consumers (`examples/package.json` and `vite.config.ts`, `hot-probe.ts`) for
`@expressive/*` names, so a new import is picked up without editing the script.
Jobs gate on its outputs with `!= 'false'` under `!cancelled()`: if `changes`
fails, everything runs - required checks pass by skipping only when `changes`
itself skipped.

Blocking: typecheck and coverage on the affected packages (skipped when none
are), `bun run build` and `dist-check.ts` (static invariants on the emitted dist - relative specifiers
resolve, side-effect imports are declared). Tests still run after a failed
typecheck, so a type error doesn't hide test results. Steps backed by a script
under `.github/scripts` invoke it directly; only workspace-wide commands are
`package.json` entries. The frozen-lockfile
install in the `setup` action doubles as the internal-dependency desync guard -
a workspace version that falls outside a sibling's range cannot reach main.

Non-blocking signal: `changeset status` (a preview of which packages would
bump).

Beside `verify`, one run per push also holds, each only when `changes` says
the diff reaches it:

- `dist-smoke` - any package affected. `dist-smoke.ts` (see below) on Node 24, so a dist a consumer
  cannot load fails the PR that caused it rather than the release.
- `e2e` - `examples/` or a package it imports changed. Every example page's Playwright spec on React and dom.
- `native` - calls `native.yml` for a PR labeled `react-native`.
- `hot` - a package `hot-probe.ts` imports changed. `hot-probe.ts`, the hot-reload gauntlet in Chrome on React and dom.
  Not yet a required check.
- `size` - any package affected. `bundle-size.ts`, run on the base branch and then the PR: the
  per-shape difference goes in the step summary, and `--gate` fails when a
  shape grows more than 5% in one change. Not a required check - intended
  growth is explained in the PR and merged. No budgets to re-set.
- `dev` - `packages/dev` affected. Its example specs against its dev server and its built
  server. Runs for a PR into any branch, since dev's PRs target its trunk. Not
  a required check.
- `rpc` - `packages/rpc` affected. Its example specs on vite dev, Node and
  wrangler dev. Not a required check.

Playwright jobs launch the runner image's Google Chrome through `CHROME`
rather than a cached Playwright Chromium - no `install-deps` apt step. Every
job has `timeout-minutes`, so a stall fails instead of running to the 6h default.

`verify` and `e2e` are required checks, matched by job name - renaming either
job needs the branch protection updated with it.

`verify` runs for a PR into any branch, so a PR into a trunk (a long-lived
feature branch, see AGENTS.md) is checked without naming the trunk here. Its
release-facing signal - the changeset reminder - `size`, and the other jobs run
only for PRs into `main` and stacks.

A PR in a GitHub stack runs as if it targets the stack's base. `verify` runs on
each layer; the others run only on the top one (`stack.position ==
stack.size`), whose head is what lands when the stack merges - a skipped
required check counts as passed. A PR merely based on another PR's branch,
outside a stack, runs only `verify`: create stacks with `gh stack`.

`verify` typechecks from scratch. Restored incremental build info re-checks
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
required checks would never report. `pr.yml` skips the PR unless labeled `ci`.
`GITHUB_TOKEN` stays in the step's env for `@changesets/changelog-github`'s PR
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
