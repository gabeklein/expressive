import { Component } from '@expressive/mvc';

import { style } from '../home/style';

/** What `greet.ts` beside it prints, as it was run. */
const RUNS: Record<string, string> = {
  'Ann -n 2 --loud': 'HELLO, ANN!\nHELLO, ANN!',
  '--help': `Usage: greet [options] <name>

Say hello.

Arguments:
  <name>  who to greet

Options:
  -n, --times <number>  how often (default: 1)
  --loud                in capitals
  -h, --help            show this help`,
  'Ann -n x': `--times: "x" is not a number.
Usage: greet [options] <name>`
};

/** Ways to call the command above it. */
export class Tries extends Component {
  args = '--help';

  render() {
    const { args, is } = this;

    return (
      <div _both>
        <div _ways>
          {Object.keys(RUNS).map((each) => (
            <button
              _way
              _on={each == args}
              key={each}
              type="button"
              aria-pressed={each == args}
              onClick={() => (is.args = each)}>
              {each}
            </button>
          ))}
        </div>
        <pre _shell aria-live="polite">
          <b>$ node greet.ts {args}</b>
          {`\n${RUNS[args]}`}
        </pre>
      </div>
    );
  }
}

style(Tries, ($) => ({
  _both: {
    overflow: 'hidden',
    marginTop: 16,
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  },
  _ways: { display: 'flex', flexWrap: 'wrap', gap: 6, padding: 12 },
  _way: {
    padding: [4, 12],
    fontFamily: $.mono,
    fontSize: '12.5px',
    lineHeight: '20px',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 40 },
    ':hover': { background: $.fill }
  },
  _on: {
    color: $.paper,
    background: $.ink,
    ':hover': { background: $.ink }
  },
  _shell: {
    minHeight: 268,
    margin: 0,
    padding: [14, 20, 16],
    overflowX: 'auto',
    fontFamily: $.mono,
    fontSize: '12.5px',
    lineHeight: 1.6,
    color: $.soft,
    background: $.fill,
    edge: 'Top',
    _b: { fontWeight: 500, color: $.ink }
  }
}));
