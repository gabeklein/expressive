import { Component } from '@expressive/mvc';
import { childrenOf } from '@expressive/web/jsx-runtime';

import { Segments } from './segments';
import { style } from './style';

/** The first block beside the rest, one of which shows. On a narrow screen, one block in all. */
export class Compare extends Component {
  labels: string[] = [];
  shown = 0;
  other = 1;

  show(index: number) {
    this.shown = index;
    if (index) this.other = index;
  }

  render() {
    const { labels, other, props, show, shown } = this;
    const [first, ...rest] = childrenOf(props.children);
    const [label, ...others] = labels;

    return (
      <div _compare>
        <div _switch>
          <Segments labels={['Expressive', ...others]} at={shown} pick={show} />
        </div>
        <div _off={shown > 0}>
          <div _head>
            <strong>{label}</strong>
            <small>Expressive</small>
          </div>
          {first}
        </div>
        <div _off={!shown}>
          <div _head>
            {others.length > 1 ? (
              others.map((each, i) => (
                <button
                  _pill
                  _picked={i + 1 == other}
                  key={each}
                  type="button"
                  aria-pressed={i + 1 == other}
                  onClick={() => show(i + 1)}>
                  {each}
                </button>
              ))
            ) : (
              <strong _soft>{others[0]}</strong>
            )}
          </div>
          {rest.map((block, i) => (
            <div key={i} hidden={i + 1 != other}>
              {block}
            </div>
          ))}
        </div>
      </div>
    );
  }
}

style(Compare, ($) => ({
  _compare: {
    $gap: '0px',
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
    gap: 20,
    alignItems: 'start',
    margin: [24, 0],
    $narrow: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }
  },
  _head: {
    row: 6,
    minHeight: 40,
    marginBottom: 8,
    padding: [0, 4],
    $narrow: { display: 'none' }
  },
  _strong: { fontSize: '0.875rem', fontWeight: 600, color: $.ink },
  _soft: { color: $.soft },
  _small: {
    marginInlineStart: 'auto',
    fontSize: '11px',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: $.soft
  },
  _pill: {
    padding: [4, 6],
    $lg: { paddingInline: 10 },
    borderRadius: 99,
    fontFamily: $.mono,
    fontSize: '0.75rem',
    color: $.soft,
    ':hover': { background: $.fill }
  },
  _picked: { color: $.ink, background: $.fill },
  _off: { $narrow: { display: 'none' } },
  _switch: { display: 'none', $narrow: { display: 'block' } }
}));
