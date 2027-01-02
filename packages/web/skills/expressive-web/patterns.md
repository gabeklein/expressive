# App patterns

One app, signed in or out, with a list filtered by the URL.

## Signed in or out

The session is one component around every page. A required field holds the screen until it is known; `null` is signed out.

```tsx
// app/session.tsx
import { Component, set } from '@expressive/mvc';

import { session } from '../api/session';
import Login from './ui/login';

export default class Session extends Component {
  fallback = <p>Loading…</p>;
  user = set(() => session(), true);     // null when signed out

  render() {
    return this.user ? this.props.children : <Login />;
  }
}
```

```tsx
// app/index.tsx
import { Component } from '@expressive/mvc';
import { Link, Route } from '@expressive/web';

import Session from './session';

export default class App extends Route {
  Frame({ children }: { children?: Component.Node }) {
    return <Session>{children}</Session>;
  }

  Index() {
    return <Link to="/items">Items</Link>;
  }
}
```

- Signed out, no page renders, so no page module loads and no entity class it imports asks the server for its schema. Import entities in pages, not in the root, session or sign-in modules.
- Assigning `user` switches the screen, both ways. A guard in `new()` runs once per instance and would miss a sign-out.
- This hides pages; it protects nothing. Gates guard calls, an entity's rules guard its rows.
- Build with `expressive dev build --no-html`: prerendered pages would all hold the loading screen.

## Form

Pending and error are fields; a refused call leaves the inputs as they were.

```tsx
// app/ui/login.tsx
import { Component, get } from '@expressive/mvc';

import { signIn } from '../../api/session';
import Session from '../session';

export default class Login extends Component {
  session = get(Session);
  email = '';
  password = '';
  pending = false;
  error = '';

  get valid() {
    return this.email.includes('@') && !!this.password;
  }

  async submit(event: Event) {
    event.preventDefault();

    if (!this.valid || this.pending) return;

    this.pending = true;
    this.error = '';

    try {
      this.session.user = await signIn(this.email, this.password);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Sign in failed';
    } finally {
      this.pending = false;
    }
  }

  render() {
    const { email, password, valid, pending, error, submit } = this;

    return (
      <form onSubmit={submit}>
        <input type="email" value={email} onInput={(e) => (this.email = e.currentTarget.value)} />
        <input type="password" value={password} onInput={(e) => (this.password = e.currentTarget.value)} />
        {error && <p role="alert">{error}</p>}
        <button disabled={!valid || pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
      </form>
    );
  }
}
```

`signIn` throws `new Unauthorized('Wrong email or password')`: the `HttpError` family crosses with its message, as does an `Error` subclass the module exports; any other error is a plain 500 ([api.md](api.md)).

## List filtered by the URL

```tsx
// app/(items)/index.tsx
import { set } from '@expressive/mvc';
import { Route } from '@expressive/web';

import { Item } from '../../api/items';

export default class Items extends Route {
  items = set(() => Item.load(), true);

  get visible() {
    const done = this.query.get('show') === 'done';

    return this.items.filter((item) => item.done === done);
  }

  Index() {
    const { query, visible } = this;

    return (
      <main>
        <button onClick={() => query.set('show', 'done')}>Done</button>
        <button onClick={() => query.delete('show')}>Open</button>
        <button onClick={() => this.reset()}>Refresh</button>
        <ul>{visible.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
      </main>
    );
  }
}
```

- `query` is the Router's live map: a write navigates, and Back restores the filter.
- Read `query` and fields in the getter itself - a method it calls does not subscribe.
- `reset()` builds the Route again and loads afresh. To keep the old rows on screen meanwhile, load into a field from a method, with `pending` as above.
- Nothing is cached between visits. Hold the rows on a Route above to keep them while moving below it.
