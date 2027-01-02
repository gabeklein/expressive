# One class from table to screen

What the `@expressive` packages cover together, for the question "what would we build this app on?". Each layer is a separate package that stands alone; the case here is what changes when they share one idea. Head-to-head positioning is in [comparisons.md](/llm/comparisons.md), the argument for the core alone in [why.md](/llm/why.md).

## The idea

Every layer is a `Model`: a class whose fields are observable, whose getters are computed, whose methods are the operations. A database row is one. So is a page, a route, a multi-step job and a command. There is one way to hold state, look something up, clean up and test, and nothing to translate between layers.

## The whole app

A notes app on SQLite, typed from the column to the checkbox. This is all of its code.

```ts
// api/notes.ts - runs on the server
import { SQLiteConnection, Type, bool, date, str } from '@expressive/sql';

export class Note extends Type {
  text = str();
  done = bool({ fallback: false });
  added = date.created();

  protected static read() {
    return true;     // every row, to anyone - return a filter before deploying
  }

  protected static write() {
    return true;     // same: anyone may insert, update and delete
  }
}

await SQLiteConnection.new({ Note }, 'notes.db');   // creates the table
```

```tsx
// app/index.tsx - the page at /
import { Component, has } from '@expressive/mvc';
import { asc } from '@expressive/sql';

import { Note } from '../api/notes';

export default class Notes extends Component {
  notes = has<Note>();
  draft = '';

  protected async new() {
    this.notes.push(...(await Note.load({ added: asc() })));
  }

  async add() {
    const { id } = await Note.insert({ text: this.draft });

    this.notes.push(await Note.one({ id }));
    this.draft = '';
  }

  render() {
    const { notes, draft, add } = this;

    return (
      <main>
        <input value={draft} onInput={(e) => (this.draft = e.currentTarget.value)} />
        <button onClick={add}>Add</button>
        <ul>
          {notes.map((note) => (
            <Item key={note.id} note={note} />
          ))}
        </ul>
      </main>
    );
  }
}

const Item = ({ note }: { note: Note }) => (
  <li>
    <label>
      <input type="checkbox" checked={note.done} onChange={() => note.set({ done: !note.done })} />
      {note.done ? <s>{note.text}</s> : note.text}
    </label>
  </li>
);
```

```bash
npm install @expressive/web @expressive/sql @expressive/mvc
npx expressive dev          # and: npx expressive dev build && node dist/server/index.js
```

With `"jsx": "react-jsx"` and `"jsxImportSource": "@expressive/web"` in `tsconfig.json`, that is the project.

What is not there: an endpoint, a fetch, a query key, a cache to invalidate, a schema written twice, a store, a selector, a provider. `Note` in the browser is a stand-in for the server's class - its body, rules and connection stay out of the bundle. `note.set()` saves the row and re-renders the one item that reads it.

What that costs: rows stay as loaded until the page loads them again, so another user's edit doesn't appear by itself. The sample also leaves out loading and error states. And the browser's `Note` does less than its types say - `Note.get(id)`, `where`, `count` and `Note.new()` compile, then throw; use `one`, `load`, `insert`, `set` and `delete`.

The rules are the security boundary. `true` opens every row to anyone; a real app returns a filter for this caller, such as `{ owner: user.id }`, or nothing to refuse. Rules are synchronous and aren't passed the caller: find it through your own per-request lookup, such as a session in an `AsyncLocalStorage`. With neither rule declared, a class is not served at all. Rules pick rows, not columns: mark a column `internal` or `{ write: false }` to keep it back. A folder's gate does not protect rows: a request can reach any served class on the connection, as far as that class's rules allow. Read [expressive-orm](/llm/expressive-orm/SKILL.md) before exposing one.

## The layers

