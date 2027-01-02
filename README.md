<p align="center">
  <img height="90" src=".github/logo.svg" alt="Expressive logo">
</p>

<h1 align="center">Expressive</h1>

<p align="center">
  The full stack, made of classes. Pages, routes, data and jobs are all one kind of class.
</p>

<p align="center">
  <a href="https://expressive.dev/mvc/introduction/">Documentation</a> ·
  <a href="https://expressive.dev/examples/">Playground</a> ·
  <a href="https://discord.gg/EBWC7HyTBd">Discord</a>
</p>

<p align="center">
  <a href="https://github.com/gabeklein/expressive/actions/workflows/release.yml"><img alt="CI" src="https://github.com/gabeklein/expressive/actions/workflows/release.yml/badge.svg"></a>
  <a href="https://github.com/gabeklein/expressive/actions/workflows/coverage.yml"><img alt="Coverage" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fgabeklein%2Fexpressive%2Fbadges%2Fcoverage.json"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

**Build a web app whose code says what the app does, and little else.**

Showing and saving one row usually takes a hook, a fetch, a route, a validator, a schema, a migration and a cache key. In Expressive, one class is the table, the access rule, the server call and the state on screen.

```ts
// api/loans.ts - the server
export class Loan extends Type {
  owner = one(User);
  borrower = str();
  returned = bool({ fallback: false });

  protected static read() { return { owner: Session.user() }; }     // who sees a row
  protected static write() { return { owner: Session.user() }; }    // who changes it
}
```

```tsx
// app/index.tsx - the browser
export default class Loans extends Component {
  loans = set(() => Loan.where(true), true);

  render() {
    return this.loans.map((loan) => (
      <p key={loan.id}>
        {loan.borrower}
        {!loan.returned && <button onClick={() => loan.set({ returned: true })}>Returned</button>}
      </p>
    ));
  }
}
```

The page imports `Loan` from the server file. The button saves the row, and what shows it updates. The server checks the rules on every request, and a table without rules is not served at all. Left out here are the imports, a loading message, the line that opens the database, and signing in: `User` and `Session` are the app's own.

## What a change looks like

"Give loans a due date. Mark late ones, and add a button for a week more." The whole diff:

```diff
  // api/loans.ts
+  due = date(null);

  // app/index.tsx
+const WEEK = 7 * 24 * 60 * 60 * 1000;
+
+        {loan.due && loan.due < new Date() && <strong>Late</strong>}
+        <button onClick={() => loan.set({ due: new Date(Date.now() + WEEK) })}>Extend</button>
```

Every added line is about loans, and that is all there is to review, whoever wrote it. The column is added when the app next starts; renaming one or changing its type still takes a migration.

