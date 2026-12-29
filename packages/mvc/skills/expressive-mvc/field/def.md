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

## Redeclared by a Subclass

A subclass field of the same name replaces an instruction before it runs - silently. `def(this)` in the declaring class's constructor keeps it: a plain value becomes its starting value, found in `state[key]`; another instruction defines the field while this one's `set` receives each value. `def(factory, { overridden })` discards or rejects. See [extending.md](../extending.md).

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