| Layer | Package | What it does | Where it stops |
| --- | --- | --- | --- |
| State | [`mvc`](/llm/expressive-mvc/SKILL.md) | Observable classes, computed getters, async fields, context, owned collections. Zero dependencies, no renderer | - |
| Rendering | [`react`](/llm/expressive-react/react.md) or [`dom`](/llm/expressive-dom/SKILL.md) | The same classes under React 16.14-19, Preact and React Native, or with no React at all | One of the two per page; React components need `react` |
| Styling | in both | `style()` maps scoped to a component, typed, with conditions and variables | Runtime rules, no build-time extraction. Under React: 19, web only |
| Routing | [`url`](/llm/expressive-url/SKILL.md) | Routes as components, async guards, reactive query, navigation that holds the screen until the next is ready | Client-side; no scroll restoration or navigation blocking |
| App | [`web`](/llm/expressive-web/SKILL.md) | File routes, `api/`, server calls, gates, prerendering, hot reload, one command | On `dom`, not React. No request-time SSR, streaming or server components |
| Server calls | [`rpc`](/llm/expressive-rpc/SKILL.md) | Import a server function, call it typed; errors keep `instanceof`. In `web`, or any Vite 8 client | Argument types are not checked at runtime |
| Data | [`sql`](/llm/expressive-sql/SKILL.md), [`postgres`](/llm/expressive-postgres/SKILL.md) | Entities, relations, `Query`, transactions, schema sync that adds tables and columns | SQLite, Postgres and PGlite only. `.sql` migrations on SQLite only. Live rows are Postgres, on the server; browsers are not pushed changes |
| Processes | [`steps`](/llm/expressive-steps/SKILL.md) | Every method a step; a failure undoes what committed, a run can wait for an answer | In-process: nothing survives a restart, open waits included - keep a long approval as a status column |
| Content | [`mdx`](/llm/expressive-mdx/SKILL.md), [`email`](/llm/expressive-email/SKILL.md) | Docs and article pages with search; emails from the same JSX | `mdx` needs `web`. `email` needs `dom`, on a server or in a browser, and can't share a process with `react` |
| Tooling | [`cli`](/llm/expressive-cli/SKILL.md), [`env`](/llm/expressive-env/SKILL.md), [`inspect`](/llm/expressive-inspect/SKILL.md) | Commands from classes, typed `.env`, and a live view of every instance | `inspect` is for development |

For a coding agent: models know little of Expressive from training, so each package embeds its skill, at the installed version, in `node_modules/@expressive/<pkg>/skills/`. That reading is the extra cost [measured](https://github.com/gabeklein/expressive-benchmarks/blob/main/changes/2027-01-01/README.md#reading-the-cost) against the stacks agents know. `expressive dev` serves the inspector, so the open page's state can be read and driven with `curl` - no screenshot. Editing a method patches live instances, so a fix is checked in the state that showed the bug.

## What you still supply

- **Identity.** There are cookies, gates and per-row rules, but no login, password or SSO package. Bring an auth library; an `api/` route can mount its fetch handler.
- **Most UI components.** [`@expressive/ui`](https://www.npmjs.com/package/@expressive/ui), released separately and early, has buttons, inputs, selects, dates, dialogs, tables and forms for `dom` and React 19 - a form can edit an entity directly. Beyond those, build your own: React's libraries don't run on `dom`.
- **Input validation.** Entities check column types and ranges on write. Arguments of a plain server call are yours to check.
- **Mail transport.** `email` composes the message; you send it.

## Taking part of it

Nothing requires the whole. Common entry points, smallest first:

1. **One feature of a React app** - `mvc` and `react`. Hooks, router and data libraries stay: [adopt.md](/llm/adopt.md).
2. **A typed backend for a Vite client** - `rpc`, whatever renders.
3. **The app above, on React** - `rpc()` beside `react()` in a Vite 8 config, with `react` and `sql` or `postgres`. The page component is the same code. File routes, `api/` routes and prerendering are what `web` adds; React component libraries are what this keeps.
4. **Data in a Node or Bun service** - `sql` or `postgres`, no UI.
5. **A new app without React** - `web`, with `sql` or `postgres`.

## When to choose something else

When a line under "Where it stops" is something the app needs - [comparisons.md](/llm/comparisons.md#beyond-state) names the alternative for each. Also when the team needs a large ecosystem, hiring pool or vendor support today: every package is pre-1.0 with one primary maintainer, and those above `mvc` and `react` are the youngest. [Maturity, stated plainly](/llm/comparisons.md#maturity-stated-plainly).