The same change [written by hand](https://github.com/gabeklein/expressive-benchmarks/tree/main/side-by-side/due-date) on Hono, Zod, Drizzle and SWR is 13 lines added and 5 removed over three files, and a migration. Ten of those lines only let a button that sent one field send any. It is an illustration: when an agent made [three changes to a larger app](https://github.com/gabeklein/expressive-benchmarks/blob/main/changes/2027-01-01/README.md), the diff was about a quarter smaller on one, and about even on two.

## Let an agent use the running app

`expressive dev` lets an agent, or a person with a terminal, read and change the state of the open page, by class and field name. This is the app above:

```bash
curl localhost:5173/__inspect -d '["get", "Loan.returned"]'
# false

curl localhost:5173/__inspect -d '["act", ["call", "Loan.set", { "returned": true }]]'
# { "value": ["returned"], "frames": [{ "events": [{ "type": "Loan", "key": "returned", "value": true, … }], … }], "settled": true, … }
```

The answer lists what changed, and whether the page has finished reacting, with no screenshot to read. It is there only on the dev server, and refuses requests from other machines and from web pages. [`@expressive/inspect`](packages/inspect) adds the same to any Vite app that uses these classes, React included, with one plugin.

## A whole app

Two files like those, with the lines left out, are the app. There is nothing else to configure: no Vite config, `index.html` or route table.

```bash
npm install @expressive/web @expressive/sql @expressive/mvc

npx expressive dev           # pages, server and tables, with hot reload
npx expressive dev build     # the same app for production, in dist/
node dist/server/index.js
```

**The database comes with it.** The first run creates the file and its tables, and a later run adds new columns that are optional or have a default. On Node 24 or Bun there is no database to install, schema file or migration command before the first row. Moving to Postgres, embedded Postgres (PGlite) or memory for tests changes one import and one line, plus the driver's package where it needs one. Two related tables and a query across them are [one file and no command](https://github.com/gabeklein/expressive-benchmarks/tree/main/side-by-side/first-database), against three files and one command with Drizzle, or three and two with Prisma, each in its documented setup.

**Features stack.** With UI components, forms, server calls, Postgres, email, typed environment and a command line, an app installs [56 packages](https://github.com/gabeklein/expressive-benchmarks/tree/main/side-by-side/features-stacking), against 261 for one common Next.js stack. Each pick is listed there, and `@expressive/ui` covers less than Radix today.

What can be set, such as the port, goes in one typed file, `index.ts`. A `tsconfig.json` adds type checking.

[One page](packages/web/skills/expressive-web/app.md) has a complete app to start from, for a person or an agent. [Another](https://expressive.dev/llm/stack.md) says where each layer stops.

## Reviewing what an agent wrote

Someone still has to read the change. In the runs so far, changes that reach the database came out smaller on Expressive, and a row's access rules are in one place.

- **Smaller diffs, in fewer files.** An agent made the same three changes to [a Jira clone](https://github.com/gabeklein/expressive-benchmarks/blob/main/changes/RESULTS.md) on its original stack (React, Express, TypeORM) and on a port to Expressive. Leaving tests out, a checklist took 5 or 6 files and 193 to 229 added lines, against 14 to 16 files and 380 to 392. A change history took 3 or 4 files against 8 or 9, and 104 to 149 lines against 197 to 207. Filters kept in the address, which touch no table, came out even. Half of the checklist runs on each side failed one of that task's seven hidden tests. That is a handful of runs by one model, [counted after the fact](https://github.com/gabeklein/expressive-benchmarks/blob/main/changes/2027-01-01/REVIEW.md), and the original is from 2019, so read it as a sign, not a proof.
- **One place for a rule.** Which rows a page may read or write is on the row's class, and a page can't widen it. A server function the app exports answers for itself.
- **Checked while it runs.** The agent, or the reviewer, can [use the open page](#let-an-agent-use-the-running-app) by class and field name. Those runs didn't.

### Your agent learns it from the package

Models know React from years of examples. Expressive makes up for that with what it installs: every package carries a guide written for agents.

- **One page to begin.** [A complete app](packages/web/skills/expressive-web/app.md) and its rules, in about 5,000 tokens, naming which guide to open for the rest. Told to start there, an agent built three small apps, twice each, opening other guides as it went, and [every one passed its hidden checks](https://github.com/gabeklein/expressive-benchmarks/blob/main/oneshots/RESULTS.md).
- **Always the right version.** A guide is installed with its package, so upgrading one upgrades both. What a model learned in training stays at the version it saw.
- **Set up once.** Agents don't look inside `node_modules` unprompted. `npx skills add gabeklein/expressive`, or [one line in `AGENTS.md`](https://expressive.dev/mvc/getting-started/#agent-skills), points them to every Expressive package, those added later too. One step covers them all.

A task costs more today than on a stack the model already knows, and reading is part of why. The [benchmarks](https://github.com/gabeklein/expressive-benchmarks) have the figures and every run.

## In a React app

The same classes work one feature at a time, in the app you have.

```bash
npm install @expressive/mvc @expressive/react
```

```ts
import '@expressive/react';   // once, in your entry module
```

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

Continue with [Getting Started](https://expressive.dev/mvc/getting-started/), explore the [guides](https://expressive.dev/mvc/guides/state-classes/), or browse the [API reference](https://expressive.dev/mvc/api/state/).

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
- [Why classes?](https://expressive.dev/mvc/why-classes/)
- [Design decisions](packages/mvc/skills/expressive-mvc/design.md)
- [Adopting in an existing React app](https://expressive.dev/llm/adopt.md)
- [Migrating from hooks](https://expressive.dev/react/migrating-from-hooks/)
- [Comparisons with other state libraries](https://expressive.dev/react/comparisons/)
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
