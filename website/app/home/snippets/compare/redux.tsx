import { configureStore, createSlice } from '@reduxjs/toolkit';
import { Provider, useDispatch, useSelector } from 'react-redux';
import React, { useState } from 'react';

const slice = createSlice({
  name: 'fooBarBaz',
  initialState: { foo: 0, bar: 'hello', baz: true },
  reducers: {
    bump: (s) => { s.foo++; },
  },
});

type State = ReturnType<typeof slice.reducer>;

function useFooBarBaz() {
  const foo = useSelector((s: State) => s.foo);
  const bar = useSelector((s: State) => s.bar);
  const baz = useSelector((s: State) => s.baz);
  const dispatch = useDispatch();
  const bump = () => dispatch(slice.actions.bump());

  return { foo, bar, baz, bump };
}

function Widget() {
  const { foo, bar, baz, bump } = useFooBarBaz();

  return (
    <button onClick={bump}>
      {foo} · {bar} · {String(baz)}
    </button>
  );
}

function App() {
  const [store] = useState(() =>
    configureStore({ reducer: slice.reducer }));

  return (
    <Provider store={store}>
      <Widget />
    </Provider>
  );
}
