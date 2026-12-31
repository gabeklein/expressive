<h1 align="center">@expressive/app</h1>

<p align="center">
  Native apps on Expressive: pages from files and server calls, rendered to NativeScript views.
</p>

---

> Experimental and unreleased. It runs on the iOS simulator; Android and real devices are untested.

```
app/index.tsx          the first screen
app/(order)/[id].tsx   /order/7
api/orders.ts          server functions, called like local ones
index.ts               the app's id and its server's settings
```

```tsx
// app/(order)/[id].tsx
import { Route } from '@expressive/app';
import { set } from '@expressive/mvc';
import { total } from '../../api/orders';

export default class Order extends Route {
  id = '';
  amount = set(() => total(this.id), true);

  render() {
    return (
      <stackLayout>
        <label>Order {this.id}: {this.amount}</label>
        <button onTap={() => this.go('/')}>Home</button>
      </stackLayout>
    );
  }
}
```

Setup, running, builds and conventions: [skills/expressive-app/SKILL.md](skills/expressive-app/SKILL.md).
