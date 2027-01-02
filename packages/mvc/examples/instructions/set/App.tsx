import './App.css';

import { Component, set } from '@expressive/mvc';

export default class Account extends Component {
  name = set('guest', (next) => {
    if (next.length > 12) throw false;
  });

  query = set('', (next) => {
    this.result = 'typing…';

    const timer = setTimeout(() => {
      this.result = next ? `searching “${next}”` : 'idle';
    }, 500);

    return () => clearTimeout(timer);
  });

  result = 'idle';

  render() {
    const { name, query, result } = this;

    return (
      <>
        <label>
          Display name <small>(max 12 chars — extra input is rejected)</small>
          <input value={name} onInput={(e) => (this.name = e.currentTarget.value)} />
        </label>

        <label>
          Search <small>(debounced 500ms by the callback’s cleanup)</small>
          <input value={query} onInput={(e) => (this.query = e.currentTarget.value)} />
        </label>

        <p className="result">{result}</p>
      </>
    );
  }
}
