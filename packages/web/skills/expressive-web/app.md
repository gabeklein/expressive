# A whole app on one page

Enough to build most apps: read this alone, then write. Open another file only for what [Beyond this page](#beyond-this-page) lists.

Each fact is stated once, where it is used: as an entity, a rule, a call or a field. There is no endpoint, fetch, client type, store or migration to write - if you are writing one, look here again.

## Set up

```bash
npm install @expressive/web @expressive/mvc @expressive/sql && npm install -D typescript @types/node
```

Scripts: `"dev": "expressive dev"`, `"build": "tsc && expressive dev build --no-html"`, `"start": "node dist/server/index.js"` (port from `PORT`). `--no-html` leaves every page to the browser - drop it to prerender pages that don't wait for a session. `tsconfig.json`: `"jsx": "react-jsx"`, `"jsxImportSource": "@expressive/web"`, `"module": "ESNext"`, `"moduleResolution": "bundler"`, `"strict"`, `"noEmit"`, `"skipLibCheck"`, `"types": ["node"]`, `"include": ["app", "api"]`. No Vite config or `index.html`.

- `app/` is pages. Only names in parentheses are routes: `app/index.tsx` is `/`, `app/(about).tsx` is `/about`, `app/(tool)/[id].tsx` is `/tool/:id`. Any other file there is plain code.
- `api/` is the server. A page imports from it directly: `async` functions become calls, entity classes query the database, `Error` subclasses stay catchable by class. Nothing else may be imported by a page, types aside.

## The example

People sign in, list their tools, and lend them. Every file is here, and it runs.

### Data and who may touch it

```ts
// api/data.ts
import { SQLiteConnection, Type, bool, date, key, one, sql, str, unique } from '@expressive/sql';

import { Session } from './session';

export class User extends Type {           // no rules: never served
  id = key();
  name = str();
  email = str(unique);
  password = str();
}

export class Login extends Type {
  id = key(sql.uuid);
  user = one(User, { onDelete: 'cascade' });
}

export class Tool extends Type {
  id = key();
  name = str();
  owner = one(User);

  protected static read(): Type.Rule<Tool> {
    return { owner: Session.user() };
  }

  protected static write(): Type.Rule<Tool> {
    return { owner: Session.user() };
  }
}

export class Loan extends Type {
  id = key();
  tool = one(Tool, { onDelete: 'cascade' });
  owner = one(User);
  borrower = str();
  back = bool({ fallback: false });
  out = date.created();

  protected static read(): Type.Rule<Loan> {
    return { owner: Session.user() };
  }

  protected static write(op: string): Type.Rule<Loan> {
    return op == 'update' && { owner: Session.user() };
  }
}

export const db = await SQLiteConnection.new({ User, Login, Tool, Loan }, process.env.DATABASE);
```

- Connecting creates the tables. No file name is an in-memory database.
- A class with neither rule is never served. `read` and `write` return `true`, a filter or a list of filters, and hold for every request however it arrives. Server code ignores them. They are not `async`: what a rule needs, such as the ids of a user's teams, is loaded by the session (`{ team: isIn(Session.get().teams) }`).
- A filter checks an insert, it does not fill it. Keep a column from pages with `internal`, or from their writes with `{ write: false }`.
- Fields: `str num bool date json<T> key one many`, options `null`, `unique`, `index`, `{ fallback }`, `{ datatype: 'date' }`. `num()` is a 32-bit integer - a fraction or a time in ms throws: money is cents, a time is `date()`. Declare `id = key()`, or its type is loose.

### Who is asking

```ts
// api/index.ts
import { Session } from './session';

export default () => void Session.new();     // runs before every call and entity request
```

```ts
// api/session.ts
import { Model } from '@expressive/mvc';
import { Unauthorized } from '@expressive/web';
import { Cookies } from '@expressive/web/server';

import { Login, type User } from './data';

export class AppCookies extends Cookies {
  static options = { login: { maxAge: 30 * 24 * 60 * 60 } };

  login?: string = undefined;
}

export class Session extends Model {
  user?: User = undefined;

  protected async new() {
    const { login } = AppCookies.get();
    const found = login && (await Login.one({ id: login }, false));

    if (found) this.user = found.user;
  }

  /** The caller's user; refuses a stranger. */
  static user() {
    const { user } = Session.get();

    if (!user) throw new Unauthorized('Sign in first');

    return user;
  }
}
```

```ts
// api/account.ts
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

import { Login, User } from './data';
import { AppCookies, Session } from './session';

export class Refused extends Error {
  status = 422;
}

const hash = (password: string, salt = randomBytes(16).toString('hex')) =>
  `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;

const matches = (password: string, stored: string) =>
  timingSafeEqual(Buffer.from(hash(password, stored.split(':')[0])), Buffer.from(stored));

async function enter({ id, name }: { id: number; name: string }) {
  const { id: login } = await Login.insert({ user: id });

  AppCookies.set({ login });
  return { id, name };
}

export async function me() {
  const { user } = Session.get();

  return user ? { id: user.id, name: user.name } : null;
}

export async function signUp(name: string, email: string, password: string) {
  if (!String(name).trim()) throw new Refused('Enter your name');
  if (String(password).length < 8) throw new Refused('Use at least 8 characters');

  const user = await User.insert({ name, email, password: hash(password) }, { conflict: 'ignore', on: 'email' });

  if (!user) throw new Refused('That email has an account');

  return enter(user);
}

export async function signIn(email: string, password: string) {
  const [user] = await User.query({ email: String(email) }, 1);

  if (!user || !matches(String(password), user.password)) throw new Refused('Wrong email or password');

  return enter(user);
}

export async function signOut() {
  const { login } = AppCookies.get();

  if (login) await Login.delete(login);
  AppCookies.set({ login: undefined });
}
```

### Work that is more than one row

```ts
// api/loans.ts
import { Conflict, NotFound } from '@expressive/web';

import { Loan, Tool, db } from './data';
import { Session } from './session';

export async function lend(id: number, borrower: string) {
  const owner = Session.user();

  return db.transaction(async () => {
    const tool = await Tool.one({ id: Number(id), owner }, false);

    if (!tool) throw new NotFound('No such tool');
    if (await Loan.count({ tool, back: false })) throw new Conflict('Already lent');

    await Loan.insert({ tool, owner, borrower: String(borrower) });
  });
}
```

- Plain creating, editing and deleting needs no call: the page uses the entity. Write a call when several rows change together or a decision is made.
- Anyone can post any JSON to a call, so check its arguments and the caller.
- `HttpError`s from `@expressive/web` (`NotFound`, `Conflict`, `Forbidden`, `Unauthorized`) and exported `Error` subclasses reach the page with their message. Any other error is a plain 500.

### Pages

```tsx
// app/index.tsx
import type { Component } from '@expressive/mvc';
import { Link, Route } from '@expressive/web';

import { Account } from './account';
import { style } from './style';

const Tools = () => import('./tools');       // lazy: loads once signed in

export default class App extends Route {
  Frame({ children }: { children?: Component.Node }) {
    return (
      <html lang="en">
        <head>
          <title>Tool library</title>
        </head>
        <body>
          <main>
            <Account>{children}</Account>
          </main>
        </body>
      </html>
    );
  }

  Index() {
    return <Tools />;
  }

  Default() {
    return <p>Not found. <Link to="/">All tools</Link></p>;
  }
}

style(App, ($) => ({
  _Frame: {
    _body: { margin: 0, color: $.ink, fontFamily: 'system-ui', lineHeight: 1.5 },
    _main: { maxWidth: 720, margin: [0, 'auto'], padding: 16, $wide: { padding: 32 } }
  }
}));
```

```tsx
// app/account.tsx
import { Component, set } from '@expressive/mvc';

import { me, signOut } from '../api/account';
import { style } from './style';
import { SignIn } from './ui/sign-in';

/** Around every page. Signed out, none renders and none of their modules load. */
export class Account extends Component {
  fallback = (<p>Loading…</p>);
  user = set(() => me(), true);

  async leave() {
    await signOut();
    this.user = null;
  }

  render() {
    const { user, leave } = this;

    if (!user) return <SignIn />;

    return (
      <>
        <header>
          {user.name} <button onClick={leave}>Sign out</button>
        </header>
        {this.props.children}
      </>
    );
  }
}

style(Account, { _header: { row: 12, justifyContent: 'flex-end' } });
```

```tsx
// app/ui/sign-in.tsx
import { Component, get } from '@expressive/mvc';

import { signIn, signUp } from '../../api/account';
import { Account } from '../account';
import { style } from '../style';

export class SignIn extends Component {
  account = get(Account);
  joining = false;
  name = '';
  email = '';
  password = '';
  error = '';
  busy = false;

  async submit(event: Event) {
    event.preventDefault();

    const { account, joining, name, email, password } = this;

    this.busy = true;
    this.error = '';

    try {
      account.user = await (joining ? signUp(name, email, password) : signIn(email, password));
    } catch (error) {
      this.error = (error as Error).message;
    } finally {
      this.busy = false;
    }
  }

  render() {
    const { joining, name, email, password, error, busy, submit } = this;

    return (
      <form onSubmit={submit}>
        {joining && (
          <input aria-label="Name" value={name} onInput={(e) => (this.name = e.currentTarget.value)} />
        )}
        <input aria-label="Email" type="email" value={email} onInput={(e) => (this.email = e.currentTarget.value)} />
        <input
          aria-label="Password"
          type="password"
          value={password}
          onInput={(e) => (this.password = e.currentTarget.value)}
        />
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>{joining ? 'Sign up' : 'Sign in'}</button>
        <button type="button" onClick={() => (this.joining = !joining)}>
          {joining ? 'I have an account' : 'New here'}
        </button>
      </form>
    );
  }
}

style(SignIn, { display: 'grid', gap: 12, maxWidth: 320, margin: [48, 'auto'] });
```

```tsx
// app/tools.tsx
import { Component, get, set } from '@expressive/mvc';
import { Link, Route } from '@expressive/web';

import { Tool } from '../api/data';
import { Account } from './account';
import { style } from './style';

export default class Tools extends Component {
  route = get(Route);
  account = get(Account);
  tools = set(() => Tool.where({ owner: this.account.user!.id }), true);
  name = '';

  get shown() {
    const words = (this.route.query.get('q') ?? '').toLowerCase();

    return this.tools.filter((tool) => tool.name.toLowerCase().includes(words));
  }

  async add(event: Event) {
    event.preventDefault();
    await this.tools.insert({ name: this.name });
    this.name = '';
  }

  render() {
    const { shown, name, add, route } = this;

    return (
      <>
        <input
          aria-label="Filter"
          value={route.query.get('q') ?? ''}
          onInput={(e) => route.go(`?q=${encodeURIComponent(e.currentTarget.value)}`, true)}
        />
        <ul>
          {shown.map((tool) => (
            <li key={tool.id}>
              <Link to={`/tool/${tool.id}`}>{tool.name}</Link>
              <button onClick={() => tool.delete()}>Delete</button>
            </li>
          ))}
        </ul>
        <form onSubmit={add}>
          <input aria-label="New tool" value={name} onInput={(e) => (this.name = e.currentTarget.value)} />
          <button disabled={!name.trim()}>Add</button>
        </form>
      </>
    );
  }
}

style(Tools, { _li: { row: 12, justifyContent: 'space-between' }, _ul: { padding: 0 } });
```

```tsx
// app/(tool)/[id].tsx
import { set } from '@expressive/mvc';
import { NotFound, Route } from '@expressive/web';

import { Loan, Tool } from '../../api/data';
import { lend } from '../../api/loans';

export default class ToolPage extends Route {
  id = 0;
  borrower = '';
  error = '';

  tool = set(async () => {
    const tool = await Tool.one({ id: this.id }, false);

    if (!tool) throw new NotFound();

    return tool;
  }, true);

  loans = set(() => Loan.where({ tool: this.id }), true);

  async lend() {
    this.error = '';

    try {
      await lend(this.id, this.borrower);
      this.loans = await Loan.where({ tool: this.id });     // rows the server wrote
    } catch (error) {
      this.error = (error as Error).message;
    }
  }

  Index() {
    const { tool: { name }, loans, borrower, error, lend } = this;

    return (
      <>
        <h1>{name}</h1>
        <input aria-label="Borrower" value={borrower} onInput={(e) => (this.borrower = e.currentTarget.value)} />
        <button onClick={lend}>Lend</button>
        {error && <p role="alert">{error}</p>}
        <ul>
          {loans.map((loan) => (
            <li key={loan.id}>
              {loan.borrower}, {loan.out.toLocaleDateString()}
              {!loan.back && <button onClick={() => loan.set({ back: true })}>Returned</button>}
            </li>
          ))}
        </ul>
      </>
    );
  }
}
```

```ts
// app/style.ts
import { Css } from '@expressive/web';

class App extends Css {
  readonly $ink = '#1c2024';
  readonly $line = '#d9dde1';
  readonly $wide = '@media (min-width: 700px)';

  row(gap = 8) {
    return { display: 'flex', alignItems: 'center', gap };
  }
}

export const style = App.use(($) => ({
  _input: { padding: [8, 12], border: [1, 'solid', $.line], borderRadius: 8, font: 'inherit' },
  _button: { padding: [8, 12], borderRadius: 8, border: [1, 'solid', $.line], font: 'inherit', ':disabled': { opacity: 0.5 } }
}));
```

## Rules the example follows

**State**
- State lives in fields of a `Component` (it renders) or a `Model` (it doesn't). Assign to change, nothing else. Methods are bound. A getter is a cached derived value.
- `render()` and getters follow the fields they read. Read fields in the getter itself - what a method it calls reads is not followed.
- Arrays and objects are replaced, not mutated: `this.items = [...this.items, item]`. For rows with state of their own, `rows = has(Row)` holds instances: `this.rows.add({ name })`, `this.rows.delete(row)`, `{[...rows]}` renders them if `Row` is a `Component`.
- `X.get()` in a function component, or `x = get(X)` as a field, finds the nearest `X` above. Never call `X.get()` in a field initializer or a handler.
- Props are fields: `<Row note={note} />` sets `note?: Note = undefined`.
- Timers, listeners and storage go in an effect: `protected new() { this.get(($) => { /* reads of $ rerun it */ return () => { /* clean up */ }; }); }`.

**Loading**
- `x = set(() => load(), true)` loads before the page shows. Without `true` it loads when first read. Until then the nearest `fallback` above shows - give the root one.
- A rejection goes to the nearest `catch(error)` or a Route's `Catch({ error })`.
- Nothing polls or pushes. Load again after a call that wrote rows, or on a timer.

**Entities**
- `Note.where(filter, limit?)` is a list of entities to show, and its `insert` and a member's `delete` update it. `where(true)` is every row. `Note.one(filter, false)` is one or `undefined`. `Note.query(filter, limit?)` is plain rows, with relations as ids. Newest first unless a column is given `asc()` or `desc()`.
- `await note.set({ text })` and `await note.delete()` write. Assigning to a column throws.
- Server code also has `count(filter)`, `update(filter, values)`, `delete(filter)`, `insert(row, { conflict: 'update', on: 'email' })` and `db.transaction(fn)`. Await every statement inside one.
- Operators come from `@expressive/sql`: `isIn notIn isLike greaterThan lessThan notEqual isNull`, as `{ age: greaterThan(17) }`.
- `one(User)` takes an id, a row or an entity. `tasks = many(Task)` on a class is the list pointing back at it: `await project.tasks`.

**Pages**
- `Frame` wraps the routes below, `Index` is the route's own page, `Default` an unknown path or a thrown `NotFound`. A param is a field: `id = 0` makes it a number.
- `query` on a Route is the address: a write navigates and Back restores it. `this.go('/tool/3')` moves, `this.reset()` builds the page again. `go(to, true)` adds no step to history, as for each letter of the filter above.
- `router = get(Router)`, from `@expressive/web`, is the whole app's address in any class a page renders: `path`, `url`, `query`, `go`.
- `throw new Redirect('/sign-in')` (from `@expressive/web`) while rendering, in a page's `new()` or from a server call goes there instead. Read the session while rendering where signing out must move the page.
- `<Link to="/tool/3">` is a link within the app.
- Events are native: `onInput` for each key, `onChange` when done. `value` and `checked` follow state, `<select value>` included. Attributes are DOM property names: `className`, `htmlFor`, `autocomplete`.

**Style**
- `style(X, map)` sits below `X`. Bare keys style its root, `_ul` every `<ul>` it writes, `_big` elements marked `_big` or `_big={condition}`. They stop at child components, `Link` included: `_a` misses it, so write `<Link _back …>` and style `_back`.
- Lengths are numbers in px and lists are sequences: `padding: [8, 16]`, `border: [1, 'solid', $.line]`. `':hover'` and `'@media …'` nest - any other selector key (`'& input'`) throws when rendered, so nest `_input`. Methods of the `Css` class are your own shorthands, used as keys (`row: 12`), never called on `$`.
- A value that changes per render goes in the `style` prop.

## Check it

`npm run build` finds type errors. Call the server with curl: `POST /api/loans/lend` with a JSON object of its parameters, `{ "id": 1, "borrower": "Bo" }`. Don't write a stand-in for a browser. To run one class without a page, give it what it looks up, in a file Bun runs: `new Context({ Router, Route, account: Account.new({ user }) }).push(Tools).get(Tools)` - `Context` from `@expressive/mvc`, `Router` and `Route` from `@expressive/web` - then `tools.route.go('/?q=saw')` and, once loaded, `tools.shown`. It reads the real `api/`, so insert `user` and its tools first. With the dev server running, `expressive-inspect` reads and drives the live page.

## Beyond this page

| For | Read |
| --- | --- |
| Forms with many fields, dialogs, selects, dates, tables | `@expressive/ui` (`expressive-ui`) |
| Joins, groups and sums in the database | `expressive-orm/SKILL.md#query` |
| A rule or hook this page doesn't cover | `expressive-orm/SKILL.md#rules` |
| Retries, limits, waiting on people | `expressive-steps` |
| Routes for other programs, uploads, webhooks | [api.md](api.md) |
| Workers, Bun, middleware, scheduled jobs | [server.md](server.md) |
| Static pages, images, head tags | [document.md](document.md) |
| Themes, sharing styles, a style that loses | `expressive-dom/styles.md` |
| Keyed collections, context, lifecycle | `expressive-mvc` |
