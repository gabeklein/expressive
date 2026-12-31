<p align="center">
  <img height="90" src=".github/logo.svg" alt="Expressive logo">
</p>

<h1 align="center">Expressive MVC</h1>

<p align="center">
  Define reactive UI with plain classes. When properties change, your components will too.
</p>

<p align="center">
  <a href="https://expressive.dev/docs/">Documentation</a> ·
  <a href="https://expressive.dev/examples/">Playground</a> ·
  <a href="https://discord.gg/EBWC7HyTBd">Discord</a>
</p>

<p align="center">
  <a href="https://github.com/gabeklein/expressive/actions/workflows/release.yml"><img alt="CI" src="https://github.com/gabeklein/expressive/actions/workflows/release.yml/badge.svg"></a>
  <a href="https://github.com/gabeklein/expressive/actions/workflows/coverage.yml"><img alt="Coverage" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fgabeklein%2Fexpressive%2Fbadges%2Fcoverage.json"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

Expressive puts application state, behavior, and lifecycle in plain classes. Class fields are reactive, getters are computed, methods are auto-bound, and UI components subscribe only to the values they read.

Use it for one feature of a React app, or for a whole app: the same classes back pages, routes, server calls and database rows.

## Install

```bash
npm install @expressive/mvc @expressive/react
```

```ts
import '@expressive/react';   // once, in your entry module
```

## Quick start

```tsx
import { Component } from '@expressive/mvc';

class Counter extends Component {
  count = 0;

  increment() {
    this.count++;
  }

  decrement() {
    this.count--;
  }

  render() {
    const { count, increment, decrement } = this;

    return (
      <div>
        <button onClick={decrement}>-</button>
        <span>{count}</span>
        <button onClick={increment}>+</button>
      </div>
    );
  }
}
```

No reducers, selectors, dependency arrays, or action wrappers. Update a property and every consumer that reads it updates automatically.

The same install covers React Native and Expo; every release is checked on Metro and Hermes. See [React Native](packages/react/skills/expressive-react/react.md#react-native) for the limits.

Continue with [Getting Started](https://expressive.dev/docs/getting-started/), explore the [guides](https://expressive.dev/docs/guides/state-classes/), or browse the [API reference](https://expressive.dev/docs/api/state/).

## A whole app

```bash
npm install @expressive/web @expressive/sql @expressive/mvc
npx expressive dev
```

`@expressive/web` adds pages from files, server calls and prerendering, rendered without React. A page can import an entity class from the server and use its rows as live instances:

```tsx
// api/notes.ts
export class Note extends Type {
  text = str();
  done = bool({ fallback: false });

  protected static read() { return true; }     // every row, to anyone
  protected static write() { return true; }    // deletes included
}

// app/index.tsx
const Item = ({ note }: { note: Note }) => (
  <label>
    <input type="checkbox" checked={note.done} onChange={() => note.set({ done: !note.done })} />
    {note.text}
  </label>
);
```

`note.set()` saves the row and updates what reads it, with no endpoint or cache in between. A real app's rules return a filter for the caller, such as `{ owner: user.id }`, instead of `true`.

The [complete app](https://expressive.dev/llm/stack.md#the-whole-app) is two files, and the same page says where each layer stops.

## Packages

**Core and rendering**

| Package | Description |
| --- | --- |
| [`@expressive/mvc`](packages/mvc) | The core: `Model`, `Component`, instructions, context. Every other package builds on it. |
| [`@expressive/react`](packages/react) | React 16.14-19, Preact, React Native and Expo. Component styles on React 19. |
| [`@expressive/dom`](packages/dom) | Renders without React - native events, scoped styles, server rendering and hydration. |
| [`@expressive/url`](packages/url) | The URL as state: a router for both renderers. |

**Whole apps**

| Package | Description |
| --- | --- |
| [`@expressive/web`](packages/web) | Web apps in one install, on `dom`: pages from files, server calls, `api/` routes, prerendering, over Vite. |
| `@expressive/app` | Native apps on `dev`: pages from files and server calls, rendered to NativeScript views. Experimental and unreleased. |
| [`@expressive/mdx`](packages/mdx) | `.mdx` pages for a `web` app, unstyled or on ready-made article and documentation layouts with search. |
| [`@expressive/rpc`](packages/rpc) | Typed server calls for any Vite client build. Included in `web`. |
| [`@expressive/dev`](packages/dev) | The base under `web`; on its own, an `api/` server with no pages. |

**Data and processes**

| Package | Description |
| --- | --- |
| [`@expressive/sql`](packages/sql) | Entities as reactive Models on embedded SQLite. |
| [`@expressive/postgres`](packages/postgres) | The same on Postgres or PGlite, with loaded entities live as rows change. |
| [`@expressive/orm`](packages/orm) | What both re-export: fields, relations, `Query` and an in-memory driver. See the [guide](packages/orm/GUIDE.md). |
| [`@expressive/steps`](packages/steps) | Multi-step processes: every method a step, with undo, waits, retries and concurrency gates. In-process. |

**Tools**

| Package | Description |
| --- | --- |
| [`@expressive/inspect`](packages/inspect) | Live instances, ownership and updates, for tests, browser drivers and agents. |
| [`@expressive/email`](packages/email) | Emails from `dom` JSX and styles, sent as tables with inlined CSS and a plain-text part. |
| [`@expressive/cli`](packages/cli) | Commands from Models: argv onto fields. |
| [`@expressive/env`](packages/env) | Typed `.env` for server and client. |
| [`@expressive/jsx`](packages/jsx) | For writing a renderer, or a library that runs under any. |

All packages are pre-1.0 under one discipline: breaking changes land only in minor versions, each documented by a changeset in the package's CHANGELOG - patch releases are always safe to take.

## Learn more

- [What the packages cover together](https://expressive.dev/llm/stack.md)
- [Why classes?](https://expressive.dev/docs/why-classes/)
- [Design decisions](packages/mvc/skills/expressive-mvc/design.md)
- [Adopting in an existing React app](https://expressive.dev/llm/adopt.md)
- [Migrating from hooks](https://expressive.dev/docs/migrating-from-hooks/)
- [Comparisons with other state libraries](https://expressive.dev/docs/comparisons/)
- [Live examples](https://expressive.dev/examples/)
- [Using Expressive with a coding agent](packages/mvc/skills/expressive-mvc/SKILL.md)

## Contributing

This repository is a Bun workspace. To get started:

```bash
bun install
bun run test
bun run build
```

See [AGENTS.md](AGENTS.md) for repository conventions and [.github/RELEASING.md](.github/RELEASING.md) for the release process.

## License

[MIT](LICENSE)
