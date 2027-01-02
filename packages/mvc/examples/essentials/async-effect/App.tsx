import './App.css';

import { Component } from '@expressive/mvc';

const NAMES = [
  'Ada Lovelace',
  'Alan Turing',
  'Barbara Liskov',
  'Donald Knuth',
  'Edsger Dijkstra',
  'Frances Allen',
  'Grace Hopper',
  'Katherine Johnson',
  'Linus Torvalds',
  'Margaret Hamilton'
];

export default class Search extends Component {
  query = '';
  results: string[] = [];
  keystrokes = 0;
  lookups = 0;

  protected new() {
    this.get(async ({ query }) => {
      this.lookups++;

      await new Promise((done) => setTimeout(done, 600));

      const match = query.toLowerCase();

      this.results = NAMES.filter((name) => name.toLowerCase().includes(match)).slice(0, 5);
    });
  }

  search(event: { currentTarget: { value: string } }) {
    this.keystrokes++;
    this.query = event.currentTarget.value;
  }

  render() {
    const { query, results, keystrokes, lookups } = this;

    return (
      <>
        <input placeholder="Search names" value={query} onInput={this.search} />
        <p className="tally">
          Keystrokes: {keystrokes} · Lookups: {lookups}
        </p>
        <ul className="results">
          {results.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </>
    );
  }
}
