import React from 'react';

interface State {
  foo: number;
  bar: string;
  baz: boolean;
}

class FooBarBaz extends React.Component<{}, State> {
  state = { foo: 0, bar: 'hello', baz: true };

  bump = () => {
    this.setState(({ foo }) => ({ foo: foo + 1 }));
  };

  render() {
    const { foo, bar, baz } = this.state;

    return (
      <button onClick={this.bump}>
        {foo} · {bar} · {String(baz)}
      </button>
    );
  }
}
