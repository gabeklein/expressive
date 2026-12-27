import { useSelector, useStore } from '@xstate/store-react';
import React from 'react';

function Widget() {
  const store = useStore({
    context: { foo: 0, bar: 'hello', baz: true },
    on: {
      bump: context => ({ ...context, foo: context.foo + 1 }),
    },
  });

  const { foo, bar, baz } = useSelector(store, s => s.context);

  return (
    <button onClick={() => store.trigger.bump()}>
      {foo} · {bar} · {String(baz)}
    </button>
  );
}
