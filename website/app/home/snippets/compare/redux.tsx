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

function useFooBarBaz() {
  const { foo, bar, baz } = useSelector(s => s);
  const dispatch = useDispatch();
  const bump = () => dispatch(slice.actions.bump());

  return { foo, bar, baz, bump };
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
