import { Component } from '@expressive/mvc';

import { Icon } from '../icon';
import { fade } from '../style';
import { style } from './style';

function Stage({ children }: { children?: Component.Node }) {
  return <div>{children}</div>;
}

style(Stage, ($) => ({
  display: 'grid',
  alignContent: 'center',
  justifyItems: 'center',
  gap: 20,
  height: '100%',
  minHeight: 200,
  padding: 24,
  $md: { minHeight: 240 },
  background: `radial-gradient(closest-side, ${fade($.purple, 9)}, transparent)`
}));

/** Says what the press does, as it would be written. */
function Call({
  children,
  disabled,
  onClick
}: {
  children?: Component.Node;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

style(Call, ($) => ({
  _button: {
    padding: [8, 18],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: '20px',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 44 },
    transition: { background: 150 },
    ':hover': { background: $.fill },
    ':disabled': { opacity: 0.5 }
  }
}));

const TITLES = ['Call Ann', 'Book the train', 'Water the plants', 'Pay rent'];

/** A table as the database has it, and what the calls beside it do there. */
export class Tasks extends Component {
  rows = [false, true];

  get full() {
    return this.rows.length == TITLES.length;
  }

  get open() {
    return this.rows.indexOf(false);
  }

  add() {
    this.rows = this.full ? [false] : [...this.rows, false];
  }

  finish() {
    this.rows = this.rows.map((done, i) => done || i == this.open);
  }

  render() {
    const { add, finish, full, open, rows } = this;

    return (
      <Stage>
        <table aria-label="task">
          <thead>
            <tr>
              <th>id</th>
              <th _wide>title</th>
              <th>done</th>
            </tr>
          </thead>
          <tbody>
            {TITLES.map((title, i) => (
              <tr _empty={i >= rows.length} key={title}>
                <td>{i + 1}</td>
                <td>{title}</td>
                <td _done={rows[i]}>{String(!!rows[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div _calls>
          <Call onClick={add}>{full ? 'Start over' : 'Task.new()'}</Call>
          <Call disabled={open < 0} onClick={finish}>
            set({'{ done: true }'})
          </Call>
        </div>
      </Stage>
    );
  }
}

style(Tasks, ($) => ({
  _table: {
    width: '100%',
    maxWidth: 340,
    fontFamily: $.mono,
    fontSize: '13px',
    textAlign: 'start',
    background: $.paper,
    edge: true,
    borderRadius: 12,
    borderSpacing: 0
  },
  _th: {
    padding: [10, 14],
    textAlign: 'start',
    fontWeight: 500,
    color: $.soft,
    edge: 'Bottom'
  },
  _wide: { width: '100%' },
  _td: { padding: [8, 14], whiteSpace: 'nowrap' },
  _done: { color: $.accent },
  _empty: { visibility: 'hidden' },
  _calls: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8
  }
}));

export class Shared extends Component {
  reply = '';
  private sends = 0;

  async share() {
    const send = ++this.sends;

    this.reply = 'Sending…';
    await new Promise((done) => setTimeout(done, 600));
    if (send == this.sends) this.reply = 'Sent to ann@example.com';
  }

  render() {
    const { reply, share } = this;

    return (
      <Stage>
        <Call onClick={share}>share(1, 'ann@…')</Call>
        <output>{reply || 'Nothing sent yet'}</output>
      </Stage>
    );
  }
}

style(Shared, ($) => ({ _output: { color: $.soft } }));

export class Plans extends Component {
  yearly = false;

  render() {
    const { is, yearly } = this;

    return (
      <Stage>
        <div _plan>
          <button
            _pick
            _on={!yearly}
            type="button"
            aria-pressed={!yearly}
            onClick={() => (is.yearly = false)}>
            Monthly
          </button>
          <button
            _pick
            _on={yearly}
            type="button"
            aria-pressed={yearly}
            onClick={() => (is.yearly = true)}>
            Yearly
          </button>
        </div>
      </Stage>
    );
  }
}

style(Plans, {
  _plan: { display: 'flex' },
  _pick: {
    padding: [6, 14],
    fontWeight: 700,
    borderRadius: 99,
    transition: { background: 150, color: 150 }
  },
  _on: { color: 'white', background: 'rebeccapurple' }
});

export function Inbox() {
  return (
    <Stage>
      <div _mail>
        <div _head>
          <strong>Receipt</strong>
          <small>You paid $20</small>
        </div>
        <div _body>
          <b>Thank you</b>
          <span>You paid $20.</span>
          <span _button>View order</span>
        </div>
      </div>
    </Stage>
  );
}

style(Inbox, ($) => ({
  _mail: {
    width: '100%',
    maxWidth: 280,
    background: $.paper,
    edge: true,
    borderRadius: 12
  },
  _head: { display: 'grid', padding: [12, 16], edge: 'Bottom' },
  _small: { color: $.soft },
  _body: {
    display: 'grid',
    justifyItems: 'center',
    gap: 10,
    padding: [20, 16, 24]
  },
  _b: { fontSize: '1.25rem' },
  _button: {
    marginTop: 4,
    padding: [8, 16],
    fontSize: '0.875rem',
    fontWeight: 600,
    color: $.paper,
    background: $.ink,
    borderRadius: 8
  }
}));

const STEPS = [
  { label: 'pay', note: '$20 charged' },
  { label: 'ship', note: 'no courier', failed: true },
  { label: 'reset', note: '$20 refunded' }
];

export class Ordered extends Component {
  at = 0;
  private runs = 0;

  async order() {
    const run = ++this.runs;

    for (let at = 0; at <= STEPS.length; at++) {
      if (run != this.runs) return;

      this.at = at;
      await new Promise((done) => setTimeout(done, 550));
    }
  }

  render() {
    const { at, order } = this;

    return (
      <Stage>
        <ol>
          {STEPS.map(({ label, note, failed }, i) => (
            <li _step _reached={i < at} key={label}>
              <span _dot _failed={failed && i < at}>
                {i < at && <Icon of={failed ? 'close' : 'check'} size={12} />}
              </span>
              <code>{label}</code>
              <small>{note}</small>
            </li>
          ))}
        </ol>
        <Call onClick={order}>order.run()</Call>
      </Stage>
    );
  }
}

style(Ordered, ($) => ({
  _ol: {
    display: 'grid',
    gap: 14,
    width: '100%',
    maxWidth: 240,
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  _step: { row: 12, opacity: 0.4, transition: { opacity: 200 } },
  _reached: { opacity: 1 },
  _dot: {
    display: 'grid',
    placeItems: 'center',
    width: 22,
    height: 22,
    color: 'white',
    background: $.purple,
    borderRadius: 99
  },
  _failed: { background: '#e5484d' },
  _small: { marginInlineStart: 'auto', fontSize: '0.875rem', color: $.soft }
}));
