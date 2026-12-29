# Base Classes - `def(this)`

Runnable source: [`def-override`](https://expressive.dev/examples/instructions/def-override).

Fields with behavior that subclasses redeclare as plain defaults: `volume = 80` in a subclass changes the starting value and keeps the clamping, persistence or syncing the base attached.

Without it, a subclass field replaces the base's instruction before it runs - no error, behavior gone. Applies to every instruction, `set(value, callback)` included.

## Setup

Call `def(this)` in the constructor of the class declaring the instructions, after `super()`:

```ts
import { Model, def } from '@expressive/mvc';

function clamped(value: number, min: number, max: number) {
  const clamp = (next: number) => Math.min(max, Math.max(min, next));

  return def<number>((key, self, state) => {
    if (key in state) state[key] = clamp(state[key]);

    return { value, set: clamp };
  });
}

class Player extends Model {
  volume = clamped(50, 0, 100);

  constructor(...args: Model.Args) {
    super(...args);
    def(this);
  }
}

class Loud extends Player {
  volume = 500; // starts at 100, still clamped
}
```

- Claims every instruction on the instance so far - inherited ones too, `Component.fallback` included.
- Each class declaring its own instructions calls it again.
- On a `Component`, the same constructor keeps JSX prop types.
- Throws once the instance is active.

## What a subclass may declare

| Subclass field | Field is defined by | Claimed instruction |
| --- | --- | --- |
| plain value | claimed instruction | starts from that value |
| another instruction | the new instruction | observes: `set` runs for each value |
| `undefined`, or a type-only `field: T` | claimed instruction | unaffected |
| getter | - | TypeScript error; use `set((self) => ...)` |

## Writing an instruction to be redeclared

- **A plain value skips `set`.** It replaces the config's `value`. Validate or apply it in the factory: `key in state` is true only when a subclass supplied one.
- Assign `state[key]` to change it. `delete state[key]` to keep it out of the store, for a field read through `get`.
- **While observing, only `set`, `init` and `destroy` apply.** `value` and `get` are unused, and what `set` returns or rejects does not change the field.
- Observing is an effect: `set` runs after the update batches, a value from a computed or a promise arrives after activation, and nothing runs until there is one.

## Recipes

### Sync to something outside

The base writes a field to an external object. A subclass picks how the value is produced - constant, computed or async.

```ts
function title(value: string) {
  return def<string>((key, self, state) => {
    document.title = key in state ? state[key] : value;

    return { value, set: (next) => void (document.title = next) };
  });
}

class Page extends Model {
  title = title('Home');

  constructor(...args: Model.Args) {
    super(...args);
    def(this);
  }
}

class About extends Page {
  title = 'About';
}

class Inbox extends Page {
  unread = 0;
  title = set((self: this) => `Inbox (${self.unread})`);
}

class Post extends Page {
  title = set(async () => (await fetchPost()).title);
}
```

### Persist, with a default per subclass

```ts
function stored<T>(name: string, fallback: T) {
  return def<T>((key, self, state) => {
    const saved = localStorage.getItem(name);

    if (saved !== null) state[key] = JSON.parse(saved);
    else if (!(key in state)) state[key] = fallback;

    return { set: (next) => localStorage.setItem(name, JSON.stringify(next)) };
  });
}

class Settings extends Model {
  theme = stored('theme', 'light');

  constructor(...args: Model.Args) {
    super(...args);
    def(this);
  }
}

class NightSettings extends Settings {
  theme = 'dark'; // until something is saved
}
```

### Add to the base's value

```ts
function extended<T>(...base: T[]) {
  return def<T[]>((key, self, state) => {
    state[key] = [...base, ...(state[key] || [])];

    return { set: false };
  });
}

class Form extends Model {
  required = extended('email');

  constructor(...args: Model.Args) {
    super(...args);
    def(this);
  }
}

class Signup extends Form {
  required = ['password']; // ['email', 'password']
}
```

Only the most derived plain value is seen - one set by a class between is replaced by ordinary field semantics.

### Refuse

```ts
function final<T>(value: T) {
  return def<T>(() => ({ value, set: false }), {
    overridden(key) {
      throw new Error(`${this}.${key} is final.`);
    }
  });
}
```

## `overridden` - decide per override

`def(factory, { overridden(key, next) {} })` runs at activation when a claimed field was redeclared. `this` is the instance; `next` is the plain value, or a symbol for an instruction.

| Result | Outcome |
| --- | --- |
| nothing | the table above |
| `true` | override discarded, with a console warning |
| `false` | override wins, this instruction never runs |
| throw | activation fails |

With several levels, the most derived claimed instruction is asked first and the base class last - its answer stands.

## Built-in instructions, once claimed

| Instruction | Plain value | Another instruction |
| --- | --- | --- |
| `set(value)`, `set(factory)` | starting value; the factory does not run | gives way |
| `set(..., callback)` | starting value; callback kept | callback runs for each value |
| `set((self) => ...)` | throws | gives way |
| `ref`, `get`, `has`, `map` | throws | throws |

## When not to

- Behavior tied to no field - a trailing init callback to `super()` ([lifecycle.md](state/lifecycle.md)).
- A value subclasses only derive - a getter ([computed.md](state/computed.md#inheritance)).
- A class nobody extends - plain instructions suffice.
