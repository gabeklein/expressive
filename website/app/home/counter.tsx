import { Component, Model, get } from '@expressive/mvc';

import { Open } from './open';
import { Snippet } from './snippet';
import wide from './snippets/counter.tsx?snippet';
import narrow from './snippets/counter-narrow.tsx?snippet';
import { style } from './style';
import { Trace } from './trace';

/** A counter beside its source, which counts along. */
export class Counter extends Component {
  wide = wide;
  narrow = narrow;
  count = 0;
  clicks = 0;
  hue = 260;
  trace = new Trace();
  comment = new Comment();

  increment() {
    const { comment, trace } = this;
    const count = ++this.clicks;

    this.hue = Math.floor(Math.random() * 360);
    comment.clicked = true;
    comment.type('// Update values, update components!');
    trace.play([
      [0, 'handler'],
      [70, 'assignment'],
      [32, () => trace.write('count', String(count))],
      [14, 'field'],
      [48, 'destructure'],
      [48, 'jsx'],
      [32, () => (this.count = count)],
      [14, 'output']
    ]);
  }

  render() {
    const { clicks, count, hue, increment, narrow, trace, wide } = this;

    return (
      <div ref={trace.root}>
        <Snippet _wide of={wide} />
        <Snippet _narrow of={narrow} />
        <div _below>
          <button
            data-mark="output"
            type="button"
            style={{ '--hue': hue }}
            onClick={increment}>
            {clicks > 0 && <span _ring key={clicks} aria-hidden="true" />}
            Clicked {count} times
          </button>
          <Open _open example="essentials/counter" />
        </div>
      </div>
    );
  }
}

style(Counter, ($) => ({
  _wide: { display: 'none', $md: { display: 'block' } },
  _narrow: { $md: { display: 'none' } },
  _below: {
    row: 16,
    justifyContent: 'space-between',
    marginTop: 20
  },
  _button: {
    flex: 'none',
    position: 'relative',
    margin: 0,
    padding: [8, 20],
    fontFamily: $.mono,
    fontSize: '0.875rem',
    lineHeight: '20px',
    background: `color-mix(in oklab, ${$.paper} 70%, transparent)`,
    edge: true,
    borderRadius: 99,
    boxShadow:
      '0 1px 2px hsl(var(--hue) 70% 45% / 0.08), inset 0 0 0 1px hsl(var(--hue) 75% 60% / 0.18)',
    transition: { background: 150 },
    ':hover': { background: $.fill }
  },
  _ring: {
    position: 'absolute',
    inset: -3,
    border: '2px solid hsl(var(--hue) 82% 58% / 0.7)',
    borderRadius: 99,
    animation: 'ring 420ms ease-out forwards',
    $still: { display: 'none' }
  },
  _open: { margin: [0, 8, 0, 0] }
}));

/** The comment in the source, typed as if by someone there. */
class Comment extends Model {
  counter = get(Counter);
  clicked = false;
  text = '';
  timer = 0;

  protected new() {
    this.get(() => {
      const hint = () => {
        if (!this.clicked) this.type('// Try clicking below!');
      };

      addEventListener('scroll', hint, { passive: true, once: true });

      return () => {
        removeEventListener('scroll', hint);
        clearInterval(this.timer);
      };
    });
  }

  type(text: string) {
    if (text == this.text) return;

    const { trace } = this.counter;
    const { matches: still } = matchMedia('(prefers-reduced-motion: reduce)');
    let length = still ? text.length : 2;

    const type = () => {
      trace.write('comment', text.slice(0, length));
      if (length++ >= text.length) clearInterval(this.timer);
    };

    this.text = text;
    clearInterval(this.timer);
    this.timer = window.setInterval(type, 24);
    type();
  }
}
