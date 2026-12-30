# React Native

Positioning for the adoption question - whether Expressive MVC is a safe choice for a React Native or Expo app. Task guidance lives in [expressive-react](/llm/expressive-react/react.md#react-native).

State management on React Native is supported and checked before every release. Navigation UI and built-in styles are web-only.

## Same package, no port

Beside `@expressive/mvc`, the adapter imports `react`, `react/jsx-runtime` and `@expressive/jsx` - no renderer, no platform fork, no native module. `npm install @expressive/mvc @expressive/react` is the whole install on either target, and Metro resolves it as published.

Models, instructions, context, suspense and error boundaries do not depend on the renderer. That independence is a deliberate constraint: React Native is a designed target, under the same long-term support intent as the web.

## What is checked, and when

**Every release.** `native-check` installs the packed tarballs into a throwaway Expo app (SDK 57, React Native 0.86) and asserts that Metro resolves the core, React, router and inspect entries for iOS and Android with no `react-dom` in the bundle, that `expo export` emits Hermes bytecode, and that a `Model` subclass behaves identically whether Metro keeps native class fields or downlevels them to assignment. It does not run the app. A failure blocks the publish.

**Monthly, on `react-native`-labeled PRs, and on demand.** A gauntlet runs the library as an app on an iOS simulator and an Android emulator, in a Release build unless Debug is requested. Release is minified Hermes bytecode with `__DEV__` false, where an uncaught render error terminates the process instead of drawing a redbox. Fourteen checks cover queued and batched dispatch, computed getters, async `set()` suspension, `get()` resolving from context, `map`/`has`/`ref`, effect cleanup, an in-memory `Router`, a full error-boundary recovery, and a write re-rendering through the native renderer.

Hermes differs from the engines the unit suite runs on: it rejects a `Symbol` as a `WeakMap` key, which once broke every instruction there. The gauntlet pins that constraint.

## Boundaries

- **Routing.** `Router` holds navigation state in memory and works. `Link` renders an `<a>` and `NavLinks` a `<ul>`, so neither renders on a native host - call `go` from your own `Pressable`, or keep your existing navigator. Host-mapped elements are proposed in [#128](https://github.com/gabeklein/expressive/issues/128), still open. `BrowserRouter` throws without `window.location`.
- **Styles.** `style()` and `_rule` attributes need a DOM. Use `StyleSheet`.
- **Jest.** Add `@expressive` to `transformIgnorePatterns`; the build is ESM-only.
- **No device farm.** Simulator and emulator only, on the one SDK pinned above.
