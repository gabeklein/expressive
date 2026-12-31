import React from 'react';
import { Component } from '@expressive/mvc';

class FooBarBaz extends Component {
  foo = 0;
  bar = 'hello';
  baz = true;

  bump() {
    this.foo++;
  }

  render() {
    const { foo, bar, baz, bump } = this;

    return (
      <button onClick={bump}>
        {foo} · {bar} · {String(baz)}
      </button>
    );
  }
}
