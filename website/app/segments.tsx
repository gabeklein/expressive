import { Component, ref } from '@expressive/mvc';

import { Icon } from './icon';
import { style } from './style';

/** One of several to show, in a row that scrolls where it doesn't fit. */
export class Segments extends Component {
  labels: string[] = [];
  at = 0;
  pick?: (index: number) => void = undefined;

  before = false;
  after = false;

  row = ref<HTMLDivElement>((row) => {
    const observer = new ResizeObserver(this.measure);

    observer.observe(row);
    return () => observer.disconnect();
  });

  measure() {
    const { clientWidth, scrollLeft, scrollWidth } = this.row.current!;

    this.before = scrollLeft > 1;
    this.after = scrollWidth - clientWidth - scrollLeft > 1;
  }

  scroll(by: number) {
    this.row.current!.scrollBy({ left: by, behavior: 'smooth' });
  }

  render() {
    const { after, at, before, labels, measure, pick, row, scroll } = this;

    return (
      <div _segments>
        <div _row ref={row} onScroll={measure}>
          {labels.map((label, i) => (
            <button
              _segment
              _picked={i == at}
              key={label}
              type="button"
              aria-pressed={i == at}
              onClick={() => pick?.(i)}>
              {label}
            </button>
          ))}
        </div>
        {before && (
          <button
            _more
            _start
            type="button"
            aria-label="Scroll left"
            onClick={() => scroll(-160)}>
            <Icon of="left" />
          </button>
        )}
        {after && (
          <button
            _more
            _end
            type="button"
            aria-label="Scroll right"
            onClick={() => scroll(160)}>
            <Icon of="right" />
          </button>
        )}
      </div>
    );
  }
}

style(Segments, ($) => ({
  _segments: { position: 'relative', width: 'fit-content', maxWidth: '100%' },
  _row: {
    display: 'flex',
    gap: 4,
    padding: 4,
    overflowX: 'auto',
    scrollbarWidth: 'none',
    background: $.fill,
    borderRadius: 99
  },
  _segment: {
    flex: 'none',
    padding: ['0.625em', '1em'],
    lineHeight: 1.5,
    fontWeight: 500,
    whiteSpace: 'nowrap',
    color: $.soft,
    borderRadius: 99,
    $md: { fontSize: '0.875rem' }
  },
  _picked: {
    color: $.ink,
    background: $.paper,
    boxShadow: '0 1px 3px rgb(0 0 0 / 0.1)'
  },
  _more: {
    display: 'grid',
    alignContent: 'center',
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 56
  },
  _start: {
    left: 0,
    justifyContent: 'start',
    paddingInlineStart: 8,
    borderRadius: [99, 0, 0, 99],
    background: `linear-gradient(to right, ${$.fill} 50%, transparent)`
  },
  _end: {
    right: 0,
    justifyContent: 'end',
    paddingInlineEnd: 8,
    borderRadius: [0, 99, 99, 0],
    background: `linear-gradient(to left, ${$.fill} 50%, transparent)`
  }
}));
