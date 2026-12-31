import { createStore, useStore } from 'zustand';
import React, { useState } from 'react';

const makeStore = () => createStore(set => ({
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
