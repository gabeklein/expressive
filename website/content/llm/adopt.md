# Adopting in an existing React app

What to keep, what to bridge and where to start, for an app that already has a store, a query library, a router and a component library. The install is two packages, and nothing else has to change:

```bash
npm install @expressive/mvc @expressive/react
```

```ts
import '@expressive/react';   // once, in the entry module
```

Under Vite, add `@expressive/react/vite` beside `@vitejs/plugin-react` for hot reload that keeps state.

## What happens to each library

| You have | Do | Why |
| --- | --- | --- |
| TanStack Query, SWR, RTK Query | Keep | They cache an API you don't own. Pass data and mutations into a class as props |
| React Router, Next.js or another router | Keep | Read its hooks in a function component and pass params down. `@expressive/url` is a separate decision |
| MUI, shadcn/ui, any component library | Keep | A `render()` returns ordinary JSX |
| react-hook-form | Keep on forms that work | A new form can be a `Component`: fields are state, a getter is validity. There is no resolver ecosystem or field registration |
| Zustand, Jotai | Keep stores that work | Replace one when it needs selectors everywhere, talks to other stores, or belongs to one screen - it becomes a `Model` |
| React context with a memoized value | Replace as you touch it | `<Component for={Model}>` provides it, and readers update per field |
| `useState`, `useEffect`, `useCallback` clusters | Replace | This is where the gain is |

Hooks keep working: in function components, and at the top of a Component's `render()`.

## The first step

Pick one component that hurts: several related `useState` calls, effects that set state, handlers passed down. Leave its data fetching where it is, and move the rest into a class.

```tsx
import { Component } from '@expressive/mvc';
import { Alert, Button, TextField } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type Order, api } from './api';

// Hooks stay here: the query, the mutation, the route param.
export function OrderPage({ id }: { id: string }) {
  const client = useQueryClient();
  const { data: order } = useQuery({ queryKey: ['order', id], queryFn: () => api.order(id) });
  const { mutateAsync } = useMutation({
    mutationFn: (note: string) => api.approve(id, note),
    onSuccess: () => client.invalidateQueries({ queryKey: ['order', id] })
  });

  return order ? <OrderReview key={id} order={order} approve={mutateAsync} /> : null;
}

// What was useState, useEffect and useCallback is here.
class OrderReview extends Component {
  order?: Order = undefined;                                  // props land on fields
  approve?: (note: string) => Promise<unknown> = undefined;

  note = '';
  busy = false;
  error = '';

  protected new() {
    this.get(({ note }) => {                                  // reruns when note changes
      if (!note) return;

      const warn = (event: BeforeUnloadEvent) => event.preventDefault();

      window.addEventListener('beforeunload', warn);
      return () => window.removeEventListener('beforeunload', warn);
    });
  }

  async submit() {
    this.busy = true;
    this.error = '';

    try {
      await this.approve!(this.note);
      this.note = '';
    } catch (error) {
      this.error = (error as Error).message;
    } finally {
      this.busy = false;
    }
  }

  render() {
    const { order, note, busy, error, submit } = this;

    return (
      <>
        <h1>Order {order!.id}</h1>
        {order!.note && <p>{order!.note}</p>}
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="Note" value={note} onChange={(event) => (this.note = event.target.value)} />
        <Button disabled={busy} onClick={submit}>Approve</Button>
      </>
    );
  }
}
```

`submit` can be tested with no renderer: `OrderReview.new({ approve })`, call it, read `error`.

Then judge it: fewer effects, a smaller diff for the next change, a test that needs no DOM. If those don't show on a component that hurt, stop there - nothing else depends on it.

## After that

- Trying it out: one component at a time, wherever it hurts.
- Committed to converting a whole area: start from the page and work down, leaving small inputs and menus on hooks. The [refactoring guide](/llm/expressive-react/refactor.md) is the full algorithm, with a review checklist.
- When extracted views need the same state, they call `OrderReview.get()` instead of taking props.

The [audit guide](/llm/expressive-mvc/examples/audit.md) helps find candidates, and lists when to leave an app alone.

## Going further without leaving React

- **Styles.** `style()` maps scoped to a component, on React 19.
- **Your own backend.** `@expressive/rpc` gives a Vite 8 React app typed server calls. With `@expressive/sql` or `@expressive/postgres`, a React component can import an entity class from the server and use its rows as live instances - the same page code as in [stack.md](/llm/stack.md#the-whole-app), under `rpc()` in place of `web`.
- **Not `@expressive/web`, `mdx` or `email` pages.** Those render with `@expressive/dom`, which cannot use React components.
