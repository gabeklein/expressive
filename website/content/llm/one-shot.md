# Building a small app in one pass

For an agent asked for a working app - a shopping search, a tracker, a dashboard - rather than a codebase to grow. Few files, one install, nothing to keep in sync. The layers and their limits are in [stack.md](/llm/stack.md).

## A shopping search, whole

Type a query; the server asks several stores two at a time, retries one that fails, saves what it found, and the page lists offers cheapest first. Two files, 71 lines without blanks, plus `api/stores.ts` - one function per store, returning `{ url, store, name, price }[]`. Getting and parsing each store's data is yours.

```ts
// api/shop.ts - runs on the server
import { SQLiteConnection, Type, num, str, unique } from '@expressive/sql';
import { Steps } from '@expressive/steps';

import { stores } from './stores';

export class Offer extends Type {
  url = str(unique);
  query = str();
  store = str();
  name = str();
  price = num({ datatype: 'real' });

  protected static read() {
    return true;     // every row, to anyone - return a filter before deploying
  }
}

await SQLiteConnection.new({ Offer }, 'shop.db');

class Search extends Steps {
  async run(query: string) {
    this.then(Object.keys(stores), (store) => this.visit(store, query));
    await this;
  }

  protected async visit(store: string, query: string) {
    this.then.only(2);     // two stores at a time
    this.collect(store, query).catch(() => {
      if (this.then.retried < 2) this.then.retry();     // then go on without it
    });
  }

  protected async collect(store: string, query: string) {
    for (const offer of await stores[store](query, this.then.signal))
      await Offer.insert({ ...offer, query }, { conflict: 'update', on: 'url' });
  }
}

export async function search(query: string) {
  await Search.new().run(query);
}
```

```tsx
// app/index.tsx - the page at /
import { Component } from '@expressive/mvc';
import { asc } from '@expressive/sql';

import { Offer, search } from '../api/shop';

export default class Shop extends Component {
  query = '';
  busy = false;
  offers: Offer[] = [];

  get best() {
    return this.offers[0];
  }

  async find() {
    this.busy = true;

    try {
      const { query } = this;

      await search(query);
      this.offers = await Offer.load({ query, price: asc() });
    } finally {
      this.busy = false;
    }
  }

  render() {
    const { query, busy, offers, best, find } = this;

    return (
      <main>
        <input value={query} onInput={(e) => (this.query = e.currentTarget.value)} />
        <button disabled={busy} onClick={find}>{busy ? 'Searching…' : 'Search'}</button>
        {best && <p>Best: {best.name} at {best.store}, ${best.price}</p>}
        <ul>
          {offers.map((offer) => (
            <li key={offer.id}>
              <a href={offer.url}>{offer.name}</a> ${offer.price}
            </li>
          ))}
        </ul>
      </main>
    );
  }
}
```

```bash
npm install @expressive/web @expressive/mvc @expressive/sql @expressive/steps
npx expressive dev          # and: npx expressive dev build && node dist/server/index.js
```

`tsconfig.json` takes `"jsx": "react-jsx"` and `"jsxImportSource": "@expressive/web"`. Run in development and as a production build with three stand-in stores: one that failed once was retried, one that always failed was left out, and searching again added no duplicate rows.

## What was not written

| Usually | Here |
| --- | --- |
| An endpoint, a fetch and its types | `import { search }` - the call is typed, the body stays on the server |
| A schema, a migration and a client for it | The `Offer` class; connecting creates the table |
| A queue, a concurrency limit, a retry wrapper | `then.only(2)`, `then.retry()` |
| A store, a selector, a provider | Fields and a getter |
| A bundler config | None |

`Offer` has a `read` rule and no `write` rule, so a browser can list offers and cannot change one. Only the server's own code inserts.

## Cost

- **Install.** `web`, `mvc`, `sql` and TypeScript: 40 packages, 78 MB (`steps` not counted). React Router, TanStack Query, Zustand, Hono, Drizzle, better-sqlite3, Zod, Tailwind, Vite and types: 77 packages, 203 MB. Clean npm installs, macOS arm64, 2026-12-31. The second list is one reasonable choice, not a standard.
- **Browser.** This page is about 46 kB of gzipped JavaScript, framework included.
- **Reading.** Each package ships its skill beside its code, at the installed version: `node_modules/@expressive/<pkg>/skills/expressive-<pkg>/SKILL.md`. Start with `expressive-web`, add `expressive-sql` and `expressive-orm` for data.

Whether an agent spends fewer tokens than on another stack has not been measured.

## Checking it without a screenshot

`expressive dev` serves an inspector: read the open page's instances, set a field or call a method with `curl`. Editing a method patches the live instance, so a fix is tried in the state that showed the bug. See [expressive-inspect](/llm/expressive-inspect/SKILL.md). It is for development, not a channel for a running app.

## Where this stops

- A run lives in the process: a restart mid-search loses the run, not the rows already saved.
- No scheduler. Use the host's cron, or a loop with a duration.
- No login. Bring an auth library before giving rows an owner.
- The argument of `search` is not checked at runtime - validate it before deploying.
- It needs Node or Bun for the SQLite file; on Workers, connect D1 instead.
- Every package is pre-1.0, with one primary maintainer.

## Smaller than this

- A page and no server: `app/` alone - a build writes HTML files for any static host.
- No page: [`cli`](/llm/expressive-cli/SKILL.md) turns a `Steps` class into a command by its `run()`.
- State in an existing React app: [adopt.md](/llm/adopt.md).
