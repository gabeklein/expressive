import { makeAutoObservable } from 'mobx';
import { observer } from 'mobx-react-lite';
import React, { useState } from 'react';

class FooBarBaz {
  foo = 0;
  bar = 'hello';
  baz = true;

  constructor() {
    makeAutoObservable(this);
  }

  bump() {
    this.foo++;
  }
}

const Widget = observer(() => {
  const [state] = useState(() => new FooBarBaz());

  return (
    <button onClick={() => state.bump()}>
      {state.foo} · {state.bar} · {String(state.baz)}
    </button>
  );
});
