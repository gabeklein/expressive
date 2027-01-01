import { createStore, useStore } from 'zustand';
import React, { useState } from 'react';

type State = { foo: number; bar: string; baz: boolean; bump(): void };

const makeStore = () => createStore<State>(set => ({
  foo: 0, bar: 'hello', baz: true,
  bump: () => set(s => ({ foo: s.foo + 1 })),
}));

function useFooBarBaz() {
  const [store] = useState(makeStore);
  return useStore(store);
}

function Widget() {
  const { foo, bar, baz, bump } = useFooBarBaz();

  return (
    <button onClick={bump}>
      {foo} · {bar} · {String(baz)}
    </button>
  );
}
