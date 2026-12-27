import { Component } from '@expressive/mvc';

import { Open } from './open';
import { Section } from './section';
import { Snippet } from './snippet';
import source from './snippets/tip.tsx?snippet';
import { style } from './style';
import { Trace } from './trace';

export function Viewed() {
  return (
    <Section id="component" shaded>
      <div _grid>
        <div _pitch>
          <h2>Component is a Model with a view.</h2>
          <p _lead>
            <code>Component</code> extends <code>Model</code> for self-contained
            (<a href="#molecules">or extensible</a>) display logic. It's
            renderable in JSX. Fields drive getters and <code>render()</code>{' '}
            method directly - destructure <code>this</code> as you would use
            hook.
          </p>
          <p _lead>
            A Component provides itself too, accessible to children without prop
            drilling.
          </p>
        </div>
        <Tip />
      </div>
    </Section>
  );
}

style(Viewed, {
  _grid: {
    display: 'grid',
    gap: 48,
    $lg: { gridTemplateColumns: '2fr 3fr', alignItems: 'center' }
  },
  _pitch: { $lg: { transform: 'translateY(-24px)' } },
  _h2: { marginBottom: 16 },
  _lead: { ':not(:last-child)': { marginBottom: 16 } },
  _a: { textDecoration: 'underline', textUnderlineOffset: 2 }
});

type Input = 'bill' | 'tipPercent';

/** A calculator under its source, which holds the same numbers. */
class Tip extends Component {
  bill = 50;
  tipPercent = 18;
  trace = new Trace();

  get tip() {
    return (this.bill * this.tipPercent) / 100;
  }

  get total() {
    return this.bill + this.tip;
  }

  update(input: Input, value: number) {
    const { trace } = this;

    this[input] = value;
    trace.write(input, String(value));
    trace.write('note-tip', `// -> ${this.tip.toFixed(2)}`);
    trace.write('note-total', `// -> ${this.total.toFixed(2)}`);
    this.explain(input, 400);
  }

  explain(input: Input, delay = 0) {
    this.trace.play([
      [delay, `${input}-input`],
      [80, `${input}-field`],
      [50, 'tip'],
      [50, 'total'],
      [50, 'destructure'],
      [50, 'jsx']
    ]);
  }

  render() {
    const { bill, explain, tip, tipPercent, total, trace, update } = this;

    return (
      <div _tip ref={trace.root}>
        <Snippet of={source} />
        <div _form>
          <label>
            $
            <input
              _bill
              type="number"
              inputMode="decimal"
              min={0}
              value={bill}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={() => explain('bill')}
              onInput={(event) => update('bill', +event.currentTarget.value)}
            />
          </label>
          <label _range>
            {tipPercent}%
            <input
              type="range"
              min={0}
              max={30}
              value={tipPercent}
              onInput={(event) =>
                update('tipPercent', +event.currentTarget.value)
              }
              onKeyUp={() => explain('tipPercent')}
              onPointerUp={() => explain('tipPercent')}
            />
          </label>
          <span _sum>
            tip {tip.toFixed(2)} · total {total.toFixed(2)}
          </span>
        </div>
        <Open example="essentials/computed" />
      </div>
    );
  }
}

style(Tip, ($) => ({
  _tip: { minWidth: 0 },
  _form: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: [8, 16],
    marginTop: 16,
    padding: [12, 16],
    fontFamily: $.mono,
    fontSize: '0.875rem',
    edge: true,
    borderRadius: 8
  },
  _label: { row: 8 },
  _range: { flex: 1, minWidth: 128, _input: { flex: 1, minWidth: 80 } },
  _bill: {
    width: 64,
    padding: [4, 8],
    font: 'inherit',
    fontSize: '1rem',
    color: 'inherit',
    background: 'none',
    edge: true,
    borderRadius: 4,
    $sm: { fontSize: '0.875rem' }
  },
  _sum: {
    flexBasis: '100%',
    textAlign: 'center',
    whiteSpace: 'nowrap',
    $sm: { flexBasis: 'auto', marginLeft: 'auto' }
  }
}));
