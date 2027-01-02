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
  onClick
}: {
  children?: Component.Node;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick}>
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
    ':hover': { background: $.fill }
  }
}));

export class Notes extends Component {
  notes = [
    { text: 'Buy milk', done: true },
    { text: 'Call Ann', done: false },
    { text: 'Book the train', done: false }
  ];

  check(index: number) {
    this.notes = this.notes.map((note, i) =>
      i == index ? { ...note, done: !note.done } : note
    );
  }

  render() {
    const { check, notes } = this;

    return (
      <Stage>
        <div _list>
          {notes.map(({ text, done }, i) => (
            <label _note _done={done} key={text}>
              <input type="checkbox" checked={done} onChange={() => check(i)} />
              {text}
            </label>
          ))}
        </div>
      </Stage>
    );
  }
}

style(Notes, ($) => ({
  _list: {
    width: '100%',
    maxWidth: 280,
    background: $.paper,
    edge: true,
    borderRadius: 12
  },
  _note: {
    row: 12,
    padding: [12, 16],
    ':not(:last-child)': { edge: 'Bottom' }
  },
  _done: { color: $.soft, textDecoration: 'line-through' },
  _input: { width: 16, height: 16, margin: 0, accentColor: $.purple }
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

const POSTS: Record<string, [title: string, body: string]> = {
  hello: ['Hello, world', 'The address filled in a field.'],
  classes: ['Classes are fine', 'The same class, another address.']
};

export class Posts extends Component {
  slug = 'hello';

  render() {
    const { is, slug } = this;
    const [title, body] = POSTS[slug];

    return (
      <Stage>
        <div _window>
          <div _bar>
            {Object.keys(POSTS).map((each) => (
              <button
                _path
                _here={each == slug}
                key={each}
                type="button"
                aria-pressed={each == slug}
                onClick={() => (is.slug = each)}>
                /blog/{each}
              </button>
            ))}
          </div>
          <div _page>
            <strong>{title}</strong>
            <span>{body}</span>
          </div>
        </div>
      </Stage>
    );
  }
}

style(Posts, ($) => ({
  _window: {
    width: '100%',
    maxWidth: 320,
    background: $.paper,
    edge: true,
    borderRadius: 12
  },
  _bar: { row: 4, padding: 6, edge: 'Bottom' },
  _path: {
    padding: [6, 10],
    fontFamily: $.mono,
    fontSize: '0.75rem',
    color: $.soft,
    borderRadius: 7,
    ':hover': { color: $.ink }
  },
  _here: { color: $.ink, background: $.fill },
  _page: { display: 'grid', gap: 6, padding: [20, 20, 28] },
  _strong: { fontSize: '1.125rem' },
  _span: { color: $.soft }
}));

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
