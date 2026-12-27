# `def` - Custom Instruction

Runnable source: [`def`](https://expressive.dev/examples/instructions/def) - a complete working program, served as HTML.

```ts
import { def } from '@expressive/mvc';
```

Low-level primitive for custom property behavior during initialization. Every other instruction (`get`, `set`, `ref`, `map`, `has`) is built on `def`.

## Usage

```ts
class FormState extends Model {
  custom = def((key, subject, state) => {
    // key: property name (string)
    // subject: the instance
    // state: the internal store (Model.Values<T>)
    return { value: computedValue };
  });
}
```

The factory runs during instance initialization (via `Model.on`), after the property's symbol placeholder is deleted.

## Return Values

```ts
// nothing - side effect only, no property configured
custom = def((key, subject) => {});

// cleanup function - runs on destroy
custom = def((key, subject) => {
  const interval = setInterval(poll, 1000);
  return () => clearInterval(interval);
});

// configuration object
custom = def<string>((key, subject) => ({
  value: 'initial', // initial property value
  enumerable: true, // appear in Object.keys()
  get: (subscriber, read) => v, // custom getter (subscriber if in tracked context; read() is the default read)
  set: (next, prev) => {}, // custom setter
  init: async () => {}, // after constructor args - a promise holds ready
  destroy: () => {} // cleanup on destruction
}));
```

A getter that runs side effects, then defers to the default read - suspend until assigned, reject with the destroy cause:

```ts
user = def<User>((key, self) => {
  let loading: Promise<void> | undefined;

  return {
    get: (_, read) => {
      loading ||= load(self);
      return read();
    }
  };
});
```

Per-option contract: JSDoc on hover, or `node_modules/@expressive/mvc/dist/field/def.d.ts`.

## Overrides - `def(this)`

A subclass field of the same name replaces an instruction before it runs - silently. A base class whose instructions carry behavior claims them in its constructor:

```ts
class Mesh extends Model {
  geometry = def<Geometry>((key, self, state) => {
    if (key in state) object.geometry = state[key];

    return { set: (next) => void (object.geometry = next) };
  });

  constructor(...args: Model.Args) {
    super(...args);
    def(this);
  }
}
```

It covers every instruction on the instance so far, inherited ones included. Each class declaring its own calls it again. What a subclass then declares:

- **plain value** - replaces `value`; the factory runs and finds it in `state[key]`. `set` is not called for it. Assign `state[key]` to change it, or delete it to keep it out of the store.
- **another instruction** - defines the field. The claimed factory still runs, its `set` called for each value the field holds, as an effect; `value` and `get` are unused.
- **`undefined`** - no override, so a type-only redeclaration is harmless.

`def(factory, { overridden(key, next) {} })` decides otherwise - `next` is the value, or a symbol for an instruction. Return `true` to discard the override with a warning, `false` to give up the field, throw to fail activation. The most derived instruction is asked first, so the base class has the last word.

Claimed built-ins: `set` keeps its callback, and without one gives way to another instruction. A computed gives way to an instruction and throws for a plain value. `ref`, `get`, `has` and `map` throw for either.

## Snapshot Opt-Out

A value with no exportable form - a handle, a lazy relation - declares it with `get(): never { throw false }`. Snapshots omit it, Model, `map()` and `has()` alike, and `Model.Export` types it `never`. A `false` thrown from deeper in the body counts too; any other throw propagates. `ref(this)` works this way. Meant for instruction values; using it elsewhere is allowed, at your own risk.

```ts
class Handle {
  get(): never {
    throw false;
  }
}
```

## Child Instance (No Instruction Needed)

Nest instances by direct assignment (`child = new Child()`) - auto-parented, activated, and destroyed with the parent. See [state.md](../state/state.md#child-instances).
